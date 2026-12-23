-- Planejamento estratégico anual: objetivos, metas, iniciativas e riscos por área.
-- Rode UMA vez no Supabase → SQL Editor. Pode rodar de novo sem problema.
CREATE TABLE IF NOT EXISTS public.planejamento_itens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ano integer NOT NULL,
  area text NOT NULL CHECK (area IN ('marketing', 'comercial', 'logistica', 'financeiro')),
  tipo text NOT NULL CHECK (tipo IN ('objetivo', 'meta', 'iniciativa', 'risco')),
  titulo text NOT NULL,
  detalhe text,
  responsavel text,
  trimestre integer CHECK (trimestre BETWEEN 1 AND 4),
  status text NOT NULL DEFAULT 'planejado' CHECK (status IN ('ideia', 'planejado', 'andamento', 'concluido', 'bloqueado')),
  alvo numeric,
  atual numeric,
  unidade text CHECK (unidade IN ('brl', 'numero', 'pct')),
  ordem integer NOT NULL DEFAULT 0,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS planejamento_itens_idx ON public.planejamento_itens (ano, area, tipo, ordem);
ALTER TABLE public.planejamento_itens ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_planejamento_itens" ON public.planejamento_itens;
CREATE POLICY "auth_planejamento_itens" ON public.planejamento_itens FOR ALL TO authenticated USING (true) WITH CHECK (true);
