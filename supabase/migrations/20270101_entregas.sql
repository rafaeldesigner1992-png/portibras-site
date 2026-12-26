-- Sistema de entrega de materiais: agendamento, link público por token e registro (recebedor + fotos + data/hora).
-- Rode UMA vez no Supabase → SQL Editor.

-- Link de entrega: agrupa uma ou mais entregas. O token é a "chave" do link público.
create table if not exists public.entrega_lotes (
  id uuid primary key default gen_random_uuid(),
  token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  titulo text,
  criado_por uuid references auth.users(id),
  criado_em timestamptz not null default now()
);

create table if not exists public.entregas (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid references public.logistica_pedidos(id) on delete set null,
  lote_id uuid references public.entrega_lotes(id) on delete set null,
  cliente_nome text not null,
  endereco text not null,
  contato_nome text,
  contato_tel text,
  recomendacao text,                 -- ex.: "entregar na portaria"
  itens text,                        -- materiais a entregar (texto livre / lista)
  data_agendada date not null,
  hora_agendada time,
  status text not null default 'agendada' check (status in ('agendada','entregue','cancelada')),
  -- preenchido por quem entrega, pelo link
  recebido_por text,
  entregue_por text,
  observacao_entrega text,
  entregue_em timestamptz,           -- data e hora reais da entrega (hora do servidor)
  fotos text[] not null default '{}',
  criado_por uuid references auth.users(id),
  criado_em timestamptz not null default now()
);
create index if not exists entregas_status_data on public.entregas (status, data_agendada);
create index if not exists entregas_lote on public.entregas (lote_id);
create index if not exists entregas_pedido on public.entregas (pedido_id);

alter table public.entrega_lotes enable row level security;
alter table public.entregas enable row level security;
revoke all on public.entrega_lotes from anon;
revoke all on public.entregas from anon;

-- Equipe logada gerencia (o acesso por cargo é feito no menu/rotas do sistema)
drop policy if exists entrega_lotes_all on public.entrega_lotes;
create policy entrega_lotes_all on public.entrega_lotes for all to authenticated using (true) with check (true);
drop policy if exists entregas_all on public.entregas;
create policy entregas_all on public.entregas for all to authenticated using (true) with check (true);

-- ── Link público: só RPCs, nunca acesso direto às tabelas ─────────────────────
-- Mostra as entregas EM ABERTO do link. Sem nenhuma em aberto (ou token inválido) devolve null → link "fechado".
create or replace function public.fn_entrega_link(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_lote uuid; v_titulo text; v_lista jsonb;
begin
  if p_token is null or length(p_token) < 40 or length(p_token) > 100 then return null; end if;
  select id, titulo into v_lote, v_titulo from public.entrega_lotes where token = p_token;
  if v_lote is null then return null; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', e.id, 'cliente', e.cliente_nome, 'endereco', e.endereco,
      'contato_nome', e.contato_nome, 'contato_tel', e.contato_tel,
      'recomendacao', e.recomendacao, 'itens', e.itens,
      'data', e.data_agendada, 'hora', e.hora_agendada
    ) order by e.data_agendada, e.hora_agendada nulls last, e.criado_em), '[]'::jsonb)
    into v_lista
    from public.entregas e where e.lote_id = v_lote and e.status = 'agendada';
  if jsonb_array_length(v_lista) = 0 then return null; end if;
  return jsonb_build_object('titulo', v_titulo, 'entregas', v_lista);
end; $$;

-- Fecha uma entrega: exige quem recebeu e 1 ou 2 fotos. A data/hora é a do servidor.
create or replace function public.fn_entrega_confirmar(p_token text, p_entrega uuid, p_recebido_por text, p_entregue_por text, p_obs text, p_fotos text[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_lote uuid; v_id uuid; v_rest int; f text;
begin
  if p_token is null or length(p_token) < 40 or length(p_token) > 100 then raise exception 'link inválido'; end if;
  select id into v_lote from public.entrega_lotes where token = p_token;
  if v_lote is null then raise exception 'link inválido'; end if;
  if p_recebido_por is null or length(btrim(p_recebido_por)) < 2 or length(p_recebido_por) > 120 then raise exception 'informe quem recebeu'; end if;
  if p_entregue_por is not null and length(p_entregue_por) > 120 then raise exception 'nome muito longo'; end if;
  if p_obs is not null and length(p_obs) > 1000 then raise exception 'observação muito longa'; end if;
  if p_fotos is null or coalesce(array_length(p_fotos, 1), 0) < 1 or array_length(p_fotos, 1) > 2 then raise exception 'anexe 1 ou 2 fotos'; end if;
  foreach f in array p_fotos loop
    if f is null or f not like 'data:image/jpeg;base64,%' or length(f) > 1200000 then raise exception 'foto inválida'; end if;
  end loop;

  select id into v_id from public.entregas
   where id = p_entrega and lote_id = v_lote and status = 'agendada' for update;
  if v_id is null then raise exception 'esta entrega já foi concluída ou não pertence ao link'; end if;

  update public.entregas
     set status = 'entregue', entregue_em = now(), recebido_por = btrim(p_recebido_por),
         entregue_por = nullif(btrim(coalesce(p_entregue_por, '')), ''), observacao_entrega = nullif(btrim(coalesce(p_obs, '')), ''),
         fotos = p_fotos
   where id = v_id;

  select count(*) into v_rest from public.entregas where lote_id = v_lote and status = 'agendada';
  return jsonb_build_object('ok', true, 'restantes', v_rest);
end; $$;

revoke all on function public.fn_entrega_link(text) from public;
revoke all on function public.fn_entrega_confirmar(text, uuid, text, text, text, text[]) from public;
grant execute on function public.fn_entrega_link(text) to anon, authenticated;
grant execute on function public.fn_entrega_confirmar(text, uuid, text, text, text, text[]) to anon, authenticated;
