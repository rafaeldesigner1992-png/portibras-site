-- ============================================================
-- Radar de novos clientes · v2 SEM CUSTO: base da Receita + nota por regra fixa
-- Rode UMA vez: Supabase → SQL Editor → New query → colar → Run.
-- (Se aparecer aviso de "tabelas sem RLS", pode clicar em "Run without RLS": as tabelas abaixo já têm RLS.)
-- Pode rodar de novo sem problema.
--
-- O que isto faz:
--   1) Cria as tabelas da base da Receita (condomínios do Brasil), do cliente ideal do robô e das áreas escolhidas.
--   2) Cria a "nota de encaixe" em SQL (mesma lógica do painel: lift dos seus clientes por zona, bairro, tipo e idade).
--   3) Desliga o robô antigo (que usava Apify, pago) e liga o novo: seleção diária dos melhores da base + enriquecimento grátis.
-- ============================================================
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- 1) Base da Receita ----------------------------------------------------------
create table if not exists public.receita_condominios (
  cnpj text primary key,
  nome text not null, razao text, tipo text default 'condominio',          -- condominio | comercial
  logradouro text, numero text, complemento text, bairro text, bairro_norm text default '', cep text,
  uf text not null, municipio text, municipio_norm text default '',
  abertura date, ano int,
  tel1 text, tel2 text, email text,
  capital numeric, porte text, nj text,
  carga text,                                                              -- mês da base (AAAA-MM)
  promovido_em timestamptz                                                 -- quando virou candidato no Hunter
);
create index if not exists receita_cond_area_idx on public.receita_condominios (uf, municipio_norm);
create index if not exists receita_cond_livres_idx on public.receita_condominios (uf) where promovido_em is null;

create table if not exists public.receita_resumo (                         -- uma linha por município do Brasil
  uf text not null, municipio text, municipio_norm text not null,
  total int default 0, com_tel int default 0, com_email int default 0, antigos int default 0,  -- antigos = CNPJ com 25+ anos
  carga text,
  primary key (uf, municipio_norm)
);

create table if not exists public.radar_config (
  chave text primary key, valor jsonb not null default '{}'::jsonb, atualizado_em timestamptz default now()
);
insert into public.radar_config (chave, valor) values
  ('promover_por_dia', '30'::jsonb),
  ('areas', '{"ufs":["RJ"],"municipios":[]}'::jsonb)
on conflict (chave) do nothing;

create table if not exists public.radar_pesos (                            -- o "cliente ideal" que o robô usa (gravado pelo painel)
  modo text not null, dim text not null, valor_norm text not null,
  rotulo text, lift numeric, ln_l numeric, n int,
  primary key (modo, dim, valor_norm)
);
create table if not exists public.radar_zonas (                            -- bairro/município -> zona (gravado pelo painel)
  uf text not null, municipio_norm text not null, bairro_norm text not null default '',
  zona text, zona_norm text,
  primary key (uf, municipio_norm, bairro_norm)
);

-- (o select em volta faz o banco checar a permissão UMA vez por consulta, e não uma vez por linha: sem isso, 40 mil linhas estouram o tempo limite)
-- Permissão: quem tem o módulo Hunter ou CRM (se as regras por cargo já foram instaladas); senão, qualquer usuário logado.
do $$
declare t text; cond text;
begin
  cond := case when to_regprocedure('public.tem_modulo(text)') is not null
               then $c$((select public.tem_modulo('hunter')) or (select public.tem_modulo('crm')))$c$
               else $c$auth.role() = 'authenticated'$c$ end;
  foreach t in array array['receita_condominios','receita_resumo','radar_config','radar_pesos','radar_zonas'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists radar_acesso on public.%I', t);
    execute format('create policy radar_acesso on public.%I for all to authenticated using (%s) with check (%s)', t, cond, cond);
  end loop;
end $$;

-- 2) Nota de encaixe (0 a 100) calculada no banco ------------------------------
-- Mesma fórmula do painel: encaixe com o cliente ideal (até 60: 55% "pedido" + 45% "contrato", pelo log do lift de cada traço)
-- + urgência pela idade (até 6) + facilidade de contato (até 10). Só usa dados que a Receita entrega: zona, bairro, tipo e idade.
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
    union all select a.cnpj, 'Bairro', a.bairro_norm from alvo a where coalesce(a.bairro_norm, '') <> ''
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
       where dim in ('Zona', 'Bairro', 'Tipo de prédio', 'Idade do prédio') group by modo, dim) x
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

