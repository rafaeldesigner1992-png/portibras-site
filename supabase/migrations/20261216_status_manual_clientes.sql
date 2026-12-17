-- ============================================================
-- Cliente marcado como ATIVO à mão não volta mais para inativo sozinho.
-- Rode UMA vez no Supabase → SQL Editor.
--
-- Causa: a rotina diária (03:00) recalcula o status de TODOS os clientes pela atividade
-- dos últimos 6 meses e desfazia a escolha manual. Agora existe a trava "status_manual":
-- quem tiver a trava fica como você definiu; a rotina só mexe nos clientes sem trava.
-- ============================================================
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS status_manual boolean NOT NULL DEFAULT false;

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
  CREATE TEMP TABLE IF NOT EXISTS _clientes_ativos (id uuid PRIMARY KEY) ON COMMIT DROP;
  TRUNCATE _clientes_ativos;

  INSERT INTO _clientes_ativos (id)
  SELECT DISTINCT c.id
  FROM public.clientes c
  WHERE c.status IN ('ativo', 'inativo')
    AND NOT c.status_manual
    AND (
      EXISTS (
        SELECT 1 FROM public.ca_vendas v
        WHERE v.data_emissao::DATE >= v_cutoff
          AND UPPER(COALESCE(v.status, '')) LIKE '%FATURADO%'   -- só venda FATURADA conta (orçamento e cancelada não)
          AND (
            (c.ca_cliente_id <> '' AND v.ca_cliente_id <> '' AND v.ca_cliente_id = c.ca_cliente_id)
            OR (LENGTH(REGEXP_REPLACE(COALESCE(c.cnpj, ''), '\D', '', 'g')) >= 11
                AND REGEXP_REPLACE(COALESCE(c.cnpj, ''), '\D', '', 'g') = REGEXP_REPLACE(COALESCE(v.cliente_documento, ''), '\D', '', 'g'))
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

  -- sem trava: quem tem atividade vira ativo
  UPDATE public.clientes c SET status = 'ativo'
  WHERE c.status = 'inativo' AND NOT c.status_manual AND c.id IN (SELECT id FROM _clientes_ativos);
  GET DIAGNOSTICS v_ativos = ROW_COUNT;

  -- sem trava: quem não tem atividade vira inativo
  UPDATE public.clientes c SET status = 'inativo'
  WHERE c.status = 'ativo' AND NOT c.status_manual AND c.id NOT IN (SELECT id FROM _clientes_ativos);
  GET DIAGNOSTICS v_inativos = ROW_COUNT;

  RAISE NOTICE 'Clientes → ativados: %, inativados: %', v_ativos, v_inativos;
END;
$$;

GRANT EXECUTE ON FUNCTION public.fn_atualizar_status_clientes() TO service_role;
-- (não executa a rotina agora: marque seus clientes ativos primeiro; ela roda sozinha às 03:00)
