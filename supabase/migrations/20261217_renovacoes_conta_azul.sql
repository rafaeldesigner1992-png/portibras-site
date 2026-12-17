-- ============================================================
-- RENOVAÇÕES AUTOMÁTICAS PELO CONTA AZUL
-- Todo cliente com venda FATURADA entra em "Renovações" com vencimento = data da venda + 6 meses.
-- Contagem regressiva e destaque dos vencidos ficam no painel (CRM → Renovações).
-- Rode UMA vez no Supabase → SQL Editor (depois da 20261215_pedidos_cnpj.sql, que cria a tabela).
-- Não apaga nada. Pode rodar mais de uma vez: não duplica.
-- ============================================================
ALTER TABLE public.crm_renovacoes ADD COLUMN IF NOT EXISTS origem      text;
ALTER TABLE public.crm_renovacoes ADD COLUMN IF NOT EXISTS cliente_id  uuid;
ALTER TABLE public.crm_renovacoes ADD COLUMN IF NOT EXISTS ca_venda_id text;
CREATE INDEX IF NOT EXISTS renov_cliente_idx ON public.crm_renovacoes (cliente_id);
CREATE UNIQUE INDEX IF NOT EXISTS renov_venda_uidx ON public.crm_renovacoes (ca_venda_id) WHERE ca_venda_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.fn_gerar_renovacoes_conta_azul()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_novas  integer;
BEGIN
  -- última venda FATURADA de cada cliente (janela dos 2 anos que o sync traz)
  CREATE TEMP TABLE _ult ON COMMIT DROP AS
  SELECT DISTINCT ON (c.id)
         c.id AS cliente_id, c.nome, c.cnpj, c.telefone, c.email,
         NULLIF(CONCAT_WS(', ', NULLIF(c.endereco,''), NULLIF(c.bairro,''), NULLIF(c.cidade,'')), '') AS endereco,
         v.id::text AS venda_id, v.data_emissao::date AS dia
  FROM public.clientes c
  JOIN public.ca_vendas v ON (
        (COALESCE(c.ca_cliente_id, '') <> '' AND v.ca_cliente_id = c.ca_cliente_id)
     OR (LENGTH(REGEXP_REPLACE(COALESCE(c.cnpj, ''), '\D', '', 'g')) >= 11
         AND REGEXP_REPLACE(COALESCE(c.cnpj, ''), '\D', '', 'g') = REGEXP_REPLACE(COALESCE(v.cliente_documento, ''), '\D', '', 'g'))
     OR LOWER(TRIM(v.cliente_nome)) = LOWER(TRIM(c.nome))
  )
  WHERE UPPER(COALESCE(v.status, '')) LIKE '%FATURADO%'
    AND v.data_emissao::date >= CURRENT_DATE - INTERVAL '24 months'
  ORDER BY c.id, v.data_emissao DESC;

  INSERT INTO public.crm_renovacoes
    (cliente_id, cliente_nome, cliente_empresa, cliente_telefone, cliente_email, cliente_endereco,
     cnpj, emitido_em, vence_em, status, origem, ca_venda_id)
  SELECT u.cliente_id, u.nome, u.nome, u.telefone, u.email, u.endereco,
         NULLIF(REGEXP_REPLACE(COALESCE(u.cnpj, ''), '\D', '', 'g'), ''),
         u.dia, (u.dia + INTERVAL '6 months')::date, 'pendente', 'conta_azul', u.venda_id
  FROM _ult u
  WHERE NOT EXISTS (SELECT 1 FROM public.crm_renovacoes r WHERE r.ca_venda_id = u.venda_id)
    -- já existe renovação (ex.: do certificado da Logística) para o mesmo serviço? não duplica
    AND NOT EXISTS (
      SELECT 1 FROM public.crm_renovacoes r
      WHERE r.emitido_em >= u.dia - 30
        AND (r.cliente_id = u.cliente_id
             OR (r.cnpj IS NOT NULL AND r.cnpj = REGEXP_REPLACE(COALESCE(u.cnpj, ''), '\D', '', 'g'))
             OR LOWER(TRIM(COALESCE(r.cliente_empresa, r.cliente_nome, ''))) = LOWER(TRIM(u.nome)))
    );
  GET DIAGNOSTICS v_novas = ROW_COUNT;

  -- serviço novo faturado = o ciclo anterior (ainda aberto) foi renovado
  UPDATE public.crm_renovacoes r SET status = 'renovado'
  WHERE r.origem = 'conta_azul' AND r.status IN ('pendente', 'contatado')
    AND EXISTS (SELECT 1 FROM public.crm_renovacoes n
                WHERE n.cliente_id = r.cliente_id AND n.origem = 'conta_azul' AND n.emitido_em > r.emitido_em);

  RAISE NOTICE 'Renovações novas: %', v_novas;
  RETURN v_novas;
END;
$$;
GRANT EXECUTE ON FUNCTION public.fn_gerar_renovacoes_conta_azul() TO service_role, authenticated;

-- todo dia às 03:10 UTC (depois do sync 02:30 e da rotina de status 03:00)
CREATE EXTENSION IF NOT EXISTS pg_cron;
SELECT cron.unschedule('renovacoes-conta-azul') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'renovacoes-conta-azul');
SELECT cron.schedule('renovacoes-conta-azul', '10 3 * * *', $job$ SELECT public.fn_gerar_renovacoes_conta_azul(); $job$);

-- executa agora e mostra o resultado
SELECT public.fn_gerar_renovacoes_conta_azul() AS renovacoes_novas;
SELECT status, COUNT(*) AS qtd, COUNT(*) FILTER (WHERE vence_em < CURRENT_DATE) AS vencidas
FROM public.crm_renovacoes GROUP BY status ORDER BY 2 DESC;
