-- CHAT interno cliente <-> equipe. Cliente escreve pelo portal (funções abaixo); a equipe responde pelo painel (ponte_*).
-- "aguardando" = cliente falou e a equipe ainda não respondeu; "em_atendimento" = equipe respondeu; "encerrada".
-- Fora do expediente (seg-sex 9h-17h, horário de Brasília) um bot fixo (sem IA) avisa e oferece atalhos.

alter table public.mensagens add column if not exists automatica boolean not null default false;

create or replace function public.fora_expediente() returns boolean language sql stable as $$
  select not (extract(isodow from (now() at time zone 'America/Sao_Paulo')) between 1 and 5
    and (now() at time zone 'America/Sao_Paulo')::time >= time '09:00'
    and (now() at time zone 'America/Sao_Paulo')::time <  time '17:00') $$;

create or replace function public.texto_bot() returns text language sql immutable as $$
  select 'Recebemos sua mensagem. Nossa equipe atende de segunda a sexta, das 9h às 17h, e responde assim que o expediente começar. Enquanto isso, escolha uma opção abaixo ou continue escrevendo.'::text $$;

-- Alertas para a equipe (e-mail enviado por /api/portal-alerta)
create table if not exists public.alertas_equipe (
  id bigserial primary key,
  tipo text not null check (tipo in ('mensagem','vinculo','alteracao')),
  conversa_id uuid references public.conversas(id) on delete cascade,
  cnpj text,
  resumo text,
  criado_em timestamptz not null default now(),
  enviado_em timestamptz
);
create index if not exists alertas_equipe_pend on public.alertas_equipe (criado_em) where enviado_em is null;
alter table public.alertas_equipe enable row level security;

create or replace function public.t_alerta_mensagem() returns trigger language plpgsql security definer set search_path = public as $$
declare v_cnpj text;
begin
  if new.autor <> 'cliente' or new.automatica then return new; end if;
  select cnpj into v_cnpj from public.conversas where id = new.conversa_id;
  if not exists (select 1 from public.alertas_equipe where tipo = 'mensagem' and conversa_id = new.conversa_id
                 and criado_em > now() - interval '10 minutes') then
    insert into public.alertas_equipe (tipo, conversa_id, cnpj, resumo) values ('mensagem', new.conversa_id, v_cnpj, left(new.texto, 300));
  end if;
  return new;
end $$;
drop trigger if exists alerta_mensagem on public.mensagens;
create trigger alerta_mensagem after insert on public.mensagens for each row execute function public.t_alerta_mensagem();

create or replace function public.t_alerta_vinculo() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.alertas_equipe (tipo, cnpj, resumo)
  values ('vinculo', new.cnpj, 'Pedido de acesso de ' || coalesce((select email::text from neon_auth."user" where id = new.user_id), 'usuário'));
  return new;
end $$;
drop trigger if exists alerta_vinculo on public.vinculos;
create trigger alerta_vinculo after insert on public.vinculos for each row when (new.status = 'pendente') execute function public.t_alerta_vinculo();

create or replace function public.t_alerta_alteracao() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.alertas_equipe (tipo, cnpj, resumo) values ('alteracao', new.cnpj, 'Alteração de dados: ' || new.tipo || ' — ' || left(new.valor, 120));
  return new;
end $$;
drop trigger if exists alerta_alteracao on public.solicitacoes_dados;
create trigger alerta_alteracao after insert on public.solicitacoes_dados for each row execute function public.t_alerta_alteracao();

