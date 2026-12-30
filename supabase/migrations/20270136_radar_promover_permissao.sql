-- Radar sem custo — correção: "Selecionar os melhores agora" dava erro de permissão no registro do robô.
-- A função passa a rodar com direitos do dono, conferindo antes quem pode chamar. Rode uma vez; pode repetir sem problema.

create or replace function public.radar_promover(p_qtd int default null)
returns int language plpgsql security definer set search_path = public as $$
declare v_qtd int; v_n int := 0; t0 timestamptz := clock_timestamp(); v_ok boolean := false;
begin
  -- roda com os direitos do dono (precisa gravar no Hunter e no log), então confere aqui quem pode chamar
  if session_user <> 'authenticator' then v_ok := true;                       -- agendador interno do banco / SQL Editor
  elsif to_regprocedure('public.tem_modulo(text)') is not null then
    execute 'select public.tem_modulo(''hunter'') or public.tem_modulo(''crm'')' into v_ok;
  else v_ok := coalesce(auth.role() = 'authenticated', false);
  end if;
  if not coalesce(v_ok, false) then raise exception 'sem permissão para selecionar candidatos do Radar'; end if;
  v_qtd := coalesce(p_qtd, (select (valor #>> '{}')::int from public.radar_config where chave = 'promover_por_dia'), 30);
  with top as (select * from public.radar_ranking(v_qtd)),
  esc as (
    select r.*, t.nota, row_number() over (order by t.nota desc, r.capital desc nulls last, r.cnpj) as pos
      from top t join public.receita_condominios r on r.cnpj = t.cnpj
  ),
  ins as (
    insert into public.hunter_prospectos
      (chave, nome, tipo, categoria, endereco, numero, bairro, cidade, uf, cep, cnpj, razao_social, situacao, data_abertura, cnae, porte, capital,
       cnpj_confianca, telefones, emails, contatos, fontes, etapas, status, criado_em)
    select 'cnpj:' || e.cnpj, e.nome, e.tipo, 'Receita Federal · condomínio predial', e.logradouro, e.numero, e.bairro, e.municipio, e.uf, e.cep,
           e.cnpj, e.razao, 'ATIVA', e.abertura, '8112500 Condomínios prediais', e.porte, e.capital,
           12, array_remove(array[e.tel1, e.tel2], null), array_remove(array[e.email], null),
           (select coalesce(jsonb_agg(jsonb_build_object('valor', x.v, 'tipo', x.t, 'fonte', 'Receita Federal')), '[]'::jsonb)
              from (values (e.tel1, 'telefone'), (e.tel2, 'telefone'), (e.email, 'email')) as x(v, t) where x.v is not null),
           array['receita'], jsonb_build_object('receita', jsonb_build_object('ok', true, 'n', 1, 'em', now())), 'novo',
           now() + e.pos * interval '1 millisecond'          -- mantém a ordem da nota: o robô enriquece os melhores primeiro
      from esc e
    on conflict (chave) do nothing
    returning cnpj
  )
  update public.receita_condominios r set promovido_em = now() from ins where r.cnpj = ins.cnpj;
  get diagnostics v_n = row_count;
  insert into public.hunter_radar_log (modo, item, novos, fontes, ms)
    values ('promover', v_n || ' prédio(s) da base da Receita', v_n, jsonb_build_object('receita', jsonb_build_object('ok', true, 'n', v_n)), (extract(epoch from clock_timestamp() - t0) * 1000)::int);
  return v_n;
end $$;

revoke all on function public.radar_promover(int) from public, anon;
grant execute on function public.radar_promover(int) to authenticated;
