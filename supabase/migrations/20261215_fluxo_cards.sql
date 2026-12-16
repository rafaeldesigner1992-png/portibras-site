-- Fluxo único dos cards: CRM -> Logística/Financeiro -> Renovação. Um card nunca é apagado nem duplicado.
-- Execute no Supabase Dashboard > SQL Editor DEPOIS de 20261215_pedidos_cnpj.sql. Pode rodar mais de uma vez.
--
-- "ciclo": o mesmo card do CRM recomeça quando a garantia é renovada (ciclo 2, 3...), sem criar outro card.
-- "arquivado"/"duplicado_de": o repetido sai da tela, mas continua no banco apontando para o principal.

alter table public.crm_leads         add column if not exists arquivado boolean not null default false;
alter table public.crm_leads         add column if not exists duplicado_de uuid;
alter table public.crm_leads         add column if not exists ciclo int not null default 1;
alter table public.logistica_pedidos add column if not exists arquivado boolean not null default false;
alter table public.logistica_pedidos add column if not exists duplicado_de uuid;
alter table public.logistica_pedidos add column if not exists ciclo int not null default 1;
alter table public.crm_renovacoes    add column if not exists arquivado boolean not null default false;
alter table public.crm_renovacoes    add column if not exists duplicado_de uuid;

-- Travas contra duplicar: só entram quando NÃO existe duplicado ativo (use a tela "Fluxo dos Cards" para unir antes).
do $$
begin
  if exists (select 1 from public.logistica_pedidos
              where crm_lead_id is not null and not arquivado and etapa <> 'cancelado'
              group by crm_lead_id, ciclo having count(*) > 1) then
    raise notice 'Ainda há pedidos duplicados na Logística. Una-os em "Fluxo dos Cards" e rode este arquivo de novo para ativar a trava.';
  else
    create unique index if not exists logp_lead_ciclo_uq on public.logistica_pedidos (crm_lead_id, ciclo)
      where crm_lead_id is not null and not arquivado and etapa <> 'cancelado';
  end if;

  if exists (select 1 from public.crm_renovacoes
              where pedido_id is not null and not arquivado
              group by pedido_id having count(*) > 1) then
    raise notice 'Ainda há renovações duplicadas. Una-as em "Fluxo dos Cards" e rode este arquivo de novo para ativar a trava.';
  else
    create unique index if not exists renov_pedido_uq on public.crm_renovacoes (pedido_id)
      where pedido_id is not null and not arquivado;
  end if;
end $$;