-- 3) Promoção: os melhores da base viram candidatos no Hunter (CNPJ, endereço e contatos da Receita já vêm prontos) ----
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

-- Pares (município, bairro) que ainda não têm zona: o painel preenche com a mesma regra de zonas do mapa
create or replace function public.radar_pares_zona(p_limite int default 3000)
returns table (uf text, municipio text, municipio_norm text, bairro text, bairro_norm text)
language sql stable as $$
  select distinct r.uf, r.municipio, r.municipio_norm,
         case when r.municipio_norm = 'rio de janeiro' then r.bairro else '' end,
         case when r.municipio_norm = 'rio de janeiro' then r.bairro_norm else '' end
    from public.receita_condominios r
   where not exists (select 1 from public.radar_zonas z where z.uf = r.uf and z.municipio_norm = r.municipio_norm
                      and z.bairro_norm = case when r.municipio_norm = 'rio de janeiro' then r.bairro_norm else '' end)
   limit greatest(p_limite, 0)
$$;

-- Resumo por estado (para escolher onde atuar)
create or replace function public.radar_resumo_ufs()
returns table (uf text, municipios int, total bigint, com_tel bigint, com_email bigint, antigos bigint, detalhados bigint)
language sql stable as $$
  select s.uf, count(*)::int, sum(s.total)::bigint, sum(s.com_tel)::bigint, sum(s.com_email)::bigint, sum(s.antigos)::bigint,
         (select count(*) from public.receita_condominios r where r.uf = s.uf)::bigint
    from public.receita_resumo s group by s.uf order by 3 desc
$$;
revoke all on function public.radar_promover(int) from public, anon;
grant execute on function public.radar_ranking(int), public.radar_promover(int), public.radar_pares_zona(int), public.radar_resumo_ufs() to authenticated;

-- 4) Agenda -------------------------------------------------------------------
-- Desliga o robô antigo (função hunter-radar, que usava o Apify pago).
select cron.unschedule('hunter-radar-ciclo') where exists (select 1 from cron.job where jobname = 'hunter-radar-ciclo');
-- Todo dia, 06h (Brasília): seleciona os melhores da base (só SQL, sem custo).
select cron.unschedule('radar-promover-diario') where exists (select 1 from cron.job where jobname = 'radar-promover-diario');
select cron.schedule('radar-promover-diario', '0 9 * * *', $job$ select public.radar_promover(); $job$);
-- A cada 10 minutos: enriquece os candidatos com fontes gratuitas (função NOVA radar-robo; se ainda não foi publicada, a chamada só falha, sem custo).
select cron.unschedule('radar-robo-ciclo') where exists (select 1 from cron.job where jobname = 'radar-robo-ciclo');
select cron.schedule(
  'radar-robo-ciclo',
  '*/10 * * * *',
  $job$
    select net.http_post(
      url     := 'https://odmuutijqikhzlgzjnwv.supabase.co/functions/v1/radar-robo',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9kbXV1dGlqcWlraHpsZ3pqbnd2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMzNTkzNTYsImV4cCI6MjEwODkzNTM1Nn0.grjNr7wSnvDEvnVT-dzbhezNHdYsDsBLJM-ijoZ4mTE'
      ),
      body    := '{"modo":"ciclo"}'::jsonb,
      timeout_milliseconds := 120000
    );
  $job$
);
-- Conferir: select jobname, schedule, active from cron.job;  ·  select * from hunter_radar_log order by em desc limit 20;
