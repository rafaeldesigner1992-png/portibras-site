-- ============================================================================
-- Prazo do pedido vem do orçamento fechado (Comercial) e pode ser ajustado no card da Logística.
-- Rode UMA vez no Supabase > SQL Editor. Pode repetir.
--  - prazo_origem: 'orcamento' (veio do orçamento escolhido), 'manual' (alterado no card) ou 'agente' (plano do agente)
--  - Pedido novo: se o orçamento escolhido do lead tem "prazo_entrega", o pedido já nasce com o prazo.
--      * número (ex.: 25)  = dias úteis contados do sinal (ou de hoje, se o sinal ainda não foi pago)
--      * data (dd/mm/aaaa ou aaaa-mm-dd) = essa data
--  - Pedidos abertos que estão sem prazo recebem o do orçamento (uma vez).
-- ============================================================================
alter table public.logistica_pedidos add column if not exists prazo_origem text;

create or replace function public.fn_somar_dias_uteis(p_inicio date, p_n int)
returns date language plpgsql immutable as $$
declare d date := p_inicio; falta int := greatest(p_n, 0);
begin
  while falta > 0 loop
    d := d + 1;
    if extract(isodow from d) < 6 then falta := falta - 1; end if;
  end loop;
  return d;
end $$;

create or replace function public.fn_prazo_do_orcamento(p_lead uuid, p_base date)
returns date language plpgsql stable security definer set search_path = public as $$
declare t text; r date;
begin
  select nullif(trim(o.detalhe->>'prazo_entrega'), '') into t
    from public.crm_orcamentos_enviados o
   where o.lead_id = p_lead and o.escolhido
   order by o.escolhido_em desc nulls last limit 1;
  if t is null then return null; end if;
  if t ~ '^\d{1,3}$' then return public.fn_somar_dias_uteis(coalesce(p_base, current_date), t::int); end if;
  begin
    if t ~ '^\d{4}-\d{2}-\d{2}' then r := substr(t, 1, 10)::date;
    elsif t ~ '^\d{2}/\d{2}/\d{4}' then r := to_date(substr(t, 1, 10), 'DD/MM/YYYY');
    end if;
  exception when others then r := null; end;
  return r;
end $$;

create or replace function public.trg_pedido_prazo_orcamento()
returns trigger language plpgsql as $$
begin
  if new.prazo_entrega is null and new.crm_lead_id is not null then
    new.prazo_entrega := public.fn_prazo_do_orcamento(new.crm_lead_id, new.data_sinal);
    if new.prazo_entrega is not null then new.prazo_origem := 'orcamento'; end if;
  end if;
  return new;
end $$;

drop trigger if exists trg_pedido_prazo_orcamento on public.logistica_pedidos;
create trigger trg_pedido_prazo_orcamento before insert on public.logistica_pedidos
  for each row execute function public.trg_pedido_prazo_orcamento();

-- pedidos já abertos e sem prazo: busca no orçamento escolhido
update public.logistica_pedidos p
   set prazo_entrega = public.fn_prazo_do_orcamento(p.crm_lead_id, coalesce(p.data_sinal, p.criado_em::date)),
       prazo_origem = 'orcamento'
 where p.prazo_entrega is null and p.crm_lead_id is not null
   and p.etapa not in ('concluido', 'cancelado') and not coalesce(p.arquivado, false)
   and public.fn_prazo_do_orcamento(p.crm_lead_id, coalesce(p.data_sinal, p.criado_em::date)) is not null;
