-- DESFAZER da fase 1: volta ao comportamento antigo (qualquer logado acessa), SÓ se algo parar de funcionar.
do $$
declare t text; p record;
begin
  foreach t in array array[
    'ca_cobrancas','ca_contas_pagar','ca_nfse','ca_saldos','ca_vendas',
    'financeiro_budget','financeiro_compras_pagar','financeiro_estrategia',
    'custo_atendimento_dia','custo_deslocamento_palavras','pedido_custos',
    'crm_orcamentos_enviados','planejamento_itens','planejamento_modelos','planejamento_varreduras',
    'logistica_consumiveis','logistica_consumiveis_compras','logistica_consumo_regras',
    'logistica_consumo_regra_itens','logistica_servico_materiais','logistica_tempos_servico',
    'marketing_campanhas_ads','marketing_insights_ia','marketing_keywords','marketing_metas'
  ] loop
    if to_regclass('public.'||t) is null then continue; end if;
    for p in select policyname from pg_policies where schemaname='public' and tablename=t loop
      execute format('drop policy if exists %I on public.%I', p.policyname, t);
    end loop;
    execute format('create policy auth_full on public.%I for all to authenticated using (true) with check (true)', t);
  end loop;
end $$;
