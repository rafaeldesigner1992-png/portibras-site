-- Índices de desempenho (idempotente: pode rodar mais de uma vez sem erro).
-- Só colunas confirmadas nas migrations/código e que ainda NÃO tinham índice.
--
-- ROLLBACK (desfazer):
--   drop index if exists public.atendimentos_data_agendada_idx;
--   drop index if exists public.atendimentos_status_idx;
--   drop index if exists public.logistica_compras_atend_pedido_idx;
--   drop index if exists public.logistica_mat_comprar_atend_atendimento_idx;

-- Agenda/Meu Dia/Logística filtram atendimentos por data (gte/lte/eq/is null) e por status (in/eq/neq)
create index if not exists atendimentos_data_agendada_idx on public.atendimentos (data_agendada);
create index if not exists atendimentos_status_idx on public.atendimentos (status);

-- Junções N:N: a chave única já cobre compra_id/material_id; faltava o outro lado (busca e cascade de exclusão)
create index if not exists logistica_compras_atend_pedido_idx on public.logistica_compras_atendimentos (pedido_id);
create index if not exists logistica_mat_comprar_atend_atendimento_idx on public.logistica_materiais_comprar_atendimentos (atendimento_id);
