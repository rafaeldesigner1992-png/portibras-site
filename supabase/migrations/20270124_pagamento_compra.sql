-- Pagamento das compras (à vista ou boletos parcelados) → agenda de contas a pagar do Financeiro.
-- Execute no Supabase Dashboard > SQL Editor (pode rodar mais de uma vez).
alter table financeiro_compras_pagar
  add column if not exists compra_id uuid references logistica_compras(id) on delete cascade,
  add column if not exists parcela_num int,
  add column if not exists parcela_total int;
create index if not exists idx_fcp_compra on financeiro_compras_pagar(compra_id);
