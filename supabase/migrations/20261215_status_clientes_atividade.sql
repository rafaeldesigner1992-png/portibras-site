-- ============================================================
-- Status de clientes: não inativar quem está em atendimento
-- Rode UMA vez no Supabase → SQL Editor.
--
-- Regra nova: o cliente é ATIVO se, nos últimos 6 meses, tiver QUALQUER uma:
--   • venda no Conta Azul (ca_vendas)
--   • pedido na Logística (em andamento, ou concluído nos últimos 6 meses)
--   • atendimento na agenda (não cancelado)
--   • lead fechado no CRM
-- Sem nenhuma delas → inativo. Prospects nunca são alterados.
-- ============================================================
CREATE OR REPLACE FUNCTION public.fn_atualizar_status_clientes()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_cutoff   DATE := CURRENT_DATE - INTERVAL '6 months';
  v_ativos   INT;
  v_inativos INT;
BEGIN
  -- Conjunto de clientes com atividade recente
  CREATE TEMP TABLE IF NOT EXISTS _clientes_ativos (id uuid PRIMARY KEY) ON COMMIT DROP;
  TRUNCATE _clientes_ativos;

  INSERT INTO _clientes_ativos (id)
  SELECT DISTINCT c.id
  FROM public.clientes c
  WHERE c.status IN ('ativo', 'inativo')
    AND (
      EXISTS (
        SELECT 1 FROM public.ca_vendas v
        WHERE v.data_emissao::DATE >= v_cutoff
          AND (
            (c.ca_cliente_id <> '' AND v.ca_cliente_id <> '' AND v.ca_cliente_id = c.ca_cliente_id)
            OR LOWER(TRIM(v.cliente_nome)) = LOWER(TRIM(c.nome))
          )
      )
      OR EXISTS (
        SELECT 1 FROM public.logistica_pedidos p
        WHERE p.etapa <> 'cancelado'
          AND (p.etapa <> 'concluido' OR p.atualizado_em::DATE >= v_cutoff)
          AND (
            LOWER(TRIM(p.cliente_empresa)) = LOWER(TRIM(c.nome))
            OR LOWER(TRIM(p.cliente_nome)) = LOWER(TRIM(c.nome))
          )
      )
      OR EXISTS (
        SELECT 1 FROM public.atendimentos a
        WHERE a.status <> 'Cancelado'
          AND a.data_agendada::DATE >= v_cutoff
          AND (a.cliente_id = c.id OR LOWER(TRIM(a.cliente_nome)) = LOWER(TRIM(c.nome)))
      )
      OR EXISTS (
        SELECT 1 FROM public.crm_leads l
        WHERE l.etapa = 'fechado'
          AND l.data_fechamento::DATE >= v_cutoff
          AND (
            l.cliente_id = c.id
            OR LOWER(TRIM(l.empresa)) = LOWER(TRIM(c.nome))
            OR LOWER(TRIM(l.nome)) = LOWER(TRIM(c.nome))
          )
      )
    );

  UPDATE public.clientes c SET status = 'ativo'
  WHERE c.status = 'inativo' AND c.id IN (SELECT id FROM _clientes_ativos);
  GET DIAGNOSTICS v_ativos = ROW_COUNT;

  UPDATE public.clientes c SET status = 'inativo'
  WHERE c.status = 'ativo' AND c.id NOT IN (SELECT id FROM _clientes_ativos);
  GET DIAGNOSTICS v_inativos = ROW_COUNT;

  RAISE NOTICE 'Clientes → ativados: %, inativados: %', v_ativos, v_inativos;
END;
$$;

GRANT EXECUTE ON FUNCTION public.fn_atualizar_status_clientes() TO service_role;

-- Reaplica agora
SELECT public.fn_atualizar_status_clientes();
