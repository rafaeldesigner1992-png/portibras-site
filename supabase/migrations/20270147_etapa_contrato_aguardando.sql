-- Nova coluna do Kanban de Pedidos: "Contrato aguard. execução" (etapa 'aguard_execucao').
-- Troca a regra (CHECK) da coluna etapa para aceitar o novo valor. Não altera nenhum pedido existente.
-- DESFAZER (antes, mova os cards dessa coluna para outra etapa): recriar a regra sem 'aguard_execucao'.
do $$
declare r record;
begin
  for r in select conname from pg_constraint
           where conrelid = 'public.logistica_pedidos'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%etapa%'
  loop
    execute format('alter table public.logistica_pedidos drop constraint %I', r.conname);
  end loop;
  alter table public.logistica_pedidos add constraint logistica_pedidos_etapa_check
    check (etapa in ('tratamento','aguard_material','aguard_cobranca','aguard_execucao','em_execucao','concluido','cancelado'));
end $$;
