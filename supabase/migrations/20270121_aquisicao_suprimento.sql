-- Vínculo da compra (aquisição) com o material da lista de materiais (aba Suprimentos).
-- Execute no Supabase Dashboard > SQL Editor (pode rodar mais de uma vez).
alter table logistica_aquisicoes
  add column if not exists suprimento_id uuid references logistica_suprimentos(id) on delete set null;
create index if not exists idx_aquisicoes_suprimento on logistica_aquisicoes(suprimento_id);
