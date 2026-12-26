-- Premiação trimestral (cultura de méritos). Rode no Supabase SQL Editor.
create table if not exists public.premiacoes (
  id uuid primary key default gen_random_uuid(),
  ano int not null,
  trimestre int not null check (trimestre between 1 and 4),
  titulo text not null,
  premio text not null,
  descricao text,
  regras text,
  vencedor_nome text,
  vencedor_pontos int,
  encerrada_em timestamptz,
  criado_por uuid references auth.users(id),
  criado_em timestamptz not null default now(),
  unique (ano, trimestre)
);

alter table public.premiacoes enable row level security;

drop policy if exists premiacoes_select on public.premiacoes;
create policy premiacoes_select on public.premiacoes for select to authenticated using (true);

-- Só o administrador cria, altera e encerra premiações
drop policy if exists premiacoes_admin_ins on public.premiacoes;
create policy premiacoes_admin_ins on public.premiacoes for insert to authenticated
  with check (exists (select 1 from public.usuarios u where u.id = auth.uid() and u.perfil = 'admin'));
drop policy if exists premiacoes_admin_upd on public.premiacoes;
create policy premiacoes_admin_upd on public.premiacoes for update to authenticated
  using (exists (select 1 from public.usuarios u where u.id = auth.uid() and u.perfil = 'admin'))
  with check (exists (select 1 from public.usuarios u where u.id = auth.uid() and u.perfil = 'admin'));
