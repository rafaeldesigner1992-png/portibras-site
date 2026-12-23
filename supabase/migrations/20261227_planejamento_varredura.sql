-- Varredura automática do planejamento estratégico: compara o que foi planejado com o realizado
-- (faturamento, caixa, contratos, marketing, SLA) e guarda o resultado. Roda nos dias 1 e 16 de cada mês.
-- Rode UMA vez no Supabase → SQL Editor. Pode rodar de novo sem problema.
-- Precisa do pg_cron (Dashboard → Extensions → pg_cron → Enable), o mesmo das outras rotinas do sistema.

CREATE TABLE IF NOT EXISTS public.planejamento_varreduras (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ano integer NOT NULL,
  executado_em timestamptz NOT NULL DEFAULT now(),
  origem text NOT NULL DEFAULT 'automatica',
  status_geral text NOT NULL DEFAULT 'sem_plano',
  itens jsonb NOT NULL DEFAULT '[]'::jsonb
);
CREATE INDEX IF NOT EXISTS planejamento_varreduras_idx ON public.planejamento_varreduras (executado_em DESC);
ALTER TABLE public.planejamento_varreduras ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_ler_planejamento_varreduras" ON public.planejamento_varreduras;
CREATE POLICY "auth_ler_planejamento_varreduras" ON public.planejamento_varreduras FOR SELECT TO authenticated USING (true);

-- Dias úteis (seg a sex, sem feriados) entre duas datas, no horário de Brasília.
CREATE OR REPLACE FUNCTION public.fn_dias_uteis(a timestamptz, b timestamptz) RETURNS integer LANGUAGE sql IMMUTABLE AS $$
  SELECT COUNT(*)::int FROM generate_series((a AT TIME ZONE 'America/Sao_Paulo')::date + 1, (b AT TIME ZONE 'America/Sao_Paulo')::date, interval '1 day') d
  WHERE extract(isodow FROM d) < 6;
$$;

-- Quanto do plano mensal (12 valores) já deveria ter acontecido até hoje: meses fechados + fração do mês atual.
CREATE OR REPLACE FUNCTION public.fn_plano_ate_hoje(arr jsonb, hoje date) RETURNS numeric LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE m int := extract(month FROM hoje); dm int := extract(day FROM (date_trunc('month', hoje) + interval '1 month - 1 day')); i int; t numeric := 0;
BEGIN
  IF arr IS NULL OR jsonb_typeof(arr) <> 'array' THEN RETURN NULL; END IF;
  FOR i IN 1..m-1 LOOP t := t + COALESCE((arr->>(i-1))::numeric, 0); END LOOP;
  RETURN round(t + COALESCE((arr->>(m-1))::numeric, 0) * extract(day FROM hoje) / dm, 2);
END $$;

