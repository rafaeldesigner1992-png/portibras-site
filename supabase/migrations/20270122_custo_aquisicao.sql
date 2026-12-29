-- Custo de material ligado ao material do pedido (aquisição).
-- Execute no Supabase Dashboard > SQL Editor (pode rodar mais de uma vez).
alter table pedido_custos
  add column if not exists aquisicao_id uuid references logistica_aquisicoes(id) on delete set null;
create index if not exists idx_pedido_custos_aquisicao on pedido_custos(aquisicao_id);
