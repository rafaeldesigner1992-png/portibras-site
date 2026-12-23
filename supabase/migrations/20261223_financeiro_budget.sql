-- Orçamento anual (budget) da empresa: uma linha por item, 12 valores (jan..dez).
-- Rode UMA vez no Supabase → SQL Editor. Pode rodar de novo sem problema.
CREATE TABLE IF NOT EXISTS public.financeiro_budget (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ano integer NOT NULL,
  tipo text NOT NULL CHECK (tipo IN ('receita', 'custo')),
  nome text NOT NULL,
  valores jsonb NOT NULL DEFAULT '[0,0,0,0,0,0,0,0,0,0,0,0]'::jsonb,
  ordem integer NOT NULL DEFAULT 0,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS financeiro_budget_ano_idx ON public.financeiro_budget (ano, ordem);
ALTER TABLE public.financeiro_budget ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_financeiro_budget" ON public.financeiro_budget;
CREATE POLICY "auth_financeiro_budget" ON public.financeiro_budget FOR ALL TO authenticated USING (true) WITH CHECK (true);
