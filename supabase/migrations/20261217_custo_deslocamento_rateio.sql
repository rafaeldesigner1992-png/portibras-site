-- ============================================================
-- CUSTO DE DESLOCAMENTO POR CLIENTE (rateio do dia)
-- Despesas do dia no Conta Azul (combustível, alimentação em campo, pedágio e estacionamento)
-- são divididas IGUALMENTE entre os clientes atendidos naquele dia (agenda de atendimentos, exceto cancelados).
-- Dia da despesa = data de competência; se o Conta Azul não entregar, usa a data de pagamento, depois o vencimento.
-- Rode UMA vez no Supabase → SQL Editor. Pode rodar de novo: recalcula tudo (a tabela é só derivada).
-- IMPORTANTE: publique também a função sync-conta-azul atualizada (passa a guardar a data de competência).
-- ============================================================
ALTER TABLE public.ca_contas_pagar ADD COLUMN IF NOT EXISTS competencia date;

-- palavras que identificam a categoria no Conta Azul (edite à vontade na tabela)
CREATE TABLE IF NOT EXISTS public.custo_deslocamento_palavras (palavra text PRIMARY KEY);
INSERT INTO public.custo_deslocamento_palavras (palavra) VALUES
  ('combust'), ('gasolina'), ('aliment'), ('refei'), ('almoc'), ('pedagio'), ('pedágio'), ('estacion')
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS public.custo_atendimento_dia (
  dia date NOT NULL,
  cliente_chave text NOT NULL,
  cliente_id uuid,
  cliente_nome text,
  valor numeric(12,2) NOT NULL,        -- parte deste cliente
  total_dia numeric(12,2) NOT NULL,    -- custo do dia inteiro
  n_clientes integer NOT NULL,         -- clientes atendidos no dia
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (dia, cliente_chave)
);
CREATE INDEX IF NOT EXISTS custo_atend_cliente_idx ON public.custo_atendimento_dia (cliente_id);
ALTER TABLE public.custo_atendimento_dia ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.custo_deslocamento_palavras ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_custo_atend" ON public.custo_atendimento_dia;
DROP POLICY IF EXISTS "auth_custo_palavras" ON public.custo_deslocamento_palavras;
CREATE POLICY "auth_custo_atend" ON public.custo_atendimento_dia FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "auth_custo_palavras" ON public.custo_deslocamento_palavras FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE OR REPLACE FUNCTION public.fn_ratear_custos_deslocamento()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE v_linhas integer;
BEGIN
  DELETE FROM public.custo_atendimento_dia;   -- tabela derivada: sempre recalculada do zero

  INSERT INTO public.custo_atendimento_dia (dia, cliente_chave, cliente_id, cliente_nome, valor, total_dia, n_clientes)
  WITH custos AS (
    SELECT COALESCE(p.competencia, p.pago_em::date, p.vencimento::date) AS dia,
           SUM(COALESCE(NULLIF(p.valor_pago, 0), p.valor)) AS total
    FROM public.ca_contas_pagar p
    WHERE EXISTS (SELECT 1 FROM public.custo_deslocamento_palavras k
                  WHERE LOWER(COALESCE(p.categoria, '')) LIKE '%' || LOWER(k.palavra) || '%')
      AND COALESCE(p.competencia, p.pago_em::date, p.vencimento::date) IS NOT NULL
    GROUP BY 1
  ),
  clientes_dia AS (
    SELECT DISTINCT a.data_agendada::date AS dia,
           COALESCE(a.cliente_id::text, LOWER(TRIM(a.cliente_nome))) AS chave,
           a.cliente_id, a.cliente_nome
    FROM public.atendimentos a
    WHERE COALESCE(a.status, '') <> 'Cancelado'
      AND (a.cliente_id IS NOT NULL OR COALESCE(TRIM(a.cliente_nome), '') <> '')
  ),
  contagem AS (SELECT dia, COUNT(*) AS n FROM clientes_dia GROUP BY dia)
  SELECT c.dia, c.chave, c.cliente_id, c.cliente_nome,
         ROUND(k.total / n.n, 2), ROUND(k.total, 2), n.n
  FROM clientes_dia c
  JOIN custos k ON k.dia = c.dia
  JOIN contagem n ON n.dia = c.dia;
  GET DIAGNOSTICS v_linhas = ROW_COUNT;
  RETURN v_linhas;
END;
$$;
GRANT EXECUTE ON FUNCTION public.fn_ratear_custos_deslocamento() TO service_role, authenticated;

-- todo dia 03:20 UTC (depois do sync do Conta Azul)
CREATE EXTENSION IF NOT EXISTS pg_cron;
SELECT cron.unschedule('custo-deslocamento') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'custo-deslocamento');
SELECT cron.schedule('custo-deslocamento', '20 3 * * *', $job$ SELECT public.fn_ratear_custos_deslocamento(); $job$);

SELECT public.fn_ratear_custos_deslocamento() AS linhas_geradas;

-- CONFERÊNCIA 1: categorias de despesa que existem no seu Conta Azul (para ajustar as palavras acima)
SELECT categoria, COUNT(*) AS lancamentos, ROUND(SUM(valor)) AS total
FROM public.ca_contas_pagar GROUP BY categoria ORDER BY total DESC NULLS LAST LIMIT 40;
