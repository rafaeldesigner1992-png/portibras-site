-- ============================================================================
-- Orçamentos enviados ao cliente (CRM) ligados ao Conta Azul -> pedido -> cobranças -> pagamento
-- Rode UMA vez no Supabase > SQL Editor (depois de 20261217_ativo_so_faturado e 20261215_fluxo_cards). Pode repetir.
--
-- Fluxo:
--  1. Vendedor anexa o PDF de cada orçamento enviado; o sistema lê o número e grava aqui.
--  2. fn_vincular_orcamentos_ca() cruza o número com ca_vendas (que o sync já traz com status ORCAMENTO / FATURADO).
--  3. O orçamento ESCOLHIDO define o valor do card do CRM.
--  4. Quando a venda do orçamento escolhido vira FATURADA no Conta Azul, o lead fecha e o pedido nasce na Logística.
--  5. As cobranças do Conta Azul daquela venda ("Venda 123") entram no card e o pagamento é conferido sozinho.
-- ============================================================================

create table if not exists public.crm_orcamentos_enviados (
  id            uuid primary key default gen_random_uuid(),
  lead_id       uuid not null references public.crm_leads(id) on delete cascade,
  numero        text,                       -- número do orçamento (lido do PDF, editável)
  valor         numeric(12,2),              -- valor (do Conta Azul quando vinculado; senão digitado/lido do PDF)
  arquivo_nome  text,
  arquivo_path  text,                       -- caminho no bucket "propostas"
  ca_venda_id   text,                       -- vínculo com ca_vendas.id
  ca_status     text,                       -- status no Conta Azul (ORCAMENTO, FATURADO...)
  ca_cliente    text,
  escolhido     boolean not null default false,
  escolhido_em  timestamptz,
  criado_em     timestamptz not null default now(),
  criado_por    text
);
create index if not exists coe_lead_idx   on public.crm_orcamentos_enviados (lead_id);
create index if not exists coe_numero_idx on public.crm_orcamentos_enviados (numero);
-- só um orçamento escolhido por lead
create unique index if not exists coe_um_escolhido_uq on public.crm_orcamentos_enviados (lead_id) where escolhido;

alter table public.crm_orcamentos_enviados enable row level security;
drop policy if exists coe_all on public.crm_orcamentos_enviados;
create policy coe_all on public.crm_orcamentos_enviados for all to authenticated using (true) with check (true);

-- Logística: vínculo e pagamento
alter table public.logistica_pedidos add column if not exists ca_venda_id        text;
alter table public.logistica_pedidos add column if not exists ca_venda_numero    text;
alter table public.logistica_pedidos add column if not exists pagamento_status   text;  -- sem_cobranca | aguardando | parcial | pago | atrasado
alter table public.logistica_pedidos add column if not exists cobrado_valor      numeric(12,2);
alter table public.logistica_pedidos add column if not exists pago_valor         numeric(12,2);
alter table public.logistica_pedidos add column if not exists pagamento_checado_em timestamptz;

-- Cobranças: a que venda pertencem
alter table public.ca_cobrancas add column if not exists venda_numero text;
alter table public.ca_cobrancas add column if not exists venda_id     text;
create index if not exists ca_cobr_venda_idx on public.ca_cobrancas (venda_numero);

-- Normaliza número: só dígitos, sem zeros à esquerda
create or replace function public.fn_num_norm(t text) returns text
language sql immutable as $$ select nullif(ltrim(regexp_replace(coalesce(t,''), '\D', '', 'g'), '0'), '') $$;

create or replace function public.fn_vincular_orcamentos_ca()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  n_vinc int := 0; n_pedidos int := 0; n_cobr int := 0; n_pag int := 0;
  r record;
