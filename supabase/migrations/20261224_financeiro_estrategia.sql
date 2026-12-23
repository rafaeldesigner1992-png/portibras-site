-- Estratégia de caixa: guarda o piso ("novo zero") e as opções. Uma linha só (id = 1).
-- Rode UMA vez no Supabase → SQL Editor. Pode rodar de novo sem problema.
CREATE TABLE IF NOT EXISTS public.financeiro_estrategia (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.financeiro_estrategia ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_financeiro_estrategia" ON public.financeiro_estrategia;
CREATE POLICY "auth_financeiro_estrategia" ON public.financeiro_estrategia FOR ALL TO authenticated USING (true) WITH CHECK (true);
