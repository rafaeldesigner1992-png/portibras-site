-- ─────────────────────────────────────────────────────────────────────────────
-- ORGANOGRAMA EM MAPA — conexões dos agentes/bots + plano de vagas habilitadas
-- Rode uma vez no Supabase → SQL Editor. Não apaga nada. Pode rodar de novo.
-- ─────────────────────────────────────────────────────────────────────────────

-- 1) Conexões de cada agente/bot com departamentos e cargos (linhas do mapa).
--    Formato: [{"alvo": "dept:Comercial", "entrega": "o que ele entrega nessa ligação"}]
--    Vazio = o mapa usa as conexões padrão que já vêm no sistema.
alter table public.equipe_membros
  add column if not exists conexoes jsonb not null default '[]';

-- 2) Plano de vagas habilitadas (várias ao mesmo tempo) + checklist de tarefas.
create table if not exists public.organograma_plano (
  id            uuid primary key default gen_random_uuid(),
  chave         text not null unique,              -- 'cargo:<id do cargo>'
  cargo_id      uuid references public.cargos(id) on delete cascade,
  titulo        text,
  habilitada    boolean not null default false,
  habilitada_em timestamptz,
  tarefas       jsonb not null default '[]',       -- [{id, texto, grupo, feito}]
  atualizado_em timestamptz not null default now()
);

alter table public.organograma_plano enable row level security;
drop policy if exists "plano_admin" on public.organograma_plano;
create policy "plano_admin" on public.organograma_plano for all to authenticated
  using (exists (select 1 from public.usuarios u where u.id = auth.uid() and u.perfil = 'admin'))
  with check (exists (select 1 from public.usuarios u where u.id = auth.uid() and u.perfil = 'admin'));

-- Conferência
select
  (select count(*) from public.equipe_membros where tipo in ('agente','bot')) as agentes_e_bots,
  (select count(*) from public.organograma_plano) as vagas_no_plano;