begin
  -- 1) cobranças -> venda (pela descrição "Venda 123" que o Conta Azul gera)
  update public.ca_cobrancas c
     set venda_numero = fn_num_norm((regexp_match(c.descricao, 'venda\s*(?:n[º°o.]*\s*)?#?\s*(\d+)', 'i'))[1])
   where c.venda_numero is null
     and c.descricao ~* 'venda\s*(?:n[º°o.]*\s*)?#?\s*\d+';
  get diagnostics n_cobr = row_count;

  -- 2) orçamento enviado -> venda do Conta Azul (por número)
  for r in
    select o.id, v.id as venda_id, v.status, v.valor_total, v.cliente_nome
      from public.crm_orcamentos_enviados o
      join public.ca_vendas v on fn_num_norm(v.numero) = fn_num_norm(o.numero)
     where fn_num_norm(o.numero) is not null
       and (o.ca_venda_id is distinct from v.id or o.ca_status is distinct from v.status
            or (v.valor_total > 0 and o.valor is distinct from v.valor_total))
  loop
    update public.crm_orcamentos_enviados
       set ca_venda_id = r.venda_id, ca_status = r.status, ca_cliente = r.cliente_nome,
           valor = case when r.valor_total > 0 then r.valor_total else valor end
     where id = r.id;
    n_vinc := n_vinc + 1;
  end loop;

  -- 3) valor do card do CRM = valor do orçamento escolhido (enquanto o lead não fechou, ou sempre que o CA mudar o valor)
  update public.crm_leads l
     set valor_estimado = o.valor
    from public.crm_orcamentos_enviados o
   where o.lead_id = l.id and o.escolhido and o.valor is not null and o.valor > 0
     and l.valor_estimado is distinct from o.valor;

  update public.logistica_pedidos p
     set valor_venda = o.valor
    from public.crm_orcamentos_enviados o
   where o.lead_id = p.crm_lead_id and o.escolhido and o.valor is not null and o.valor > 0
     and not p.arquivado and p.etapa <> 'cancelado' and p.valor_venda is distinct from o.valor;

  -- 4) orçamento escolhido virou venda FATURADA -> fecha o lead e cria o pedido (uma vez só)
  for r in
    select o.*, l.nome, l.empresa, l.telefone, l.email, l.tipo_negocio, l.observacoes, l.etapa as lead_etapa,
           l.endereco_atendimento, l.endereco_fiscal, l.cnpj, coalesce(l.ciclo,1) as ciclo
      from public.crm_orcamentos_enviados o
      join public.crm_leads l on l.id = o.lead_id
     where o.escolhido and upper(coalesce(o.ca_status,'')) like '%FATURADO%'
  loop
    if r.lead_etapa <> 'fechado' then
      update public.crm_leads set etapa = 'fechado', data_fechamento = now() where id = r.lead_id;
    end if;
    if not exists (select 1 from public.logistica_pedidos p
                    where p.crm_lead_id = r.lead_id and not p.arquivado and p.etapa <> 'cancelado' and coalesce(p.ciclo,1) = r.ciclo) then
      insert into public.logistica_pedidos
        (crm_lead_id, cliente_nome, cliente_empresa, cliente_telefone, cliente_email, cliente_endereco, cnpj,
         tipo_servico, valor_venda, observacoes_crm, etapa, tipo_cobranca, ciclo)
      values
        (r.lead_id, r.nome, r.empresa, r.telefone, r.email, coalesce(r.endereco_atendimento, r.endereco_fiscal), r.cnpj,
         r.tipo_negocio, nullif(r.valor,0), r.observacoes, 'tratamento', 'antes', r.ciclo);
      n_pedidos := n_pedidos + 1;
    end if;
  end loop;

  -- 5) amarra o pedido à venda do Conta Azul
  update public.logistica_pedidos p
     set ca_venda_id = o.ca_venda_id,
         ca_venda_numero = fn_num_norm(o.numero)
    from public.crm_orcamentos_enviados o
   where o.lead_id = p.crm_lead_id and o.escolhido and o.ca_venda_id is not null
     and not p.arquivado and p.etapa <> 'cancelado'
     and (p.ca_venda_id is distinct from o.ca_venda_id or p.ca_venda_numero is distinct from fn_num_norm(o.numero));

  -- 6) pagamento: confere as cobranças da venda (quem paga é o Conta Azul / fluxo de caixa)
  with s as (
    select p.id as pedido_id,
           count(c.*) as n,
           coalesce(sum(c.valor),0) as cobrado,
           coalesce(sum(case when c.pago_em is not null or coalesce(c.valor_pago,0) >= c.valor and c.valor > 0
                                  or upper(coalesce(c.status,'')) similar to '%(RECEBIDO|QUITADO|ACQUITTED|PAID|PAGO)%'
                             then greatest(c.valor_pago, case when c.valor_pago = 0 then c.valor else c.valor_pago end) else 0 end),0) as pago,
           bool_or(c.vencimento < now() - interval '1 day'
                   and not (c.pago_em is not null or upper(coalesce(c.status,'')) similar to '%(RECEBIDO|QUITADO|ACQUITTED|PAID|PAGO)%')) as atrasada
      from public.logistica_pedidos p
      left join public.ca_cobrancas c on c.venda_numero = p.ca_venda_numero and c.tipo = 'receita'
     where p.ca_venda_numero is not null and not p.arquivado and p.etapa <> 'cancelado'
     group by p.id
  )
  update public.logistica_pedidos p
     set cobrado_valor = s.cobrado, pago_valor = s.pago, pagamento_checado_em = now(),
         pagamento_status = case when s.n = 0 then 'aguardando'
                                 when s.pago >= s.cobrado and s.cobrado > 0 then 'pago'
                                 when s.pago > 0 then 'parcial'
                                 when s.atrasada then 'atrasado'
                                 else 'aguardando' end
    from s
   where s.pedido_id = p.id
     and (p.pagamento_status is distinct from (case when s.n = 0 then 'aguardando'
                                 when s.pago >= s.cobrado and s.cobrado > 0 then 'pago'
                                 when s.pago > 0 then 'parcial'
                                 when s.atrasada then 'atrasado'
                                 else 'aguardando' end)
          or p.cobrado_valor is distinct from s.cobrado or p.pago_valor is distinct from s.pago);
  get diagnostics n_pag = row_count;

  return jsonb_build_object('orcamentos_vinculados', n_vinc, 'pedidos_criados', n_pedidos,
                            'cobrancas_ligadas', n_cobr, 'pagamentos_atualizados', n_pag);
end $$;

grant execute on function public.fn_vincular_orcamentos_ca() to authenticated, service_role;

select public.fn_vincular_orcamentos_ca();
