-- Vínculo da compra (aquisição) com o material da lista de materiais (Estoque).
-- Execute no Supabase Dashboard > SQL Editor (pode rodar mais de uma vez).
alter table logistica_aquisicoes
  add column if not exists estoque_id uuid references logistica_estoque(id) on delete set null;
create index if not exists idx_aquisicoes_estoque on logistica_aquisicoes(estoque_id);
