-- Compra única dividida entre clientes: cada item da compra liga ao material (aquisição) do card do cliente.
-- Execute no Supabase Dashboard > SQL Editor (pode rodar mais de uma vez).
create table if not exists logistica_compra_itens (
  id uuid primary key default gen_random_uuid(),
  compra_id uuid not null references logistica_compras(id) on delete cascade,
  aquisicao_id uuid references logistica_aquisicoes(id) on delete set null,
  pedido_id uuid references logistica_pedidos(id) on delete cascade,
  nome text not null,
  quantidade numeric(12,2) not null default 1,
  unidade text not null default 'un',
  valor_unitario numeric(12,2) not null default 0,
  recebido_em date,
  criado_em timestamptz not null default now()
);
create index if not exists idx_compra_itens_compra on logistica_compra_itens(compra_id);
create index if not exists idx_compra_itens_aquisicao on logistica_compra_itens(aquisicao_id);
create index if not exists idx_compra_itens_pedido on logistica_compra_itens(pedido_id);

alter table logistica_aquisicoes
  add column if not exists compra_id uuid references logistica_compras(id) on delete set null;

alter table logistica_compra_itens enable row level security;
drop policy if exists "compra_itens_all" on logistica_compra_itens;
create policy "compra_itens_all" on logistica_compra_itens for all to authenticated using (true) with check (true);
