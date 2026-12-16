-- Liga cada pedido da Logística (e cada renovação) ao CNPJ do cliente. Não apaga nem altera nenhum outro dado.
-- Execute no Supabase Dashboard > SQL Editor. Pode rodar mais de uma vez.

alter table public.logistica_pedidos add column if not exists cnpj text;
alter table public.crm_renovacoes    add column if not exists cnpj text;
create index if not exists logp_cnpj_idx on public.logistica_pedidos (cnpj);
create index if not exists renov_cnpj_idx on public.crm_renovacoes (cnpj);

-- Descobre o CNPJ: 1) do lead do CRM que originou o pedido; 2) da Base de Clientes pelo nome, só se o nome for único.
create or replace function public.resolver_cnpj_pedido(p_lead uuid, p_empresa text, p_nome text)
returns text language sql stable as $$
  select coalesce(
    (select regexp_replace(l.cnpj, '\D', '', 'g') from public.crm_leads l
       where l.id = p_lead and length(regexp_replace(coalesce(l.cnpj, ''), '\D', '', 'g')) = 14),
    (select case when count(distinct d) = 1 then min(d) end
       from (select regexp_replace(c.cnpj, '\D', '', 'g') as d from public.clientes c
              where lower(btrim(c.nome)) in (lower(btrim(coalesce(p_empresa, ''))), lower(btrim(coalesce(p_nome, ''))))
                and btrim(coalesce(p_empresa, p_nome, '')) <> '') q
      where length(d) = 14)
  ) $$;

-- Novos pedidos (e pedidos editados que ainda estão sem CNPJ) recebem o CNPJ sozinhos.
create or replace function public.pedido_preenche_cnpj() returns trigger language plpgsql as $$
begin
  if new.cnpj is null or btrim(new.cnpj) = '' then
    new.cnpj := public.resolver_cnpj_pedido(new.crm_lead_id, new.cliente_empresa, new.cliente_nome);
  else
    new.cnpj := regexp_replace(new.cnpj, '\D', '', 'g');
  end if;
  return new;
end $$;
drop trigger if exists trg_logp_cnpj on public.logistica_pedidos;
create trigger trg_logp_cnpj before insert or update on public.logistica_pedidos
  for each row execute function public.pedido_preenche_cnpj();

create or replace function public.renovacao_preenche_cnpj() returns trigger language plpgsql as $$
begin
  if (new.cnpj is null or btrim(new.cnpj) = '') and new.pedido_id is not null then
    select p.cnpj into new.cnpj from public.logistica_pedidos p where p.id = new.pedido_id;
  end if;
  if new.cnpj is null or btrim(new.cnpj) = '' then
    new.cnpj := public.resolver_cnpj_pedido(null, new.cliente_empresa, new.cliente_nome);
  end if;
  return new;
end $$;
drop trigger if exists trg_renov_cnpj on public.crm_renovacoes;
create trigger trg_renov_cnpj before insert or update on public.crm_renovacoes
  for each row execute function public.renovacao_preenche_cnpj();

-- Preenche os pedidos e renovações que já existem (sem mexer na data de atualização dos cards).
alter table public.logistica_pedidos disable trigger trg_logp_ts;
update public.logistica_pedidos set cnpj = public.resolver_cnpj_pedido(crm_lead_id, cliente_empresa, cliente_nome) where cnpj is null;
alter table public.logistica_pedidos enable trigger trg_logp_ts;
update public.crm_renovacoes set cnpj = coalesce((select p.cnpj from public.logistica_pedidos p where p.id = pedido_id),
  public.resolver_cnpj_pedido(null, cliente_empresa, cliente_nome)) where cnpj is null;

-- Conferência: quantos ficaram sem CNPJ (a lista abaixo mostra quais; preencha à mão no cadastro do cliente/lead).
select count(*) filter (where cnpj is null) as pedidos_sem_cnpj, count(*) as pedidos_total from public.logistica_pedidos;
select id, cliente_empresa, cliente_nome, etapa from public.logistica_pedidos where cnpj is null order by criado_em desc;