-- Monta um item da varredura. modo: 'min' (quanto mais, melhor), 'faixa' (perto do plano), 'max' (quanto menos, melhor)
CREATE OR REPLACE FUNCTION public.fn_item_varredura(p_area text, p_titulo text, p_planejado numeric, p_realizado numeric, p_unidade text, p_modo text, p_detalhe text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE pct numeric; st text;
BEGIN
  IF p_modo = 'max' THEN
    st := CASE WHEN p_realizado <= p_planejado THEN 'ok' WHEN p_realizado <= p_planejado + 3 THEN 'atencao' ELSE 'critico' END;
    pct := NULL;
  ELSE
    IF COALESCE(p_planejado, 0) <= 0 THEN pct := NULL; st := 'sem_dado';
    ELSE
      pct := round(p_realizado / p_planejado * 100, 1);
      IF p_modo = 'faixa' THEN st := CASE WHEN pct BETWEEN 85 AND 115 THEN 'ok' WHEN pct BETWEEN 60 AND 130 THEN 'atencao' ELSE 'critico' END;
      ELSE st := CASE WHEN pct >= 95 THEN 'ok' WHEN pct >= 70 THEN 'atencao' ELSE 'critico' END; END IF;
    END IF;
  END IF;
  RETURN jsonb_build_object('area', p_area, 'titulo', p_titulo, 'planejado', p_planejado, 'realizado', p_realizado, 'pct', pct, 'status', st, 'unidade', p_unidade, 'detalhe', p_detalhe);
END $$;

CREATE OR REPLACE FUNCTION public.planejamento_varredura(p_ano integer DEFAULT NULL, p_origem text DEFAULT 'automatica')
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_hoje date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
  v_ano int := COALESCE(p_ano, extract(year FROM (now() AT TIME ZONE 'America/Sao_Paulo'))::int);
  v_ini date; v_itens jsonb := '[]'::jsonb; v_id uuid; v_geral text;
  v_receita jsonb; v_mkt jsonb; v_cres jsonb; v_sla jsonb;
  v_plan numeric; v_real numeric; v_piso numeric; v_saldo numeric; v_prazo numeric; v_meta numeric;
  v_n int; v_dentro int; v_abertos int; v_mes int := extract(month FROM v_hoje);
BEGIN
  v_ini := make_date(v_ano, 1, 1);
  SELECT valores INTO v_receita FROM financeiro_budget WHERE ano = v_ano AND tipo = 'receita' ORDER BY ordem LIMIT 1;
  SELECT dados INTO v_mkt  FROM planejamento_modelos WHERE ano = v_ano AND chave = 'marketing';
  SELECT dados INTO v_cres FROM planejamento_modelos WHERE ano = v_ano AND chave = 'crescimento';
  SELECT dados INTO v_sla  FROM planejamento_modelos WHERE ano = v_ano AND chave = 'sla';

  IF v_hoje >= v_ini THEN
    -- Financeiro: faturamento (notas fiscais; sem notas, vendas faturadas) e caixa acima do piso
    IF v_receita IS NOT NULL THEN
      v_plan := fn_plano_ate_hoje(v_receita, v_hoje);
      SELECT COALESCE(SUM(valor_servicos), 0) INTO v_real FROM ca_nfse
        WHERE data_emissao >= v_ini AND data_emissao < v_hoje + 1 AND upper(COALESCE(situacao, '')) ~ 'EMITID|NORMAL|PROCESSAD|GERAD|SUCESSO' AND upper(COALESCE(situacao, '')) !~ 'CANCEL|FALHA|ERRO|REJEIT';
      IF v_real = 0 THEN
        SELECT COALESCE(SUM(valor_total), 0) INTO v_real FROM ca_vendas
          WHERE data_emissao >= v_ini AND data_emissao < v_hoje + 1 AND upper(COALESCE(status::text, '')) ~ 'FATURAD' AND upper(COALESCE(status::text, '')) !~ 'CANCEL|ESTORN|DEVOLV';
      END IF;
      v_itens := v_itens || fn_item_varredura('financeiro', 'Faturamento acumulado', v_plan, v_real, 'brl', 'min', 'notas fiscais emitidas desde 1º de janeiro');
    END IF;
    SELECT NULLIF(config->>'piso', '')::numeric INTO v_piso FROM financeiro_estrategia WHERE id = 1;
    IF COALESCE(v_piso, 0) > 0 THEN
      SELECT COALESCE(SUM(saldo), 0) INTO v_saldo FROM ca_saldos WHERE COALESCE(ativo, true);
      v_itens := v_itens || fn_item_varredura('financeiro', 'Caixa acima do piso (novo zero)', v_piso, v_saldo, 'brl', 'min', 'saldo em contas contra o piso definido na estratégia de caixa');
    END IF;

    -- Comercial: contratos novos e receita recorrente (plano salvo na aba Comercial)
    IF v_cres #> '{plano,novos}' IS NOT NULL THEN
      v_plan := fn_plano_ate_hoje(v_cres #> '{plano,novos}', v_hoje);
      SELECT COUNT(*) INTO v_n FROM ca_contratos WHERE data_inicio >= v_ini AND data_inicio < v_hoje + 1 AND COALESCE(status, '') !~* 'cancel';
      v_itens := v_itens || fn_item_varredura('comercial', 'Contratos novos no ano', v_plan, v_n, 'numero', 'min', 'contratos do Conta Azul iniciados desde 1º de janeiro');
    END IF;
    IF v_cres #> '{plano,recorrente}' IS NOT NULL THEN
      v_plan := COALESCE((v_cres #>> ARRAY['plano', 'recorrente', (v_mes - 1)::text])::numeric, 0);
      SELECT COALESCE(SUM(valor), 0) INTO v_real FROM ca_contratos WHERE COALESCE(status, '') ~* 'active|ativo';
      v_itens := v_itens || fn_item_varredura('comercial', 'Receita recorrente do mês', v_plan, v_real, 'brl', 'min', 'soma dos contratos ativos contra o recorrente planejado para este mês');
    END IF;

    -- Marketing: investimento (Google Ads) e contatos novos no CRM
    IF v_mkt #> '{plano,investimento}' IS NOT NULL THEN
      v_plan := fn_plano_ate_hoje(v_mkt #> '{plano,investimento}', v_hoje);
      SELECT COALESCE(SUM(spend), 0) INTO v_real FROM mkt_google_ads WHERE date >= v_ini AND date <= v_hoje;
      v_itens := v_itens || fn_item_varredura('marketing', 'Investimento acumulado', v_plan, v_real, 'brl', 'faixa', 'gasto no Google Ads contra o planejado (só considera o Google Ads)');
    END IF;
    IF v_mkt #> '{plano,contatos}' IS NOT NULL THEN
      v_plan := fn_plano_ate_hoje(v_mkt #> '{plano,contatos}', v_hoje);
      SELECT COUNT(*) INTO v_n FROM crm_leads WHERE criado_em >= v_ini AND criado_em < v_hoje + 1 AND NOT COALESCE(arquivado, false);
      v_itens := v_itens || fn_item_varredura('marketing', 'Contatos gerados', v_plan, v_n, 'numero', 'min', 'novos leads no CRM desde 1º de janeiro');
    END IF;

    -- Logística: cumprimento do SLA (dias úteis da criação do pedido até a conclusão)
    IF v_sla -> 'etapas' IS NOT NULL THEN
      SELECT COALESCE(SUM((e->>'prazo')::numeric), 0) INTO v_prazo FROM jsonb_array_elements(v_sla -> 'etapas') e;
      v_meta := COALESCE(NULLIF(v_sla->>'metaCumprimento', '')::numeric, 90);
      IF v_prazo > 0 THEN
        SELECT COUNT(*), COUNT(*) FILTER (WHERE fn_dias_uteis(criado_em, COALESCE(concluido_em, atualizado_em)) <= v_prazo)
          INTO v_n, v_dentro FROM logistica_pedidos
          WHERE etapa = 'concluido' AND NOT COALESCE(arquivado, false) AND COALESCE(concluido_em, atualizado_em) >= v_ini;
        IF v_n > 0 THEN v_itens := v_itens || fn_item_varredura('logistica', 'Serviços entregues dentro do SLA', v_meta, round(v_dentro::numeric / v_n * 100, 1), 'pct', 'min', v_dentro || ' de ' || v_n || ' concluídos em até ' || v_prazo || ' dias úteis'); END IF;
        SELECT COUNT(*) INTO v_abertos FROM logistica_pedidos
          WHERE etapa NOT IN ('concluido', 'cancelado') AND NOT COALESCE(arquivado, false) AND fn_dias_uteis(criado_em, now()) > v_prazo;
        v_itens := v_itens || fn_item_varredura('logistica', 'Pedidos abertos além do SLA', 0, v_abertos, 'numero', 'max', 'pedidos em andamento há mais de ' || v_prazo || ' dias úteis');
      END IF;
    END IF;
  END IF;

  v_geral := CASE
    WHEN jsonb_array_length(v_itens) = 0 THEN 'sem_plano'
    WHEN EXISTS (SELECT 1 FROM jsonb_array_elements(v_itens) i WHERE i->>'status' = 'critico') THEN 'critico'
    WHEN EXISTS (SELECT 1 FROM jsonb_array_elements(v_itens) i WHERE i->>'status' = 'atencao') THEN 'atencao'
    ELSE 'ok' END;
  INSERT INTO planejamento_varreduras (ano, origem, status_geral, itens) VALUES (v_ano, p_origem, v_geral, v_itens) RETURNING id INTO v_id;
  RETURN v_id;
END $$;
GRANT EXECUTE ON FUNCTION public.planejamento_varredura(integer, text) TO authenticated, service_role;

-- Dias 1 e 16 de cada mês, 11:00 UTC (08:00 em Brasília): a cada 15 dias, aproximadamente.
CREATE EXTENSION IF NOT EXISTS pg_cron;
SELECT cron.unschedule('planejamento-varredura') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'planejamento-varredura');
SELECT cron.schedule('planejamento-varredura', '0 11 1,16 * *', $job$ SELECT public.planejamento_varredura(NULL, 'automatica'); $job$);

SELECT public.planejamento_varredura(NULL, 'manual') AS primeira_varredura;
