-- SEGURANÇA FASE 1 (C1): regras do banco por cargo, sem tirar acesso de ninguém que já usa a tela.
-- Como rodar: Supabase > SQL Editor > New query > cole TUDO > Run. Pode rodar de novo sem problema.
-- Para desfazer: rode o arquivo 20270129_rls_cargos_fase1_desfazer.sql.
-- O que muda: o TÉCNICO DE CAMPO deixa de ler/gravar financeiro, CRM, planejamento e marketing pelo banco
-- (as telas dele não usam essas tabelas). Quem é admin, financeiro, comercial, logística etc. continua igual.
-- Marketing e tokens do Google Ads passam a exigir o módulo certo / só o servidor.

-- 1) Funções de apoio (leem o cadastro de cargos que o sistema já usa)
create or replace function public.perfil_efetivo() returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select case when c.ativo then c.perfil_base end
       from public.usuarios u join public.cargos_acesso c on c.id = u.cargo_acesso_id
      where u.id = auth.uid()),
    (select u.perfil from public.usuarios u where u.id = auth.uid())
  )
$$;

create or replace function public.eh_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select u.perfil = 'admin' and coalesce(u.ativo, true) from public.usuarios u where u.id = auth.uid()), false)
$$;

create or replace function public.eh_tecnico() returns boolean
language sql stable security definer set search_path = public as $$
  select not public.eh_admin() and coalesce(public.perfil_efetivo(), '') = 'tecnico'
$$;

create or replace function public.tem_modulo(m text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.eh_admin() or coalesce((
    select case
      when c.id is not null and c.ativo then m = any(c.modulos)
      else case u.perfil
        when 'vendedor'   then m = any(array['meritos','dashboard','crm','hunter','contratos','orcamentos'])
        when 'tecnico'    then m = any(array['meritos','logistica','contratos'])
        when 'financeiro' then m = any(array['meritos','dashboard','financeiro'])
        when 'logistica'  then m = any(array['meritos','dashboard','logistica'])
        else false end
      end
    from public.usuarios u left join public.cargos_acesso c on c.id = u.cargo_acesso_id
    where u.id = auth.uid() and coalesce(u.ativo, true)
  ), false)
$$;

grant execute on function public.perfil_efetivo(), public.eh_admin(), public.eh_tecnico(), public.tem_modulo(text) to authenticated;

-- 2) Troca as regras "qualquer logado faz tudo" por regra de cargo, tabela por tabela.
-- Grupo "gestão": qualquer pessoa com acesso ao sistema, MENOS técnico de campo.
do $$
declare t text; p record;
begin
  foreach t in array array[
    'ca_cobrancas','ca_contas_pagar','ca_nfse','ca_saldos','ca_vendas',
    'financeiro_budget','financeiro_compras_pagar','financeiro_estrategia',
    'custo_atendimento_dia','custo_deslocamento_palavras','pedido_custos',
    'crm_orcamentos_enviados','planejamento_itens','planejamento_modelos','planejamento_varreduras',
    'logistica_consumiveis','logistica_consumiveis_compras','logistica_consumo_regras',
    'logistica_consumo_regra_itens','logistica_servico_materiais','logistica_tempos_servico'
  ] loop
    if to_regclass('public.'||t) is null then continue; end if;
    execute format('alter table public.%I enable row level security', t);
    for p in select policyname from pg_policies where schemaname='public' and tablename=t loop
      execute format('drop policy if exists %I on public.%I', p.policyname, t);
    end loop;
    execute format($f$create policy rls_gestao on public.%I for all to authenticated
      using (not public.eh_tecnico() and (public.tem_modulo('dashboard') or public.tem_modulo('financeiro') or public.tem_modulo('logistica') or public.tem_modulo('crm') or public.tem_modulo('orcamentos') or public.tem_modulo('contratos') or public.tem_modulo('marketing') or public.tem_modulo('pessoas')))
      with check (not public.eh_tecnico() and (public.tem_modulo('dashboard') or public.tem_modulo('financeiro') or public.tem_modulo('logistica') or public.tem_modulo('crm') or public.tem_modulo('orcamentos') or public.tem_modulo('contratos') or public.tem_modulo('marketing') or public.tem_modulo('pessoas')))$f$, t);
  end loop;
end $$;

-- Marketing: só quem tem o módulo marketing
do $$
declare t text; p record;
begin
  foreach t in array array['marketing_campanhas_ads','marketing_insights_ia','marketing_keywords','marketing_metas'] loop
    if to_regclass('public.'||t) is null then continue; end if;
    execute format('alter table public.%I enable row level security', t);
    for p in select policyname from pg_policies where schemaname='public' and tablename=t loop
      execute format('drop policy if exists %I on public.%I', p.policyname, t);
    end loop;
    execute format('create policy rls_marketing on public.%I for all to authenticated using (public.tem_modulo(''marketing'')) with check (public.tem_modulo(''marketing''))', t);
  end loop;
end $$;

-- Tokens do Google Ads: ninguém lê pelo site. Só as funções do servidor (service role ignoram RLS).
do $$
declare p record;
begin
  if to_regclass('public.google_ads_config') is not null then
    alter table public.google_ads_config enable row level security;
    for p in select policyname from pg_policies where schemaname='public' and tablename='google_ads_config' loop
      execute format('drop policy if exists %I on public.google_ads_config', p.policyname);
    end loop;
  end if;
end $$;

-- 3) CONFERÊNCIA (rode separado e me envie o resultado):
-- a) quem pode mudar o próprio perfil na tabela usuarios (risco de alguém virar admin):
--    select policyname, cmd, roles, qual, with_check from pg_policies where tablename = 'usuarios';
-- b) tabelas ainda sem RLS:
--    select tablename from pg_tables where schemaname='public' and rowsecurity=false order by 1;
