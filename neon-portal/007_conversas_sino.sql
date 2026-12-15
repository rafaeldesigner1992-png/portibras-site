-- Conversas como "sala de chat" + sino de avisos + evolução da conversa para chamado/solicitação (com protocolo).
-- Não lida = mensagem da equipe (inclui avisos do sistema) com id maior que conversas.cliente_leu_ate.

alter table public.conversas add column if not exists assunto text not null default 'Conversa com a equipe';
alter table public.conversas add column if not exists evolucao text check (evolucao in ('chamado','solicitacao'));
alter table public.conversas add column if not exists protocolo text;
alter table public.conversas add column if not exists evoluida_em timestamptz;
alter table public.conversas add column if not exists cliente_leu_ate bigint not null default 0;
create unique index if not exists conversas_protocolo_uq on public.conversas (protocolo) where protocolo is not null;
alter table public.mensagens add column if not exists sistema boolean not null default false;
create sequence if not exists public.protocolo_seq;

-- Cliente começa uma conversa (assunto vem de uma lista fixa)
create or replace function public.iniciar_conversa(p_cnpj text, p_assunto text, p_texto text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_txt text := btrim(coalesce(p_texto, ''));
        v_ass text := case when p_assunto in ('Conversa com a equipe','Pedido de visita','Problema em porta','Financeiro','Atualização de dados') then p_assunto else 'Conversa com a equipe' end;
begin
  if auth.uid() is null or not public.tem_acesso(p_cnpj) then raise exception 'sem acesso' using errcode = '42501'; end if;
  if length(v_txt) not between 1 and 4000 then raise exception 'mensagem invalida' using errcode = '22023'; end if;
  if (select count(*) from public.conversas where aberta_por = auth.uid() and criado_em > now() - interval '1 hour') >= 10 then
    raise exception 'limite de conversas por hora' using errcode = '54000';
  end if;
  insert into public.conversas (cnpj, aberta_por, assunto) values (p_cnpj, auth.uid(), v_ass) returning id into v_id;
  insert into public.mensagens (conversa_id, autor, user_id, texto) values (v_id, 'cliente', auth.uid(), v_txt);
  if public.fora_expediente() then
    insert into public.mensagens (conversa_id, autor, texto, automatica) values (v_id, 'bot', public.texto_bot(), true);
  end if;
  return v_id;
end $$;

-- Lista de conversas + contadores de não lidas (alimenta a lista e o sino)
create or replace function public.resumo_conversas(p_cnpj text)
returns table (id uuid, assunto text, status text, evolucao text, protocolo text, criado_em timestamptz, atualizado_em timestamptz,
               ultimo_texto text, ultimo_autor text, ultimo_em timestamptz, nao_lidas int, nao_lidas_sistema int)
language sql stable security definer set search_path = public as $$
  select c.id, c.assunto, c.status, c.evolucao, c.protocolo, c.criado_em, c.atualizado_em,
         l.texto, l.autor, l.criado_em,
         (select count(*)::int from public.mensagens m where m.conversa_id = c.id and m.autor = 'equipe' and m.id > c.cliente_leu_ate),
         (select count(*)::int from public.mensagens m where m.conversa_id = c.id and m.autor = 'equipe' and m.sistema and m.id > c.cliente_leu_ate)
  from public.conversas c
  left join lateral (select m.texto, m.autor, m.criado_em from public.mensagens m where m.conversa_id = c.id order by m.id desc limit 1) l on true
  where c.cnpj = p_cnpj and auth.uid() is not null and public.tem_acesso(p_cnpj)
  order by c.atualizado_em desc
  limit 100 $$;

create or replace function public.marcar_lida(p_conversa uuid)
returns void language sql security definer set search_path = public as $$
  update public.conversas c
     set cliente_leu_ate = coalesce((select max(m.id) from public.mensagens m where m.conversa_id = c.id), 0)
   where c.id = p_conversa and auth.uid() is not null and public.tem_acesso(c.cnpj) $$;

-- ── Ponte (painel) ────────────────────────────────────────────────────────────
create or replace function public.ponte_caixa(p_cnpj text default null)
returns table (id uuid, cnpj text, cliente_nome text, assunto text, status text, evolucao text, protocolo text, card_origem_id text,
               criado_em timestamptz, atualizado_em timestamptz, aberta_por_email text, ultima_msg text, ultimo_autor text, total bigint)
language sql stable security definer set search_path = public as $$
  select c.id, c.cnpj, cl.nome, c.assunto, c.status, c.evolucao, c.protocolo, c.card_origem_id, c.criado_em, c.atualizado_em, u.email::text,
    (select m.texto from public.mensagens m where m.conversa_id = c.id order by m.id desc limit 1),
    (select m.autor from public.mensagens m where m.conversa_id = c.id order by m.id desc limit 1),
    (select count(*) from public.mensagens m where m.conversa_id = c.id)
  from public.conversas c
  left join public.clientes_portal cl on cl.cnpj = c.cnpj
  left join neon_auth."user" u on u.id = c.aberta_por
  where p_cnpj is null or c.cnpj = p_cnpj
  order by (c.status = 'aguardando') desc, c.atualizado_em desc
  limit 200 $$;

create or replace function public.ponte_mensagens(p_conversa uuid)
returns table (id bigint, autor text, texto text, criado_em timestamptz, sistema boolean, automatica boolean)
language sql stable security definer set search_path = public as $$
  select m.id, m.autor, m.texto, m.criado_em, m.sistema, m.automatica from public.mensagens m where m.conversa_id = p_conversa order by m.id limit 500 $$;

-- Equipe evolui a conversa para chamado ou solicitação: gera protocolo e avisa o cliente na própria conversa.
create or replace function public.ponte_evoluir(p_conversa uuid, p_tipo text, p_por text)
returns text language plpgsql security definer set search_path = public as $$
declare v_prot text; v_atual text;
begin
  if p_tipo not in ('chamado','solicitacao') then return null; end if;
  select protocolo into v_atual from public.conversas where id = p_conversa;
  if not found then return null; end if;
  if v_atual is not null then return v_atual; end if;
  v_prot := case when p_tipo = 'chamado' then 'CH' else 'SL' end || '-' || to_char(now() at time zone 'America/Sao_Paulo', 'YYYY') || '-' || lpad(nextval('public.protocolo_seq')::text, 4, '0');
  update public.conversas set evolucao = p_tipo, protocolo = v_prot, evoluida_em = now(), status = 'em_atendimento', atualizado_em = now() where id = p_conversa;
  insert into public.mensagens (conversa_id, autor, texto, sistema)
  values (p_conversa, 'equipe', 'Sua conversa virou ' || case when p_tipo = 'chamado' then 'o chamado ' else 'a solicitação ' end || v_prot || '. Acompanhe o andamento por aqui e em Chamados. Avisaremos quando houver novidades.', true);
  return v_prot;
end $$;

create or replace function public.ponte_status_conversa(p_conversa uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
declare v_ant text; v_prot text; v_evo text;
begin
  if p_status not in ('aguardando','em_atendimento','encerrada') then return; end if;
  select status, protocolo, evolucao into v_ant, v_prot, v_evo from public.conversas where id = p_conversa;
  if v_ant is null then return; end if;
  update public.conversas set status = p_status, atualizado_em = now() where id = p_conversa;
  if p_status = 'encerrada' and v_ant <> 'encerrada' then
    insert into public.mensagens (conversa_id, autor, texto, sistema) values (p_conversa, 'equipe',
      case when v_prot is not null then 'O ' || case when v_evo = 'chamado' then 'chamado ' else 'pedido ' end || v_prot || ' foi concluído. Se precisar de algo mais, é só responder por aqui.'
           else 'Atendimento encerrado. Se precisar de algo mais, é só enviar uma mensagem.' end, true);
  end if;
end $$;

-- permissões
revoke all on function public.iniciar_conversa(text, text, text), public.resumo_conversas(text), public.marcar_lida(uuid) from public, anonymous, authenticated;
grant execute on function public.iniciar_conversa(text, text, text), public.resumo_conversas(text), public.marcar_lida(uuid) to authenticated;
revoke all on function public.ponte_caixa(text), public.ponte_mensagens(uuid), public.ponte_evoluir(uuid, text, text), public.ponte_status_conversa(uuid, text) from public, anonymous, authenticated;
grant execute on function public.ponte_caixa(text), public.ponte_mensagens(uuid), public.ponte_evoluir(uuid, text, text), public.ponte_status_conversa(uuid, text) to painel_bridge;
