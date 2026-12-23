-- Custos lançados em cada pedido (Logística e Financeiro). Corrige o erro
-- "Could not find the table 'public.pedido_custos' in the schema cache".
-- Rode UMA vez no Supabase > SQL Editor. Pode repetir; não apaga nada que já exista.
CREATE TABLE IF NOT EXISTS public.pedido_custos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_id uuid NOT NULL REFERENCES public.logistica_pedidos(id) ON DELETE CASCADE,
  origem text NOT NULL DEFAULT 'logistica' CHECK (origem IN ('logistica', 'financeiro')),
  categoria text NOT NULL DEFAULT 'material',
  descricao text NOT NULL,
  valor numeric(12,2) NOT NULL DEFAULT 0,
  quantidade numeric(12,3) NOT NULL DEFAULT 1,
  automatico boolean NOT NULL DEFAULT false,
  data_referencia date,
  obs text,
  criado_em timestamptz NOT NULL DEFAULT now()
);
-- se a tabela já existia com menos colunas, completa
ALTER TABLE public.pedido_custos ADD COLUMN IF NOT EXISTS origem text NOT NULL DEFAULT 'logistica';
ALTER TABLE public.pedido_custos ADD COLUMN IF NOT EXISTS quantidade numeric(12,3) NOT NULL DEFAULT 1;
ALTER TABLE public.pedido_custos ADD COLUMN IF NOT EXISTS automatico boolean NOT NULL DEFAULT false;
ALTER TABLE public.pedido_custos ADD COLUMN IF NOT EXISTS data_referencia date;
ALTER TABLE public.pedido_custos ADD COLUMN IF NOT EXISTS obs text;
CREATE INDEX IF NOT EXISTS pedido_custos_pedido_idx ON public.pedido_custos (pedido_id);
ALTER TABLE public.pedido_custos ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_pedido_custos" ON public.pedido_custos;
CREATE POLICY "auth_pedido_custos" ON public.pedido_custos FOR ALL TO authenticated USING (true) WITH CHECK (true);
-- faz a API enxergar a tabela na hora
NOTIFY pgrst, 'reload schema';
