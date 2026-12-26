-- Cargos de ACESSO (separados da tabela "cargos" do organograma, que não é alterada). Rode no Supabase SQL Editor (pode rodar de novo sem problema).
create table if not exists public.cargos_acesso (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique,
  descricao text,
  perfil_base text not null default 'vendedor' check (perfil_base in ('vendedor','tecnico','financeiro','logistica')),
  modulos text[] not null default '{}',
  visao text not null default 'comercial' check (visao in ('gerencia','comercial','logistica','financeiro','marketing')),
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

alter table public.cargos_acesso enable row level security;
drop policy if exists cargos_acesso_select on public.cargos_acesso;
create policy cargos_acesso_select on public.cargos_acesso for select to authenticated using (true);
drop policy if exists cargos_acesso_admin_ins on public.cargos_acesso;
create policy cargos_acesso_admin_ins on public.cargos_acesso for insert to authenticated
  with check (exists (select 1 from public.usuarios u where u.id = auth.uid() and u.perfil = 'admin'));
drop policy if exists cargos_acesso_admin_upd on public.cargos_acesso;
create policy cargos_acesso_admin_upd on public.cargos_acesso for update to authenticated
  using (exists (select 1 from public.usuarios u where u.id = auth.uid() and u.perfil = 'admin'))
  with check (exists (select 1 from public.usuarios u where u.id = auth.uid() and u.perfil = 'admin'));
drop policy if exists cargos_acesso_admin_del on public.cargos_acesso;
create policy cargos_acesso_admin_del on public.cargos_acesso for delete to authenticated
  using (exists (select 1 from public.usuarios u where u.id = auth.uid() and u.perfil = 'admin'));

-- Cada usuário pode ter um cargo; quem não tem continua com o acesso do perfil antigo
alter table public.usuarios add column if not exists cargo_acesso_id uuid references public.cargos_acesso(id) on delete set null;

-- Cargos iniciais (ajuste depois pela tela Cargos e Acessos)
insert into public.cargos_acesso (nome, descricao, perfil_base, modulos, visao) values
 ('Gerência',  'Enxerga todos os setores', 'logistica', array['dashboard','crm','hunter','contratos','orcamentos','logistica','financeiro','marketing','portal','meritos'], 'gerencia'),
 ('Comercial', 'Vendas, CRM e orçamentos', 'vendedor',  array['dashboard','crm','hunter','contratos','orcamentos','marketing','meritos'], 'comercial'),
 ('Financeiro','Contas a pagar e receber', 'financeiro',array['dashboard','financeiro','contratos','meritos'], 'financeiro'),
 ('Logística', 'Agenda, pedidos e materiais', 'logistica', array['dashboard','logistica','contratos','meritos'], 'logistica'),
 ('Marketing', 'Campanhas, leads e conteúdo', 'vendedor',  array['dashboard','marketing','crm','hunter','meritos'], 'marketing'),
 ('Técnico de campo','Executa serviços e vistorias', 'tecnico', array['logistica','contratos','meritos'], 'logistica')
on conflict (nome) do nothing;
