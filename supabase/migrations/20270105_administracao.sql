-- Módulo Administração: liga/desliga páginas e funções + dados da empresa + base de Contabilidade/Jurídico.
-- Rode UMA vez no Supabase → SQL Editor. Seguro para rodar de novo.

-- 1) Funcionalidades (liga/desliga). Sem linha = vale o padrão do sistema (Ranking e Premiação nascem desligados).
create table if not exists public.painel_funcionalidades (
  chave text primary key,
  ativo boolean not null,
  atualizado_em timestamptz not null default now()
);
alter table public.painel_funcionalidades enable row level security;
drop policy if exists pf_sel on public.painel_funcionalidades;
create policy pf_sel on public.painel_funcionalidades for select to authenticated using (true);
drop policy if exists pf_ins on public.painel_funcionalidades;
create policy pf_ins on public.painel_funcionalidades for insert to authenticated
  with check (exists (select 1 from public.usuarios u where u.id = auth.uid() and u.perfil = 'admin'));
drop policy if exists pf_upd on public.painel_funcionalidades;
create policy pf_upd on public.painel_funcionalidades for update to authenticated
  using (exists (select 1 from public.usuarios u where u.id = auth.uid() and u.perfil = 'admin'))
  with check (exists (select 1 from public.usuarios u where u.id = auth.uid() and u.perfil = 'admin'));

-- 2) Dados da empresa (uma linha só) — é o contexto que os agentes usam.
create table if not exists public.empresa_dados (
  id int primary key default 1 check (id = 1),
  razao_social text, cnpj text,
  cnae_principal text, cnaes_secundarios text,
  regime_tributario text,           -- simples, presumido, real, mei
  anexo_simples text,               -- ex.: III, IV, V
  uf text, municipio text,
  num_funcionarios int,
  sindicato text, convencao_coletiva text,
  observacoes text,
  atualizado_em timestamptz not null default now()
);
alter table public.empresa_dados enable row level security;
drop policy if exists ed_all on public.empresa_dados;
create policy ed_all on public.empresa_dados for all to authenticated
  using (exists (select 1 from public.usuarios u where u.id = auth.uid() and u.perfil = 'admin'))
  with check (exists (select 1 from public.usuarios u where u.id = auth.uid() and u.perfil = 'admin'));
insert into public.empresa_dados (id) values (1) on conflict (id) do nothing;

-- 3) Cargos e salários (contabilidade)
create table if not exists public.cargos_salarios (
  id uuid primary key default gen_random_uuid(),
  cargo text not null,
  piso_convencao numeric(12,2),
  salario_praticado numeric(12,2),
  observacao text,
  criado_em timestamptz not null default now()
);
alter table public.cargos_salarios enable row level security;
drop policy if exists cs_all on public.cargos_salarios;
create policy cs_all on public.cargos_salarios for all to authenticated
  using (exists (select 1 from public.usuarios u where u.id = auth.uid() and u.perfil = 'admin'))
  with check (exists (select 1 from public.usuarios u where u.id = auth.uid() and u.perfil = 'admin'));

-- 4) Pareceres salvos dos agentes (o Jurídico lê os da Contabilidade)
create table if not exists public.agente_pareceres (
  id uuid primary key default gen_random_uuid(),
  agente text not null check (agente in ('contabilidade','juridico')),
  titulo text not null,
  conteudo text not null,
  criado_em timestamptz not null default now()
);
create index if not exists agente_pareceres_agente on public.agente_pareceres (agente, criado_em desc);
alter table public.agente_pareceres enable row level security;
drop policy if exists ap_all on public.agente_pareceres;
create policy ap_all on public.agente_pareceres for all to authenticated
  using (exists (select 1 from public.usuarios u where u.id = auth.uid() and u.perfil = 'admin'))
  with check (exists (select 1 from public.usuarios u where u.id = auth.uid() and u.perfil = 'admin'));
