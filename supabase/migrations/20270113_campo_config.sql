-- Configurações simples do app de campo (ex.: faixas de medida da porta). Pode rodar de novo sem problema.
create table if not exists public.campo_config (
  chave text primary key,
  valor jsonb not null,
  atualizado_em timestamptz not null default now()
);
alter table public.campo_config enable row level security;
drop policy if exists cc_sel on public.campo_config;
create policy cc_sel on public.campo_config for select to authenticated using (true);
drop policy if exists cc_ins on public.campo_config;
create policy cc_ins on public.campo_config for insert to authenticated
  with check (exists (select 1 from public.usuarios u where u.id = auth.uid() and u.perfil = 'admin'));
drop policy if exists cc_upd on public.campo_config;
create policy cc_upd on public.campo_config for update to authenticated
  using (exists (select 1 from public.usuarios u where u.id = auth.uid() and u.perfil = 'admin'))
  with check (exists (select 1 from public.usuarios u where u.id = auth.uid() and u.perfil = 'admin'));
