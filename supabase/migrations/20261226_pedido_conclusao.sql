-- Data de conclusão do serviço: registrada sozinha quando o pedido vai para "concluído".
-- Rode UMA vez no Supabase → SQL Editor. Pode rodar de novo sem problema.
ALTER TABLE public.logistica_pedidos ADD COLUMN IF NOT EXISTS concluido_em timestamptz;

-- Pedidos que já estão concluídos: usa a última alteração como melhor estimativa.
UPDATE public.logistica_pedidos SET concluido_em = atualizado_em WHERE etapa = 'concluido' AND concluido_em IS NULL;

CREATE OR REPLACE FUNCTION public.logp_registrar_conclusao() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.etapa = 'concluido' THEN
    IF TG_OP = 'INSERT' OR OLD.etapa IS DISTINCT FROM 'concluido' THEN NEW.concluido_em := now(); END IF;
  ELSE
    NEW.concluido_em := NULL;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_logp_conclusao ON public.logistica_pedidos;
CREATE TRIGGER trg_logp_conclusao BEFORE INSERT OR UPDATE OF etapa ON public.logistica_pedidos
  FOR EACH ROW EXECUTE FUNCTION public.logp_registrar_conclusao();
