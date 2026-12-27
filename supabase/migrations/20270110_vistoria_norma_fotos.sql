-- Vistoria: itens obrigatórios da NBR 11.742 por porta e várias fotos de defeito. Pode rodar de novo sem problema.
alter table public.servicos_campo_itens add column if not exists itens_norma jsonb;   -- {dobradicas, fechadura, placa, selo}: true = tem
alter table public.servicos_campo_itens add column if not exists fotos_extra jsonb;   -- {d2: caminho, d3: ...} fotos extras do defeito
