-- Pagamento das compras (à vista ou boletos parcelados) → agenda de contas a pagar do Financeiro.
-- Execute no Supabase Dashboard > SQL Editor (pode rodar mais de uma vez). Cria a tabela se ela ainda não existir.
create table if not exists financeiro_compras_pagar (
  id              uuid primary key default gen_random_uuid(),
  aquisicao_id    uuid references logistica_aquisicoes(id) on delete set null,
  pedido_id       uuid references logistica_pedidos(id) on delete set null,
  descricao       text not null,
  fornecedor      text,
  valor           numeric(12,2) not null default 0,
  vencimento      date,
  status          text not null default 'pendente' check (status in ('pendente','pago','cancelado')),
  pago_em         date,
  valor_pago      numeric(12,2),
  forma_pagamento text,
  observacoes     text,
  criado_em       timestamptz not null default now(),
  atualizado_em   timestamptz not null default now()
);
alter table financeiro_compras_pagar
  add column if not exists compra_id uuid references logistica_compras(id) on delete cascade,
  add column if not exists parcela_num int,
  add column if not exists parcela_total int;
create index if not exists idx_fcp_pedido on financeiro_compras_pagar(pedido_id);
create index if not exists idx_fcp_aquisicao on financeiro_compras_pagar(aquisicao_id);
create index if not exists idx_fcp_status on financeiro_compras_pagar(status);
create index if not exists idx_fcp_compra on financeiro_compras_pagar(compra_id);
alter table financeiro_compras_pagar enable row level security;
drop policy if exists "fcp_all" on financeiro_compras_pagar;
create policy "fcp_all" on financeiro_compras_pagar for all to authenticated using (true) with check (true);
