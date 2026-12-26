-- Contratos na Logística: todos os contratos ficam "em atividade" para agendar visitas e ajustar dados operacionais.
-- Rode UMA vez no Supabase → SQL Editor. Pode rodar de novo sem problema.

-- Liga cada atendimento (visita) ao contrato de origem: 'ca:<id>' = Conta Azul, 'ct:<id>' = contrato manual
alter table public.atendimentos add column if not exists contrato_ref text;
create index if not exists atendimentos_contrato_ref on public.atendimentos (contrato_ref);

-- Dados operacionais do contrato (a parte financeira continua no Conta Azul / Financeiro)
create table if not exists public.logistica_contratos (
  ref text primary key,                       -- 'ca:<id>' ou 'ct:<id>'
  em_atividade boolean not null default true, -- contratos sem linha aqui contam como em atividade
  endereco text,
  contato_nome text,
  contato_tel text,
  contato_email text,
  frequencia_meses int not null default 6 check (frequencia_meses between 1 and 36),
  portas int,
  responsavel_padrao text,
  observacoes text,
  atualizado_em timestamptz not null default now()
);
alter table public.logistica_contratos enable row level security;
revoke all on public.logistica_contratos from anon;
drop policy if exists logistica_contratos_all on public.logistica_contratos;
create policy logistica_contratos_all on public.logistica_contratos for all to authenticated using (true) with check (true);
