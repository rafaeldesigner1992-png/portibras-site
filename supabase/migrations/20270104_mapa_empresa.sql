-- Mapa da Empresa: férias dos colaboradores (aparecem como linha branca no quadrado do dia).
-- Rode UMA vez no Supabase → SQL Editor. Aniversários vêm de colaborador_perfil.data_nascimento (SQL 20261231_painel_colaborador.sql).

create table if not exists public.colaborador_ferias (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references auth.users(id) on delete cascade,
  inicio date not null,
  fim date not null,
  observacao text,
  criado_em timestamptz not null default now(),
  check (fim >= inicio)
);
create index if not exists colaborador_ferias_periodo on public.colaborador_ferias (inicio, fim);
alter table public.colaborador_ferias enable row level security;

drop policy if exists colab_ferias_sel on public.colaborador_ferias;
create policy colab_ferias_sel on public.colaborador_ferias for select to authenticated using (true);
drop policy if exists colab_ferias_ins on public.colaborador_ferias;
create policy colab_ferias_ins on public.colaborador_ferias for insert to authenticated
  with check (exists (select 1 from public.usuarios u where u.id = auth.uid() and u.perfil = 'admin'));
drop policy if exists colab_ferias_upd on public.colaborador_ferias;
create policy colab_ferias_upd on public.colaborador_ferias for update to authenticated
  using (exists (select 1 from public.usuarios u where u.id = auth.uid() and u.perfil = 'admin'))
  with check (exists (select 1 from public.usuarios u where u.id = auth.uid() and u.perfil = 'admin'));
drop policy if exists colab_ferias_del on public.colaborador_ferias;
create policy colab_ferias_del on public.colaborador_ferias for delete to authenticated
  using (exists (select 1 from public.usuarios u where u.id = auth.uid() and u.perfil = 'admin'));
