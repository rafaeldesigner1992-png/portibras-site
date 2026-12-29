-- Catálogo de Produtos e Serviços: serviços com mão de obra e materiais; custo do serviço puxado para o card do pedido.
-- Execute no Supabase Dashboard > SQL Editor (pode rodar mais de uma vez).
alter table logistica_suprimentos add column if not exists tipo text not null default 'produto';

create table if not exists logistica_servico_materiais (
  id uuid primary key default gen_random_uuid(),
  servico_id uuid not null references logistica_suprimentos(id) on delete cascade,
  material_id uuid not null references logistica_suprimentos(id) on delete cascade,
  quantidade numeric(12,3) not null default 1,
  criado_em timestamptz not null default now(),
  unique (servico_id, material_id)
);
create index if not exists idx_serv_mat_servico on logistica_servico_materiais(servico_id);
alter table logistica_servico_materiais enable row level security;
drop policy if exists "serv_mat_all" on logistica_servico_materiais;
create policy "serv_mat_all" on logistica_servico_materiais for all to authenticated using (true) with check (true);

alter table pedido_custos add column if not exists servico_id uuid references logistica_suprimentos(id) on delete set null;
alter table pedido_custos add column if not exists servico_lote uuid;
create index if not exists idx_pedido_custos_lote on pedido_custos(servico_lote);