-- Abrir conversa (primeira mensagem)
create or replace function public.abrir_conversa(p_cnpj text, p_texto text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_txt text := btrim(coalesce(p_texto, ''));
begin
  if auth.uid() is null or not public.tem_acesso(p_cnpj) then raise exception 'sem acesso' using errcode = '42501'; end if;
  if length(v_txt) not between 1 and 4000 then raise exception 'mensagem invalida' using errcode = '22023'; end if;
  if (select count(*) from public.conversas where aberta_por = auth.uid() and criado_em > now() - interval '1 hour') >= 10 then
    raise exception 'limite de conversas por hora' using errcode = '54000';
  end if;
  insert into public.conversas (cnpj, aberta_por) values (p_cnpj, auth.uid()) returning id into v_id;
  insert into public.mensagens (conversa_id, autor, user_id, texto) values (v_id, 'cliente', auth.uid(), v_txt);
  if public.fora_expediente() then
    insert into public.mensagens (conversa_id, autor, texto, automatica) values (v_id, 'bot', public.texto_bot(), true);
  end if;
  return v_id;
end $$;

-- Cliente envia mensagem numa conversa dele
create or replace function public.enviar_mensagem(p_conversa uuid, p_texto text)
returns void language plpgsql security definer set search_path = public as $$
declare v_cnpj text; v_txt text := btrim(coalesce(p_texto, ''));
begin
  if auth.uid() is null then raise exception 'sem acesso' using errcode = '42501'; end if;
  select cnpj into v_cnpj from public.conversas where id = p_conversa;
  if v_cnpj is null or not public.tem_acesso(v_cnpj) then raise exception 'sem acesso' using errcode = '42501'; end if;
  if length(v_txt) not between 1 and 4000 then raise exception 'mensagem invalida' using errcode = '22023'; end if;
  if (select count(*) from public.mensagens where user_id = auth.uid() and autor = 'cliente' and criado_em > now() - interval '1 hour') >= 40 then
    raise exception 'muitas mensagens' using errcode = '54000';
  end if;
  insert into public.mensagens (conversa_id, autor, user_id, texto) values (p_conversa, 'cliente', auth.uid(), v_txt);
  update public.conversas set status = 'aguardando', atualizado_em = now() where id = p_conversa;
  if public.fora_expediente() and not exists (select 1 from public.mensagens where conversa_id = p_conversa and autor = 'bot' and criado_em > now() - interval '6 hours') then
    insert into public.mensagens (conversa_id, autor, texto, automatica) values (p_conversa, 'bot', public.texto_bot(), true);
  end if;
end $$;

-- Atalhos do bot (respostas fixas; nada digitado pelo cliente entra aqui)
create or replace function public.bot_opcao(p_conversa uuid, p_opcao text)
returns void language plpgsql security definer set search_path = public as $$
declare v_cnpj text; v_rot text; v_resp text;
begin
  select cnpj into v_cnpj from public.conversas where id = p_conversa;
  if auth.uid() is null or v_cnpj is null or not public.tem_acesso(v_cnpj) then raise exception 'sem acesso' using errcode = '42501'; end if;
  select r, t into v_rot, v_resp from (values
    ('documentos', 'Onde encontro meus documentos?', 'Garantias, contratos, certificados e laudos ficam no menu Documentos. Notas fiscais e boletos ficam em Financeiro.'),
    ('visita',     'Quero pedir uma visita',          'Para pedir uma visita, abra o menu Agenda e escolha a data desejada. Nossa equipe confirma no próximo expediente.'),
    ('problema',   'Uma porta está com problema',     'Descreva aqui, em uma mensagem, o que está acontecendo e em qual andar ou bloco fica a porta. Se puder, informe um telefone para contato. A equipe vê assim que o expediente começar.'),
    ('dados',      'Quero atualizar meus dados',      'Para trocar e-mail, telefone ou síndico, use o menu Meus dados. A equipe confere e atualiza o cadastro.'),
    ('humano',     'Quero falar com a equipe',        'Anotado! Uma pessoa da equipe responde por aqui no próximo expediente (segunda a sexta, das 9h às 17h).')
  ) o(k, r, t) where k = p_opcao;
  if v_rot is null then raise exception 'opcao invalida' using errcode = '22023'; end if;
  if (select count(*) from public.mensagens where user_id = auth.uid() and automatica and criado_em > now() - interval '1 hour') >= 20 then
    raise exception 'muitas mensagens' using errcode = '54000';
  end if;
  insert into public.mensagens (conversa_id, autor, user_id, texto, automatica) values (p_conversa, 'cliente', auth.uid(), v_rot, true);
  insert into public.mensagens (conversa_id, autor, texto, automatica) values (p_conversa, 'bot', v_resp, true);
  if p_opcao = 'humano' then
    update public.conversas set status = 'aguardando', atualizado_em = now() where id = p_conversa;
    if not exists (select 1 from public.alertas_equipe where tipo = 'mensagem' and conversa_id = p_conversa and criado_em > now() - interval '10 minutes') then
      insert into public.alertas_equipe (tipo, conversa_id, cnpj, resumo) values ('mensagem', p_conversa, v_cnpj, 'Cliente pediu para falar com a equipe');
    end if;
  end if;
end $$;

-- ── Ponte (painel interno) ────────────────────────────────────────────────────
create or replace function public.ponte_inbox(p_cnpj text default null)
returns table (id uuid, cnpj text, cliente_nome text, status text, card_origem_id text, criado_em timestamptz, atualizado_em timestamptz,
               aberta_por_email text, ultima_msg text, ultimo_autor text, total bigint)
language sql stable security definer set search_path = public as $$
  select c.id, c.cnpj, cl.nome, c.status, c.card_origem_id, c.criado_em, c.atualizado_em, u.email::text,
    (select m.texto from public.mensagens m where m.conversa_id = c.id order by m.id desc limit 1),
    (select m.autor from public.mensagens m where m.conversa_id = c.id order by m.id desc limit 1),
    (select count(*) from public.mensagens m where m.conversa_id = c.id)
  from public.conversas c
  left join public.clientes_portal cl on cl.cnpj = c.cnpj
  left join neon_auth."user" u on u.id = c.aberta_por
  where p_cnpj is null or c.cnpj = p_cnpj
  order by (c.status = 'aguardando') desc, c.atualizado_em desc
  limit 200 $$;

create or replace function public.ponte_thread(p_conversa uuid)
returns table (id bigint, autor text, texto text, criado_em timestamptz)
language sql stable security definer set search_path = public as $$
  select m.id, m.autor, m.texto, m.criado_em from public.mensagens m where m.conversa_id = p_conversa order by m.id limit 500 $$;

create or replace function public.ponte_responder(p_conversa uuid, p_texto text, p_por text)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_txt text := btrim(coalesce(p_texto, ''));
begin
  if length(v_txt) not between 1 and 4000 or not exists (select 1 from public.conversas where id = p_conversa) then return false; end if;
  insert into public.mensagens (conversa_id, autor, texto) values (p_conversa, 'equipe', v_txt);
  update public.conversas set status = 'em_atendimento', atualizado_em = now() where id = p_conversa;
  return true;
end $$;

create or replace function public.ponte_status_conversa(p_conversa uuid, p_status text)
returns void language sql security definer set search_path = public as $$
  update public.conversas set status = p_status, atualizado_em = now()
   where id = p_conversa and p_status in ('aguardando','em_atendimento','encerrada') $$;

create or replace function public.ponte_vincular_card(p_conversa uuid, p_card text)
returns void language sql security definer set search_path = public as $$
  update public.conversas set card_origem_id = nullif(left(btrim(p_card), 80), '') where id = p_conversa $$;

-- Alertas: reserva atômica (evita e-mail duplicado se duas chamadas chegarem juntas); devolve se o envio falhar.
create or replace function public.ponte_alertas_reservar()
returns table (id bigint, tipo text, cnpj text, cliente_nome text, resumo text, criado_em timestamptz)
language sql security definer set search_path = public as $$
  with r as (
    update public.alertas_equipe a set enviado_em = now()
     where a.enviado_em is null and a.criado_em > now() - interval '3 days'
    returning a.id, a.tipo, a.cnpj, a.resumo, a.criado_em)
  select r.id, r.tipo, r.cnpj, c.nome, r.resumo, r.criado_em from r left join public.clientes_portal c on c.cnpj = r.cnpj order by r.criado_em $$;

create or replace function public.ponte_alertas_liberar(p_ids bigint[])
returns void language sql security definer set search_path = public as $$
  update public.alertas_equipe set enviado_em = null where id = any(p_ids) $$;

-- permissões
revoke all on table public.alertas_equipe from public, anonymous, authenticated;
revoke all on function public.fora_expediente(), public.texto_bot() from public, anonymous, authenticated;
revoke all on function public.bot_opcao(uuid, text), public.abrir_conversa(text, text), public.enviar_mensagem(uuid, text) from public, anonymous, authenticated;
grant execute on function public.bot_opcao(uuid, text), public.abrir_conversa(text, text), public.enviar_mensagem(uuid, text) to authenticated;
revoke all on function public.ponte_inbox(text), public.ponte_thread(uuid), public.ponte_responder(uuid, text, text),
  public.ponte_status_conversa(uuid, text), public.ponte_vincular_card(uuid, text),
  public.ponte_alertas_reservar(), public.ponte_alertas_liberar(bigint[]) from public, anonymous, authenticated;
grant execute on function public.ponte_inbox(text), public.ponte_thread(uuid), public.ponte_responder(uuid, text, text),
  public.ponte_status_conversa(uuid, text), public.ponte_vincular_card(uuid, text),
  public.ponte_alertas_reservar(), public.ponte_alertas_liberar(bigint[]) to painel_bridge;
