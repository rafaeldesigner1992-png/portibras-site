-- ═══════════════════════════════════════════════════════════════════════
-- PORTAL DO CLIENTE PORTIBRAS — banco SEPARADO do sistema interno
-- Rode inteiro no SQL Editor do projeto NOVO ("portibras-portal").
-- Nunca rode neste arquivo no projeto interno.
-- Princípio: o cliente NUNCA escreve direto nas tabelas, e só lê linhas
-- dos CNPJs com vínculo APROVADO. Tudo com RLS ligado e negado por padrão.
-- ═══════════════════════════════════════════════════════════════════════

create extension if not exists pgcrypto;

-- ── Utilidades ─────────────────────────────────────────────────────────
create or replace function public.so_digitos(t text) returns text
language sql immutable as $$ select regexp_replace(coalesce(t,''), '\D', '', 'g') $$;

create or replace function public.cnpj_valido(p text) returns boolean
language plpgsql immutable as $$
declare c text := public.so_digitos(p); s int; d1 int; d2 int; i int;
  pesos1 int[] := array[5,4,3,2,9,8,7,6,5,4,3,2];
  pesos2 int[] := array[6,5,4,3,2,9,8,7,6,5,4,3,2];
begin
  if length(c) <> 14 or c ~ '^(\d)\1{13}$' then return false; end if;
  s := 0; for i in 1..12 loop s := s + substr(c,i,1)::int * pesos1[i]; end loop;
  d1 := case when s % 11 < 2 then 0 else 11 - s % 11 end;
  s := 0; for i in 1..13 loop s := s + substr(c,i,1)::int * pesos2[i]; end loop;
  d2 := case when s % 11 < 2 then 0 else 11 - s % 11 end;
  return d1 = substr(c,13,1)::int and d2 = substr(c,14,1)::int;
end $$;

-- ── Tabelas ────────────────────────────────────────────────────────────
-- Equipe Portibras com poder de aprovar vínculos e responder chat
create table public.equipe_portal (
  user_id uuid primary key references auth.users(id) on delete cascade,
  nome text, criado_em timestamptz not null default now()
);

-- Clientes (copiados do sistema interno por rotina nossa; cliente não lê esta tabela)
create table public.clientes_portal (
  cnpj text primary key check (cnpj ~ '^\d{14}$'),
  nome text not null,
  ativo boolean not null default true,
  atualizado_em timestamptz not null default now()
);

-- Contatos JÁ conhecidos de cada CNPJ (base de validação automática)
create table public.contatos_cliente (
  id uuid primary key default gen_random_uuid(),
  cnpj text not null references public.clientes_portal(cnpj) on delete cascade,
  tipo text not null check (tipo in ('email','telefone')),
  valor text not null,   -- email em minúsculas ou telefone só dígitos
  unique (cnpj, tipo, valor)
);

-- Vínculos usuário ↔ CNPJ
create table public.vinculos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  cnpj text not null check (cnpj ~ '^\d{14}$'),
  status text not null default 'pendente' check (status in ('pendente','aprovado','recusado','revogado')),
  metodo text check (metodo in ('automatico_email','manual')),
  email_informado text,
  telefone_informado text,
  criado_em timestamptz not null default now(),
  decidido_em timestamptz,
  decidido_por uuid references auth.users(id),
  unique (user_id, cnpj)
);
create index on public.vinculos (cnpj, status);

-- Tentativas (limite de força bruta/enumeração de CNPJ)
create table public.tentativas_vinculo (
  id bigserial primary key,
  user_id uuid not null,
  criado_em timestamptz not null default now()
);
create index on public.tentativas_vinculo (user_id, criado_em);

-- Dados mostrados ao cliente (copiados do interno só quando liberados)
create table public.servicos_portal (
  id uuid primary key default gen_random_uuid(),
  cnpj text not null references public.clientes_portal(cnpj) on delete cascade,
  origem_id text not null, data_servico date not null, descricao text,
  tecnico text, portas int not null default 0, condenacoes int not null default 0,
  garantia_ate date, video_ate date, detalhe jsonb not null default '[]',
  pdf_path text, unique (cnpj, origem_id)
);
create table public.vistorias_portal (
  id uuid primary key default gen_random_uuid(),
  cnpj text not null references public.clientes_portal(cnpj) on delete cascade,
  origem_id text not null, data_vistoria date not null, laudo text,
  conformes int not null default 0, nao_conformes int not null default 0,
  aprovado boolean not null default false,      -- só aparece ao cliente se true
  pdf_path text, unique (cnpj, origem_id)
);
create table public.documentos_portal (
  id uuid primary key default gen_random_uuid(),
  cnpj text not null references public.clientes_portal(cnpj) on delete cascade,
  nome text not null, categoria text not null check (categoria in ('Garantia','Contrato','Certificado','Laudo')),
  data_doc date, arquivo_path text
);
create table public.cobrancas_portal (
  id uuid primary key default gen_random_uuid(),
  cnpj text not null references public.clientes_portal(cnpj) on delete cascade,
  tipo text not null check (tipo in ('Boleto','Nota fiscal')), ref text, valor numeric(12,2),
  vencimento date, status text not null check (status in ('Pago','Em aberto','Vencido')), arquivo_path text
);

