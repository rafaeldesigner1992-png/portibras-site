-- Perfil de decisão e do prédio por cliente (alimenta a "Máquina de Clientes" / Cliente ideal).
-- Rode em: Supabase → SQL Editor → New query → colar → Run. Pode rodar mais de uma vez.
create table if not exists public.cliente_perfil_decisao (
  cliente_id     uuid primary key references public.clientes(id) on delete cascade,
  ano_construcao int check (ano_construcao between 1800 and 2100),
  qtd_unidades   int,
  administradora text,
  decisor_nome   text,
  decisor_cargo  text check (decisor_cargo in ('sindico','subsindico','administrador','gerente','zelador','conselho','outro')),
  decisor_genero text check (decisor_genero in ('F','M')),
  aprovador      text check (aprovador in ('sindico','conselho','assembleia','administradora')),
  dias_aprovacao int,
  fonte          text,        -- 'email' (extraído do Gmail) ou 'manual'
  evidencia      text,        -- trecho curto que justificou a classificação
  atualizado_em  timestamptz not null default now()
);
alter table public.cliente_perfil_decisao enable row level security;
revoke all on public.cliente_perfil_decisao from anon;
drop policy if exists cliente_perfil_decisao_all on public.cliente_perfil_decisao;
create policy cliente_perfil_decisao_all on public.cliente_perfil_decisao for all to authenticated using (true) with check (true);
