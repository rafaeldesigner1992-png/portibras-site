-- Cliente pede alteração dos próprios dados (e-mail, telefone, síndico). Nada vai direto para o sistema interno:
-- o pedido fica "pendente" e a equipe aprova no painel; só então o painel grava na Base de Clientes.

create table if not exists public.solicitacoes_dados (
  id uuid primary key default gen_random_uuid(),
  cnpj text not null references public.clientes_portal(cnpj) on delete cascade,
  user_id uuid not null,
  tipo text not null check (tipo in ('email','telefone','sindico')),
  valor text not null,          -- e-mail, telefone (só dígitos) ou nome do síndico
  detalhe text,                 -- síndico: telefone/e-mail de contato (opcional)
  status text not null default 'pendente' check (status in ('pendente','aprovado','recusado')),
  criado_em timestamptz not null default now(),
  decidido_em timestamptz,
  decidido_por text
);
create index if not exists solicitacoes_dados_cnpj on public.solicitacoes_dados (cnpj, criado_em desc);
alter table public.solicitacoes_dados enable row level security;

drop policy if exists le_solicitacoes on public.solicitacoes_dados;
create policy le_solicitacoes on public.solicitacoes_dados for select to authenticated
  using (public.tem_acesso(cnpj) or public.eh_equipe());

-- ÚNICA porta do cliente: valida, limita abuso e grava como pendente.
create or replace function public.solicitar_alteracao(p_cnpj text, p_tipo text, p_valor text, p_detalhe text default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_valor text := btrim(coalesce(p_valor, ''));
  v_det text := nullif(btrim(coalesce(p_detalhe, '')), '');
begin
  if v_uid is null or not public.tem_acesso(p_cnpj) then raise exception 'sem acesso' using errcode = '42501'; end if;
  if p_tipo not in ('email','telefone','sindico') then return 'invalido'; end if;

  if (select count(*) from public.solicitacoes_dados where user_id = v_uid and criado_em > now() - interval '1 hour') >= 15 then
    raise exception 'muitas solicitacoes, aguarde 1 hora' using errcode = '54000';
  end if;
  if (select count(*) from public.solicitacoes_dados where cnpj = p_cnpj and status = 'pendente') >= 10 then
    return 'fila_cheia';
  end if;

  if p_tipo = 'email' then
    v_valor := lower(v_valor);
    if v_valor !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_valor) > 200 then return 'invalido'; end if;
  elsif p_tipo = 'telefone' then
    v_valor := public.so_digitos(v_valor);
    if length(v_valor) not between 10 and 13 then return 'invalido'; end if;
  else
    if length(v_valor) not between 3 and 120 then return 'invalido'; end if;
    if v_det is not null and length(v_det) > 120 then return 'invalido'; end if;
  end if;

  -- mesmo pedido já pendente: não duplica
  if exists (select 1 from public.solicitacoes_dados
             where cnpj = p_cnpj and tipo = p_tipo and valor = v_valor and status = 'pendente') then
    return 'ja_pendente';
  end if;

  insert into public.solicitacoes_dados (cnpj, user_id, tipo, valor, detalhe) values (p_cnpj, v_uid, p_tipo, v_valor, v_det);
  return 'ok';
end $$;

-- ── Ponte (painel interno), via papel painel_bridge ────────────────────────────
create or replace function public.ponte_listar_alteracoes()
returns table (id uuid, cnpj text, cliente_nome text, tipo text, valor text, detalhe text, status text,
               email_login text, criado_em timestamptz, decidido_em timestamptz)
language sql stable security definer set search_path = public as $$
  select s.id, s.cnpj, c.nome, s.tipo, s.valor, s.detalhe, s.status, u.email::text, s.criado_em, s.decidido_em
  from public.solicitacoes_dados s
  left join public.clientes_portal c on c.cnpj = s.cnpj
  left join neon_auth."user" u on u.id = s.user_id
  order by (s.status = 'pendente') desc, s.criado_em desc
  limit 300 $$;

-- Lê um pedido ainda pendente (a API grava na Base de Clientes e só depois marca como aprovado).
create or replace function public.ponte_obter_alteracao(p_id uuid)
returns table (id uuid, cnpj text, tipo text, valor text, detalhe text)
language sql stable security definer set search_path = public as $$
  select s.id, s.cnpj, s.tipo, s.valor, s.detalhe from public.solicitacoes_dados s
  where s.id = p_id and s.status = 'pendente' $$;

create or replace function public.ponte_decidir_alteracao(p_id uuid, p_aprovar boolean, p_por text)
returns boolean language plpgsql security definer set search_path = public as $$
declare r public.solicitacoes_dados;
begin
  update public.solicitacoes_dados
     set status = case when p_aprovar then 'aprovado' else 'recusado' end,
         decidido_em = now(), decidido_por = left(p_por, 200)
   where id = p_id and status = 'pendente' returning * into r;
  if r.id is null then return false; end if;
  -- contato aprovado passa a valer também para o auto-vínculo por e-mail daquele CNPJ
  if p_aprovar and r.tipo in ('email','telefone') then
    insert into public.contatos_cliente (cnpj, tipo, valor) values (r.cnpj, r.tipo, r.valor) on conflict do nothing;
  end if;
  return true;
end $$;

-- resumo ganha o contador de alterações pendentes
create or replace function public.ponte_resumo()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'clientes',            (select count(*) from public.clientes_portal),
    'vinculos_pendentes',  (select count(*) from public.vinculos where status = 'pendente'),
    'vinculos_aprovados',  (select count(*) from public.vinculos where status = 'aprovado'),
    'vinculos_recusados',  (select count(*) from public.vinculos where status in ('recusado','revogado')),
    'cnpjs_com_acesso',    (select count(distinct cnpj) from public.vinculos where status = 'aprovado'),
    'usuarios',            (select count(distinct user_id) from public.vinculos where status = 'aprovado'),
    'ativos_30d',          (select count(distinct cnpj) from public.log_acesso where cnpj is not null and criado_em > now() - interval '30 days'),
    'ativos_7d',           (select count(distinct cnpj) from public.log_acesso where cnpj is not null and criado_em > now() - interval '7 days'),
    'acessos_7d',          (select count(*) from public.log_acesso where criado_em > now() - interval '7 days'),
    'conversas_aguardando',(select count(*) from public.conversas where status = 'aguardando'),
    'conversas_abertas',   (select count(*) from public.conversas where status <> 'encerrada'),
    'alteracoes_pendentes',(select count(*) from public.solicitacoes_dados where status = 'pendente')
  ) $$;

-- permissões
revoke all on table public.solicitacoes_dados from public, anonymous, authenticated;
grant select on public.solicitacoes_dados to authenticated;
revoke all on function public.solicitar_alteracao(text, text, text, text) from public, anonymous, authenticated;
grant execute on function public.solicitar_alteracao(text, text, text, text) to authenticated;
revoke all on function public.ponte_listar_alteracoes(), public.ponte_obter_alteracao(uuid),
  public.ponte_decidir_alteracao(uuid, boolean, text), public.ponte_resumo() from public, anonymous, authenticated;
grant execute on function public.ponte_listar_alteracoes(), public.ponte_obter_alteracao(uuid),
  public.ponte_decidir_alteracao(uuid, boolean, text), public.ponte_resumo() to painel_bridge;