-- Chamados e chat
create table public.conversas (
  id uuid primary key default gen_random_uuid(),
  cnpj text not null references public.clientes_portal(cnpj) on delete cascade,
  aberta_por uuid not null references auth.users(id),
  status text not null default 'aguardando' check (status in ('aguardando','em_atendimento','encerrada')),
  card_origem_id text,                -- id do card da logística, quando existir
  assumida_por uuid references auth.users(id),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index on public.conversas (cnpj, status);
create table public.mensagens (
  id bigserial primary key,
  conversa_id uuid not null references public.conversas(id) on delete cascade,
  autor text not null check (autor in ('cliente','equipe','bot')),
  user_id uuid references auth.users(id),
  texto text not null check (char_length(texto) between 1 and 4000),
  anexo_path text,
  criado_em timestamptz not null default now()
);
create index on public.mensagens (conversa_id, criado_em);

-- Registro de acesso (auditoria + métrica de clientes ativos)
create table public.log_acesso (
  id bigserial primary key,
  user_id uuid not null, cnpj text, acao text not null,
  criado_em timestamptz not null default now()
);
create index on public.log_acesso (cnpj, criado_em);

-- ── Funções de segurança ───────────────────────────────────────────────
create or replace function public.eh_equipe() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.equipe_portal where user_id = auth.uid()) $$;

create or replace function public.tem_acesso(p_cnpj text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.vinculos
                 where user_id = auth.uid() and cnpj = p_cnpj and status = 'aprovado') $$;

