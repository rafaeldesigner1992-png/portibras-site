-- Origem do lead (de onde veio) para o marketing medir custo por lead e por contrato, por canal.
-- Supabase → SQL Editor → New query → cole tudo → Run. Pode rodar de novo.
ALTER TABLE public.crm_leads ADD COLUMN IF NOT EXISTS origem text;     -- google_ads | instagram | site | whatsapp | indicacao | hunter | base_clientes | renovacao | outro
ALTER TABLE public.crm_leads ADD COLUMN IF NOT EXISTS campanha text;   -- nome da campanha (quando vem do Google Ads)
CREATE INDEX IF NOT EXISTS crm_leads_origem_idx ON public.crm_leads (origem, criado_em);
-- Leads já existentes ficam sem origem; o Hunter e os cards criados pela base de clientes já nascem marcados.

-- Marca a fase 1 do marketing automático como em andamento na página Versões e melhorias (se ela já existir)
DO $$ BEGIN
  IF to_regclass('public.melhorias_roadmap') IS NOT NULL THEN
    UPDATE public.melhorias_roadmap SET status = 'andamento' WHERE titulo LIKE 'Marketing · Fase 1%' AND status = 'planejado';
    UPDATE public.melhorias_roadmap SET status = 'andamento' WHERE titulo LIKE 'Marketing automático e sazonal%' AND status = 'planejado';
  END IF;
END $$;
