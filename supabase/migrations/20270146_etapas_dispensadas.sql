-- "Não há necessidade": permite dispensar etapas da lógica de entrega de um pedido (ex.: sem compra de material).
-- Só adiciona uma coluna. Desfazer: alter table public.logistica_pedidos drop column if exists etapas_dispensadas;
alter table public.logistica_pedidos add column if not exists etapas_dispensadas text[] not null default '{}';