-- Pedido de vínculo: ÚNICA porta de entrada do cliente para criar vínculo
create or replace function public.solicitar_vinculo(p_cnpj text, p_telefone text default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_cnpj text := public.so_digitos(p_cnpj);
  v_email text := lower(coalesce(auth.jwt() ->> 'email',''));
  v_tel text := nullif(public.so_digitos(p_telefone),'');
  v_status text := 'pendente'; v_metodo text := 'manual';
  v_confirmado boolean;
begin
  if v_uid is null then raise exception 'não autenticado' using errcode = '28000'; end if;

  -- limite: 5 tentativas por hora
  if (select count(*) from public.tentativas_vinculo
      where user_id = v_uid and criado_em > now() - interval '1 hour') >= 5 then
    raise exception 'muitas tentativas, aguarde 1 hora' using errcode = '54000';
  end if;
  insert into public.tentativas_vinculo (user_id) values (v_uid);

  -- devolve texto (não levanta erro) para a tentativa inválida ficar registrada no limite
  if not public.cnpj_valido(v_cnpj) then return 'invalido'; end if;

  -- E-mail só vale se estiver CONFIRMADO (Google ou link por e-mail)
  select (email_confirmed_at is not null) into v_confirmado from auth.users where id = v_uid;

  -- Libera sozinho SOMENTE se o e-mail verificado do login já é contato desse CNPJ
  if coalesce(v_confirmado,false) and v_email <> '' and exists (
       select 1 from public.contatos_cliente
       where cnpj = v_cnpj and tipo = 'email' and valor = v_email) then
    v_status := 'aprovado'; v_metodo := 'automatico_email';
  end if;

  insert into public.vinculos (user_id, cnpj, status, metodo, email_informado, telefone_informado, decidido_em)
  values (v_uid, v_cnpj, v_status, case when v_status='aprovado' then v_metodo end,
          v_email, v_tel, case when v_status='aprovado' then now() end)
  on conflict (user_id, cnpj) do update
    set telefone_informado = coalesce(excluded.telefone_informado, public.vinculos.telefone_informado)
  where public.vinculos.status = 'pendente';

  insert into public.log_acesso (user_id, cnpj, acao) values (v_uid, v_cnpj, 'solicitou_vinculo:'||v_status);
  -- resposta idêntica exista ou não o CNPJ (não revela quais CNPJs são clientes)
  return (select status from public.vinculos where user_id = v_uid and cnpj = v_cnpj);
end $$;

create or replace function public.decidir_vinculo(p_id uuid, p_aprovar boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.eh_equipe() then raise exception 'sem permissão' using errcode = '42501'; end if;
  update public.vinculos set status = case when p_aprovar then 'aprovado' else 'recusado' end,
         metodo = case when p_aprovar then 'manual' end, decidido_em = now(), decidido_por = auth.uid()
  where id = p_id and status = 'pendente';
end $$;

create or replace function public.registrar_acesso(p_cnpj text, p_acao text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return; end if;
  if p_cnpj is not null and not public.tem_acesso(p_cnpj) then return; end if;
  insert into public.log_acesso (user_id, cnpj, acao) values (auth.uid(), p_cnpj, left(p_acao,80));
end $$;

-- Abre conversa e primeira mensagem de uma vez (sem insert direto do cliente)
create or replace function public.abrir_conversa(p_cnpj text, p_texto text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.tem_acesso(p_cnpj) then raise exception 'sem acesso' using errcode = '42501'; end if;
  if (select count(*) from public.conversas where aberta_por = auth.uid() and criado_em > now() - interval '1 hour') >= 10 then
    raise exception 'limite de conversas por hora' using errcode = '54000';
  end if;
  insert into public.conversas (cnpj, aberta_por) values (p_cnpj, auth.uid()) returning id into v_id;
  insert into public.mensagens (conversa_id, autor, user_id, texto) values (v_id, 'cliente', auth.uid(), p_texto);
  return v_id;
end $$;

create or replace function public.enviar_mensagem(p_conversa uuid, p_texto text)
returns void language plpgsql security definer set search_path = public as $$
declare v_cnpj text; v_equipe boolean := public.eh_equipe();
begin
  select cnpj into v_cnpj from public.conversas where id = p_conversa;
  if v_cnpj is null then raise exception 'conversa inexistente' using errcode = 'P0002'; end if;
  if not v_equipe and not public.tem_acesso(v_cnpj) then raise exception 'sem acesso' using errcode = '42501'; end if;
  insert into public.mensagens (conversa_id, autor, user_id, texto)
  values (p_conversa, case when v_equipe then 'equipe' else 'cliente' end, auth.uid(), p_texto);
  update public.conversas set atualizado_em = now() where id = p_conversa;
end $$;

-- ── RLS: tudo ligado, nada liberado por padrão ─────────────────────────
alter table public.equipe_portal       enable row level security;
alter table public.clientes_portal     enable row level security;
alter table public.contatos_cliente    enable row level security;
alter table public.vinculos            enable row level security;
alter table public.tentativas_vinculo  enable row level security;
alter table public.servicos_portal     enable row level security;
alter table public.vistorias_portal    enable row level security;
alter table public.documentos_portal   enable row level security;
alter table public.cobrancas_portal    enable row level security;
alter table public.conversas           enable row level security;
alter table public.mensagens           enable row level security;
alter table public.log_acesso          enable row level security;

-- equipe_portal, contatos_cliente, tentativas_vinculo, log_acesso: sem policy
-- para clientes = ninguém lê/escreve pela API (só service_role e funções acima).
create policy equipe_le_log      on public.log_acesso     for select to authenticated using (public.eh_equipe());
create policy equipe_le_contatos on public.contatos_cliente for select to authenticated using (public.eh_equipe());

-- Cliente lê só o próprio nome de cada CNPJ aprovado; equipe lê tudo
create policy le_cliente on public.clientes_portal for select to authenticated
  using (public.tem_acesso(cnpj) or public.eh_equipe());

-- Vínculos: cliente vê os próprios; equipe vê todos. Escrita só pelas funções.
create policy le_vinculos on public.vinculos for select to authenticated
  using (user_id = auth.uid() or public.eh_equipe());

create policy le_servicos on public.servicos_portal for select to authenticated
  using (public.tem_acesso(cnpj) or public.eh_equipe());

create policy le_vistorias on public.vistorias_portal for select to authenticated
  using ((public.tem_acesso(cnpj) and aprovado) or public.eh_equipe());   -- DTS só após aprovação
create policy le_documentos on public.documentos_portal for select to authenticated
  using (public.tem_acesso(cnpj) or public.eh_equipe());
create policy le_cobrancas on public.cobrancas_portal for select to authenticated
  using (public.tem_acesso(cnpj) or public.eh_equipe());

create policy le_conversas on public.conversas for select to authenticated
  using (public.tem_acesso(cnpj) or public.eh_equipe());
create policy le_mensagens on public.mensagens for select to authenticated
  using (exists (select 1 from public.conversas c
                 where c.id = conversa_id and (public.tem_acesso(c.cnpj) or public.eh_equipe())));
-- (sem policy de insert/update/delete: tudo escrito só pelas funções acima)

-- ── Permissões: anônimo não toca em nada; usuário logado só executa o necessário
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

grant select on public.clientes_portal, public.vinculos, public.servicos_portal,
  public.vistorias_portal, public.documentos_portal, public.cobrancas_portal,
  public.conversas, public.mensagens, public.log_acesso, public.contatos_cliente
  to authenticated;

grant execute on function public.solicitar_vinculo(text, text),
  public.decidir_vinculo(uuid, boolean), public.registrar_acesso(text, text),
  public.abrir_conversa(text, text), public.enviar_mensagem(uuid, text)
  to authenticated;
grant execute on function public.eh_equipe(), public.tem_acesso(text) to authenticated;  -- usadas pelas policies; só revelam o próprio estado

-- Realtime do chat (mensagens novas aparecem sem recarregar)
alter publication supabase_realtime add table public.mensagens;
alter publication supabase_realtime add table public.conversas;
