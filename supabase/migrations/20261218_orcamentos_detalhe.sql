-- ============================================================================
-- Orçamentos: detalhes completos do Conta Azul (materiais, valores, prazo, pagamento) + busca por CNPJ
-- Rode UMA vez no Supabase > SQL Editor, DEPOIS de 20261218_orcamentos_enviados.sql. Pode repetir.
-- ============================================================================
alter table public.crm_orcamentos_enviados add column if not exists detalhe    jsonb;
alter table public.crm_orcamentos_enviados add column if not exists detalhe_em timestamptz;

-- Busca de orçamentos em aberto no Conta Azul: por CNPJ (comparando só os números) e/ou nome/número.
-- Acha o cliente pelo CNPJ também via cadastro de clientes (ca_cliente_id), porque a venda nem sempre traz o documento.
create or replace function public.fn_buscar_orcamentos_ca(p_termo text default '', p_cnpj text default '')
returns table (id text, numero text, cliente_nome text, cliente_documento text, valor_total numeric, status text, data_emissao timestamptz)
language sql stable security definer set search_path = public as $$
  with c as (select regexp_replace(coalesce(p_cnpj,''), '\D', '', 'g') as d, trim(coalesce(p_termo,'')) as t)
  select v.id, v.numero, v.cliente_nome, v.cliente_documento, v.valor_total, v.status, v.data_emissao
    from public.ca_vendas v, c
   where (upper(coalesce(v.status,'')) like '%ORCAMENTO%' or upper(coalesce(v.status,'')) like '%ORÇAMENTO%')
     and (
       (length(c.d) >= 11 and (
           regexp_replace(coalesce(v.cliente_documento,''), '\D', '', 'g') = c.d
        or (coalesce(v.ca_cliente_id,'') <> '' and v.ca_cliente_id in (select cl.ca_cliente_id from public.clientes cl where regexp_replace(coalesce(cl.cnpj,''), '\D', '', 'g') = c.d and coalesce(cl.ca_cliente_id,'') <> ''))
        or lower(trim(v.cliente_nome)) in (select lower(trim(cl.nome)) from public.clientes cl where regexp_replace(coalesce(cl.cnpj,''), '\D', '', 'g') = c.d)
       ))
       or (length(c.d) < 11 and c.t <> '' and (v.cliente_nome ilike '%'||c.t||'%' or fn_num_norm(v.numero) = fn_num_norm(c.t)))
       or (length(c.d) < 11 and c.t = '')
     )
   order by v.data_emissao desc nulls last
   limit 60
$$;
grant execute on function public.fn_buscar_orcamentos_ca(text, text) to authenticated;

create or replace function public.fn_vincular_orcamentos_ca()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  n_vinc int := 0; n_pedidos int := 0; n_cobr int := 0; n_pag int := 0;
  r record; v_ped uuid;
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
    -- materiais do orçamento escolhido -> Aquisição do pedido (só se o pedido ainda não tem nenhum item)
    select p.id into v_ped from public.logistica_pedidos p
     where p.crm_lead_id = r.lead_id and not p.arquivado and p.etapa <> 'cancelado' and coalesce(p.ciclo,1) = r.ciclo limit 1;
    if v_ped is not null and jsonb_typeof(r.detalhe->'itens') = 'array'
       and not exists (select 1 from public.logistica_aquisicoes a where a.pedido_id = v_ped) then
      insert into public.logistica_aquisicoes (pedido_id, nome, quantidade, unidade, custo_unitario, status, observacoes)
      select v_ped, coalesce(nullif(it->>'nome',''), 'Item'), coalesce(nullif(it->>'quantidade','')::numeric, 1),
             coalesce(nullif(it->>'unidade',''), 'un'), nullif(it->>'valor_unitario','')::numeric, 'pendente',
             'Vindo do orçamento ' || coalesce(r.numero,'') || ' (Conta Azul)'
        from jsonb_array_elements(r.detalhe->'itens') it;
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
