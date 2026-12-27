-- Lista editável de "Problema encontrado" / "Solução proposta" do app de campo (Administração > App de campo).
-- Pode rodar de novo sem problema. Se a tabela ficar vazia, o app usa a lista padrão; a tela de configuração oferece carregá-la.
create table if not exists public.campo_defeitos (
  id uuid primary key default gen_random_uuid(),
  problema text not null,
  solucao text not null default '',
  ativo boolean not null default true,
  ordem int not null default 0,
  criado_em timestamptz not null default now()
);
alter table public.campo_defeitos enable row level security;
drop policy if exists cd_sel on public.campo_defeitos;
create policy cd_sel on public.campo_defeitos for select to authenticated using (true);
drop policy if exists cd_ins on public.campo_defeitos;
create policy cd_ins on public.campo_defeitos for insert to authenticated
  with check (exists (select 1 from public.usuarios u where u.id = auth.uid() and u.perfil = 'admin'));
drop policy if exists cd_upd on public.campo_defeitos;
create policy cd_upd on public.campo_defeitos for update to authenticated
  using (exists (select 1 from public.usuarios u where u.id = auth.uid() and u.perfil = 'admin'))
  with check (exists (select 1 from public.usuarios u where u.id = auth.uid() and u.perfil = 'admin'));
drop policy if exists cd_del on public.campo_defeitos;
create policy cd_del on public.campo_defeitos for delete to authenticated
  using (exists (select 1 from public.usuarios u where u.id = auth.uid() and u.perfil = 'admin'));
