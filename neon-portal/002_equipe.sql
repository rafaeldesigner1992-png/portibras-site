-- Funções da EQUIPE (painel interno). Todas conferem eh_equipe(); cliente comum recebe "sem permissão".
-- Rodar depois de 001_schema.sql.

create or replace function public.equipe_listar_vinculos(p_status text default null)
returns table (id uuid, cnpj text, cliente_nome text, cliente_na_base boolean, status text, metodo text,
               email_login text, email_verificado boolean, email_informado text, telefone_informado text,
               email_confere boolean, criado_em timestamptz, decidido_em timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.eh_equipe() then raise exception 'sem permissão' using errcode = '42501'; end if;
  return query
  select v.id, v.cnpj, c.nome, (c.cnpj is not null), v.status, v.metodo,
         u.email::text, coalesce(u."emailVerified", false), v.email_informado, v.telefone_informado,
         exists (select 1 from public.contatos_cliente cc
                 where cc.cnpj = v.cnpj and cc.tipo = 'email' and cc.valor = lower(u.email::text)),
         v.criado_em, v.decidido_em
  from public.vinculos v
  join neon_auth."user" u on u.id = v.user_id
  left join public.clientes_portal c on c.cnpj = v.cnpj
  where p_status is null or v.status = p_status
  order by (v.status = 'pendente') desc, v.criado_em desc
  limit 500;
end $$;

create or replace function public.equipe_revogar_vinculo(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.eh_equipe() then raise exception 'sem permissão' using errcode = '42501'; end if;
  update public.vinculos set status = 'revogado', decidido_em = now(), decidido_por = auth.uid()
  where id = p_id and status = 'aprovado';
end $$;

create or replace function public.equipe_resumo()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if not public.eh_equipe() then raise exception 'sem permissão' using errcode = '42501'; end if;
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
  ) into r;
  return r;
end $$;

create or replace function public.equipe_clientes()
returns table (cnpj text, nome text, ativo boolean, usuarios int, ultimo_acesso timestamptz, acessos_30d bigint,
               servicos bigint, vistorias_aprovadas bigint, vistorias_total bigint, contatos bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.eh_equipe() then raise exception 'sem permissão' using errcode = '42501'; end if;
  return query
  select c.cnpj, c.nome, c.ativo,
    (select count(*)::int from public.vinculos v where v.cnpj = c.cnpj and v.status = 'aprovado'),
    (select max(l.criado_em) from public.log_acesso l where l.cnpj = c.cnpj),
    (select count(*) from public.log_acesso l where l.cnpj = c.cnpj and l.criado_em > now() - interval '30 days'),
    (select count(*) from public.servicos_portal s where s.cnpj = c.cnpj),
    (select count(*) from public.vistorias_portal s where s.cnpj = c.cnpj and s.aprovado),
    (select count(*) from public.vistorias_portal s where s.cnpj = c.cnpj),
    (select count(*) from public.contatos_cliente k where k.cnpj = c.cnpj)
  from public.clientes_portal c
  order by c.nome
  limit 1000;
end $$;

create or replace function public.equipe_atividade(p_limite int default 100)
returns table (criado_em timestamptz, email text, cnpj text, cliente_nome text, acao text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.eh_equipe() then raise exception 'sem permissão' using errcode = '42501'; end if;
  return query
  select l.criado_em, u.email::text, l.cnpj, c.nome, l.acao
  from public.log_acesso l
  left join neon_auth."user" u on u.id = l.user_id
  left join public.clientes_portal c on c.cnpj = l.cnpj
  order by l.criado_em desc
  limit least(greatest(p_limite, 1), 300);
end $$;

-- Cadastro manual de cliente + e-mails conhecidos (base para a aprovação automática) até a sincronização existir
create or replace function public.equipe_salvar_cliente(p_cnpj text, p_nome text, p_emails text[] default '{}')
returns void language plpgsql security definer set search_path = public as $$
declare v_cnpj text := public.so_digitos(p_cnpj); e text;
begin
  if not public.eh_equipe() then raise exception 'sem permissão' using errcode = '42501'; end if;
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

revoke all on function public.equipe_listar_vinculos(text), public.equipe_revogar_vinculo(uuid), public.equipe_resumo(),
  public.equipe_clientes(), public.equipe_atividade(int), public.equipe_salvar_cliente(text, text, text[]) from public, anonymous;
grant execute on function public.equipe_listar_vinculos(text), public.equipe_revogar_vinculo(uuid), public.equipe_resumo(),
  public.equipe_clientes(), public.equipe_atividade(int), public.equipe_salvar_cliente(text, text, text[]) to authenticated;
