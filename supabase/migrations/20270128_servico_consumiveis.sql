-- Serviço do catálogo também leva materiais de uso comum (lubrificantes, parafusos...) com o custo já cadastrado em Compras.
-- Execute no Supabase Dashboard > SQL Editor (pode rodar mais de uma vez). Rode depois do 20270127.
alter table logistica_servico_materiais alter column material_id drop not null;
alter table logistica_servico_materiais add column if not exists consumivel_id uuid references logistica_consumiveis(id) on delete cascade;
create unique index if not exists uq_serv_mat_consumivel on logistica_servico_materiais(servico_id, consumivel_id) where consumivel_id is not null;
