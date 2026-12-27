-- Sala de Estratégia: registro das decisões tomadas com os agentes. Rode UMA vez no SQL Editor do Supabase.
create table if not exists public.estrategia_decisoes (
  id uuid primary key default gen_random_uuid(),
  titulo text not null,
  decisao text not null,
  responsavel text,
  prazo date,
  status text not null default 'aberta' check (status in ('aberta','em_andamento','concluida','cancelada')),
  origem text,                       -- agente ou mesa que originou
  criado_em timestamptz not null default now()
);
create index if not exists estrategia_decisoes_criado on public.estrategia_decisoes (criado_em desc);
alter table public.estrategia_decisoes enable row level security;
drop policy if exists ed_adm on public.estrategia_decisoes;
create policy ed_adm on public.estrategia_decisoes for all to authenticated
  using (exists (select 1 from public.usuarios u where u.id = auth.uid() and u.perfil = 'admin'))
  with check (exists (select 1 from public.usuarios u where u.id = auth.uid() and u.perfil = 'admin'));
