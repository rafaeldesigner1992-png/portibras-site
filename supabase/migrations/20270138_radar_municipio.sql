-- Radar sem custo — peso geográfico por município.
-- O ranking passa a considerar o MUNICÍPIO do prédio (onde você tem clientes e fecha serviços) e a tratar o bairro junto com o município
-- (antes, o "Centro" de qualquer cidade herdava o peso do "Centro" onde você já atende). Rode uma vez; pode repetir sem problema.
-- Depois de rodar: no painel, clique em "Atualizar cliente ideal do robô" para enviar os pesos novos.

create or replace function public.radar_ranking(p_qtd int default 30)
returns table (cnpj text, nota int, ajuste int)
language plpgsql stable as $$
declare
  v_ufs text[]; v_muns text[]; v_ano int := extract(year from now())::int;
begin
  select coalesce(array(select jsonb_array_elements_text(valor->'ufs')), '{}') into v_ufs from public.radar_config where chave = 'areas';
  select coalesce(array(select jsonb_array_elements_text(valor->'municipios')), '{}') into v_muns from public.radar_config where chave = 'areas';
  v_ufs := coalesce(v_ufs, '{}'); v_muns := coalesce(v_muns, '{}');

  return query
  with alvo as (
    select r.cnpj, r.bairro_norm, r.tipo, r.ano, r.uf, r.municipio_norm, r.tel1, r.tel2, r.email, r.capital
      from public.receita_condominios r
     where r.promovido_em is null
       and (cardinality(v_ufs) = 0 or r.uf = any (v_ufs))
       and (cardinality(v_muns) = 0 or r.municipio_norm = any (v_muns))
       and not exists (select 1 from public.hunter_prospectos h where h.cnpj = r.cnpj)
       -- fora galerias, shoppings, vilas/casas, lotes etc.: não têm porta corta-fogo
       and coalesce(r.nome, '') || ' ' || coalesce(r.razao, '') !~* '\m(galerias?|shoppings?|vilas|villas|village|villages|casas|chac.ras?|loteamento|lotes|sitio|haras|fazenda|garagens?)\M'
  ),
  attrs as (
    select a.cnpj, 'Zona'::text as dim, z.zona_norm as v
      from alvo a join public.radar_zonas z
        on z.uf = a.uf and z.municipio_norm = a.municipio_norm
       and z.bairro_norm = case when a.municipio_norm = 'rio de janeiro' then a.bairro_norm else '' end
    union all select a.cnpj, 'Município', a.municipio_norm || ' ' || lower(a.uf) from alvo a where coalesce(a.municipio_norm, '') <> ''
    -- fora da capital o bairro só vale junto com o município ("Centro" existe em toda cidade)
    union all select a.cnpj, 'Bairro', case when a.municipio_norm = 'rio de janeiro' then a.bairro_norm else a.bairro_norm || ' ' || a.municipio_norm end
      from alvo a where coalesce(a.bairro_norm, '') <> ''
    union all select a.cnpj, 'Tipo de prédio', case when a.tipo = 'comercial' then 'comercial' else 'residencial' end from alvo a
    union all select a.cnpj, 'Idade do prédio',
        case when v_ano - a.ano <= 10 then 'ate 10 anos' when v_ano - a.ano <= 25 then '10 a 25 anos'
             when v_ano - a.ano <= 40 then '25 a 40 anos' else 'mais de 40 anos' end
      from alvo a where a.ano is not null
  ),
  soma as (
    select at.cnpj, p.modo, sum(p.ln_l) as s
      from attrs at join public.radar_pesos p on p.dim = at.dim and p.valor_norm = at.v
     group by at.cnpj, p.modo
  ),
  teto as (
    select modo, sum(m) as t from (
      select modo, dim, max(greatest(ln_l, 0)) as m from public.radar_pesos
       where dim in ('Zona', 'Município', 'Bairro', 'Tipo de prédio', 'Idade do prédio') group by modo, dim) x
     group by modo
  ),
  calc as (
    select a.cnpj,
      case when tp.t is null then 0.35 else greatest(0, least(1, coalesce(sp.s, 0) / coalesce(nullif(tp.t, 0), 1))) end as ep,
      case when tc.t is null then 0.35 else greatest(0, least(1, coalesce(sc.s, 0) / coalesce(nullif(tc.t, 0), 1))) end as ec,
      (case when a.ano is not null and v_ano - a.ano >= 25 then 6 when a.ano is not null and v_ano - a.ano >= 15 then 3 else 0 end)
        + (case when a.tel1 is not null or a.tel2 is not null then 4 else 0 end)
        + (case when a.email is not null then 3 else 0 end) + 2 as extra,
      a.capital
      from alvo a
      left join soma sp on sp.cnpj = a.cnpj and sp.modo = 'pedido'
      left join soma sc on sc.cnpj = a.cnpj and sc.modo = 'contrato'
      left join teto tp on tp.modo = 'pedido'
      left join teto tc on tc.modo = 'contrato'
  )
  select c.cnpj, least(100, round(60 * (0.55 * c.ep + 0.45 * c.ec)) + c.extra)::int, round(60 * (0.55 * c.ep + 0.45 * c.ec))::int
    from calc c
   order by 2 desc, c.capital desc nulls last, c.cnpj
   limit greatest(p_qtd, 0);
end $$;
