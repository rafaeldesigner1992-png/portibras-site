-- PONTE painel interno -> portal. O painel NÃO fala com este banco direto: a API da Vercel (api/portal-admin.ts)
-- confere o login do painel (Supabase, perfil admin) e só então chama estas funções, usando o papel painel_bridge,
-- que não tem acesso a nenhuma tabela, apenas EXECUTE nas funções abaixo.

alter table public.vinculos add column if not exists decidido_por_painel text;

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
    'conversas_abertas',   (select count(*) from public.conversas where status <> 'encerrada')
  ) $$;

create or replace function public.ponte_listar_vinculos()
returns table (id uuid, cnpj text, cliente_nome text, cliente_na_base boolean, status text, metodo text,
               email_login text, email_verificado boolean, email_informado text, telefone_informado text,
               email_confere boolean, criado_em timestamptz, decidido_em timestamptz)
language sql stable security definer set search_path = public as $$
  select v.id, v.cnpj, c.nome, (c.cnpj is not null), v.status, v.metodo,
         u.email::text, coalesce(u."emailVerified", false), v.email_informado, v.telefone_informado,
         exists (select 1 from public.contatos_cliente cc
                 where cc.cnpj = v.cnpj and cc.tipo = 'email' and cc.valor = lower(u.email::text)),
         v.criado_em, v.decidido_em
  from public.vinculos v
  join neon_auth."user" u on u.id = v.user_id
  left join public.clientes_portal c on c.cnpj = v.cnpj
  order by (v.status = 'pendente') desc, v.criado_em desc
  limit 500 $$;

create or replace function public.ponte_decidir_vinculo(p_id uuid, p_aprovar boolean, p_por text)
returns void language sql security definer set search_path = public as $$
  update public.vinculos
     set status = case when p_aprovar then 'aprovado' else 'recusado' end,
         metodo = case when p_aprovar then 'manual' else metodo end,
         decidido_em = now(), decidido_por_painel = left(p_por, 200)
   where id = p_id and status = 'pendente' $$;

create or replace function public.ponte_revogar_vinculo(p_id uuid, p_por text)
returns void language sql security definer set search_path = public as $$
  update public.vinculos
     set status = 'revogado', decidido_em = now(), decidido_por_painel = left(p_por, 200)
   where id = p_id and status = 'aprovado' $$;

create or replace function public.ponte_clientes()
returns table (cnpj text, nome text, ativo boolean, usuarios int, ultimo_acesso timestamptz, acessos_30d bigint,
               servicos bigint, vistorias_aprovadas bigint, vistorias_total bigint, contatos bigint)
language sql stable security definer set search_path = public as $$
  select c.cnpj, c.nome, c.ativo,
    (select count(*)::int from public.vinculos v where v.cnpj = c.cnpj and v.status = 'aprovado'),
    (select max(l.criado_em) from public.log_acesso l where l.cnpj = c.cnpj),
    (select count(*) from public.log_acesso l where l.cnpj = c.cnpj and l.criado_em > now() - interval '30 days'),
    (select count(*) from public.servicos_portal s where s.cnpj = c.cnpj),
    (select count(*) from public.vistorias_portal s where s.cnpj = c.cnpj and s.aprovado),
    (select count(*) from public.vistorias_portal s where s.cnpj = c.cnpj),
    (select count(*) from public.contatos_cliente k where k.cnpj = c.cnpj)
  from public.clientes_portal c order by c.nome limit 1000 $$;

create or replace function public.ponte_atividade(p_limite int default 100)
returns table (criado_em timestamptz, email text, cnpj text, cliente_nome text, acao text)
language sql stable security definer set search_path = public as $$
  select l.criado_em, u.email::text, l.cnpj, c.nome, l.acao
  from public.log_acesso l
  left join neon_auth."user" u on u.id = l.user_id
  left join public.clientes_portal c on c.cnpj = l.cnpj
  order by l.criado_em desc
  limit least(greatest(p_limite, 1), 300) $$;

create or replace function public.ponte_conversas(p_limite int default 100)
returns table (id uuid, cnpj text, cliente_nome text, status text, card_origem_id text, criado_em timestamptz, atualizado_em timestamptz)
language sql stable security definer set search_path = public as $$
  select v.id, v.cnpj, c.nome, v.status, v.card_origem_id, v.criado_em, v.atualizado_em
  from public.conversas v left join public.clientes_portal c on c.cnpj = v.cnpj
  order by v.atualizado_em desc limit least(greatest(p_limite, 1), 300) $$;

create or replace function public.ponte_salvar_cliente(p_cnpj text, p_nome text, p_emails text[] default '{}')
returns void language plpgsql security definer set search_path = public as $$
declare v_cnpj text := public.so_digitos(p_cnpj); e text;
begin
  if not public.cnpj_valido(v_cnpj) then raise exception 'CNPJ inválido'; end if;
  if coalesce(trim(p_nome), '') = '' then raise exception 'Nome obrigatório'; end if;
  insert into public.clientes_portal (cnpj, nome) values (v_cnpj, left(trim(p_nome), 200))
  on conflict (cnpj) do update set nome = excluded.nome, atualizado_em = now();
  foreach e in array coalesce(p_emails, '{}') loop
    e := lower(trim(e));
    if e ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
      insert into public.contatos_cliente (cnpj, tipo, valor) values (v_cnpj, 'email', e) on conflict do nothing;
    end if;
  end loop;
end $$;
