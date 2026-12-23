-- Premissas do planejamento (funil de marketing, crescimento, SLA). Uma linha por ano e chave.
-- Rode UMA vez no Supabase → SQL Editor. Pode rodar de novo sem problema.
CREATE TABLE IF NOT EXISTS public.planejamento_modelos (
  ano integer NOT NULL,
  chave text NOT NULL,
  dados jsonb NOT NULL DEFAULT '{}'::jsonb,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (ano, chave)
);
ALTER TABLE public.planejamento_modelos ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_planejamento_modelos" ON public.planejamento_modelos;
CREATE POLICY "auth_planejamento_modelos" ON public.planejamento_modelos FOR ALL TO authenticated USING (true) WITH CHECK (true);
