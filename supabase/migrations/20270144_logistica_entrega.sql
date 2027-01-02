-- Lógica de entrega do pedido (Logística): prazo do comercial, data de entrega, e as etapas com prazo e data em que foram feitas:
-- 1) cobrança + nota fiscal  2) compra do material  3) material separado  4) agendamento  5) entrega.
-- Só adiciona colunas (nada é apagado). Para desfazer: veja o bloco comentado no fim.
alter table public.logistica_pedidos
  add column if not exists prazo_comercial date,          -- prazo que o comercial estipulou (vem do orçamento; fica guardado mesmo se o prazo operacional mudar)
  add column if not exists data_entrega date,             -- data que a Logística estipula para entregar
  add column if not exists prazo_cobranca date,           -- prazo para cobrar e emitir a nota
  add column if not exists cobranca_feita_em date,
  add column if not exists nf_emitida_em date,
  add column if not exists prazo_compra date,             -- prazo para comprar o material
  add column if not exists compra_feita_em date,
  add column if not exists material_separado_em date,
  add column if not exists agendado_em date,
  add column if not exists entregue_em date;

-- Prazo do comercial: pedidos já existentes que vieram do orçamento
update public.logistica_pedidos set prazo_comercial = prazo_entrega
 where prazo_comercial is null and prazo_entrega is not null and prazo_origem = 'orcamento';

-- Pedidos novos: quando o prazo nasce do orçamento, guarda também como prazo do comercial
create or replace function public.fn_guardar_prazo_comercial() returns trigger language plpgsql as $$
begin
  if new.prazo_comercial is null and new.prazo_entrega is not null and new.prazo_origem = 'orcamento' then
    new.prazo_comercial := new.prazo_entrega;
  end if;
  return new;
end $$;
drop trigger if exists zz_prazo_comercial on public.logistica_pedidos;
create trigger zz_prazo_comercial before insert or update on public.logistica_pedidos
  for each row execute function public.fn_guardar_prazo_comercial();

-- DESFAZER (só se precisar):
-- drop trigger if exists zz_prazo_comercial on public.logistica_pedidos; drop function if exists public.fn_guardar_prazo_comercial();
-- alter table public.logistica_pedidos drop column if exists prazo_comercial, drop column if exists data_entrega, drop column if exists prazo_cobranca,
--   drop column if exists cobranca_feita_em, drop column if exists nf_emitida_em, drop column if exists prazo_compra, drop column if exists compra_feita_em,
--   drop column if exists material_separado_em, drop column if exists agendado_em, drop column if exists entregue_em;
