-- ============================================================
-- STATUS AUTOMÁTICO DOS CLIENTES: ATIVO = tem venda FATURADA nos últimos 6 meses (Conta Azul).
-- Orçamento, venda cancelada, pedido em aberto, atendimento ou lead NÃO tornam ninguém ativo.
-- Quem estiver com a trava "Manter este status" (status_manual) não é alterado.
-- Prospects não são alterados.
--
-- Rode UMA vez no Supabase → SQL Editor. Ela já executa a rotina e mostra o resultado.
-- Antes de mexer, guarda o status atual de todos em "clientes_status_backup" (dá para desfazer).
-- Depois disso a rotina roda sozinha toda noite (03:00), logo após a sincronização do Conta Azul.
-- ============================================================
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS status_manual boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.clientes_status_backup (
  id uuid, status text, status_manual boolean, salvo_em timestamptz DEFAULT now()
);
ALTER TABLE public.clientes_status_backup ENABLE ROW LEVEL SECURITY;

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
  JOIN public.ca_vendas v ON (
        (COALESCE(c.ca_cliente_id, '') <> '' AND v.ca_cliente_id = c.ca_cliente_id)
     OR (LENGTH(REGEXP_REPLACE(COALESCE(c.cnpj, ''), '\D', '', 'g')) >= 11
         AND REGEXP_REPLACE(COALESCE(c.cnpj, ''), '\D', '', 'g') = REGEXP_REPLACE(COALESCE(v.cliente_documento, ''), '\D', '', 'g'))
     OR LOWER(TRIM(v.cliente_nome)) = LOWER(TRIM(c.nome))
  )
  WHERE c.status IN ('ativo', 'inativo')
    AND NOT c.status_manual
    AND v.data_emissao::DATE >= v_cutoff
    AND UPPER(COALESCE(v.status, '')) LIKE '%FATURADO%';

  UPDATE public.clientes c SET status = 'ativo'
  WHERE c.status = 'inativo' AND NOT c.status_manual AND c.id IN (SELECT id FROM _clientes_ativos);
  GET DIAGNOSTICS v_ativos = ROW_COUNT;

  UPDATE public.clientes c SET status = 'inativo'
  WHERE c.status = 'ativo' AND NOT c.status_manual AND c.id NOT IN (SELECT id FROM _clientes_ativos);
  GET DIAGNOSTICS v_inativos = ROW_COUNT;

  RAISE NOTICE 'Clientes → ativados: %, inativados: %', v_ativos, v_inativos;
END;
$$;

GRANT EXECUTE ON FUNCTION public.fn_atualizar_status_clientes() TO service_role;

-- guarda o estado de hoje e executa agora
INSERT INTO public.clientes_status_backup (id, status, status_manual) SELECT id, status, status_manual FROM public.clientes;
SELECT public.fn_atualizar_status_clientes();

-- resultado
SELECT status, COUNT(*) AS clientes FROM public.clientes GROUP BY status ORDER BY 2 DESC;
