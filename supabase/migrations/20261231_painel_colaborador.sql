-- Painel do colaborador: dados pessoais, faltas e alinhamento de expectativas.
-- Rode UMA vez no Supabase → SQL Editor (precisa da tabela cargos_acesso, do SQL 20261230_cargos.sql).

create or replace function public.fn_eh_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.usuarios u where u.id = auth.uid() and u.perfil = 'admin');
$$;
create or replace function public.fn_eh_gestao() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.usuarios u left join public.cargos_acesso c on c.id = u.cargo_acesso_id
                 where u.id = auth.uid() and (u.perfil = 'admin' or (c.ativo and c.visao = 'gerencia')));
$$;
revoke all on function public.fn_eh_admin() from public, anon;
revoke all on function public.fn_eh_gestao() from public, anon;
grant execute on function public.fn_eh_admin() to authenticated;
grant execute on function public.fn_eh_gestao() to authenticated;

-- 1) Dados pessoais (a própria pessoa edita; administração também)
create table if not exists public.colaborador_perfil (
  usuario_id uuid primary key references auth.users(id) on delete cascade,
  telefone text,
  data_nascimento date,
  contato_emergencia_nome text,
  contato_emergencia_tel text,
  sobre_mim text,
  atualizado_em timestamptz not null default now()
);
alter table public.colaborador_perfil enable row level security;
drop policy if exists colab_perfil_sel on public.colaborador_perfil;
create policy colab_perfil_sel on public.colaborador_perfil for select to authenticated using (usuario_id = auth.uid() or public.fn_eh_gestao());
drop policy if exists colab_perfil_ins on public.colaborador_perfil;
create policy colab_perfil_ins on public.colaborador_perfil for insert to authenticated with check (usuario_id = auth.uid() or public.fn_eh_admin());
drop policy if exists colab_perfil_upd on public.colaborador_perfil;
create policy colab_perfil_upd on public.colaborador_perfil for update to authenticated using (usuario_id = auth.uid() or public.fn_eh_admin()) with check (usuario_id = auth.uid() or public.fn_eh_admin());

-- 2) Faltas, atrasos e saídas antecipadas (registra a administração; a pessoa vê e justifica)
create table if not exists public.colaborador_faltas (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references auth.users(id) on delete cascade,
  data date not null,
  tipo text not null default 'falta' check (tipo in ('falta','atraso','saida_antecipada')),
  justificada boolean not null default false,
  motivo text,
  justificativa_colaborador text,
  justificativa_em timestamptz,
  registrado_por uuid references auth.users(id),
  criado_em timestamptz not null default now()
);
create index if not exists colaborador_faltas_usuario on public.colaborador_faltas (usuario_id, data desc);
alter table public.colaborador_faltas enable row level security;
drop policy if exists colab_faltas_sel on public.colaborador_faltas;
create policy colab_faltas_sel on public.colaborador_faltas for select to authenticated using (usuario_id = auth.uid() or public.fn_eh_gestao());
drop policy if exists colab_faltas_ins on public.colaborador_faltas;
create policy colab_faltas_ins on public.colaborador_faltas for insert to authenticated with check (public.fn_eh_admin());
drop policy if exists colab_faltas_upd on public.colaborador_faltas;
create policy colab_faltas_upd on public.colaborador_faltas for update to authenticated using (public.fn_eh_admin()) with check (public.fn_eh_admin());
drop policy if exists colab_faltas_del on public.colaborador_faltas;
create policy colab_faltas_del on public.colaborador_faltas for delete to authenticated using (public.fn_eh_admin());

-- A pessoa só consegue escrever a PRÓPRIA justificativa (e nada mais da falta)
create or replace function public.fn_justificar_falta(p_id uuid, p_texto text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'não autenticado'; end if;
  if p_texto is not null and length(p_texto) > 1500 then raise exception 'texto grande demais'; end if;
  update public.colaborador_faltas set justificativa_colaborador = p_texto, justificativa_em = now()
   where id = p_id and usuario_id = auth.uid();
end; $$;
revoke all on function public.fn_justificar_falta(uuid, text) from public, anon;
grant execute on function public.fn_justificar_falta(uuid, text) to authenticated;

-- 3) Alinhamento de expectativas (registra a administração; a pessoa dá o "ciente" e comenta)
create table if not exists public.alinhamentos_expectativa (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references auth.users(id) on delete cascade,
  data date not null default current_date,
  titulo text not null,
  expectativas text,
  combinados text,
  prazo date,
  status text not null default 'combinado' check (status in ('combinado','em_andamento','cumprido','nao_cumprido')),
  comentario_colaborador text,
  ciente_em timestamptz,
  criado_por uuid references auth.users(id),
  criado_em timestamptz not null default now()
);
create index if not exists alinhamentos_usuario on public.alinhamentos_expectativa (usuario_id, data desc);
alter table public.alinhamentos_expectativa enable row level security;
drop policy if exists alinh_sel on public.alinhamentos_expectativa;
create policy alinh_sel on public.alinhamentos_expectativa for select to authenticated using (usuario_id = auth.uid() or public.fn_eh_gestao());
drop policy if exists alinh_ins on public.alinhamentos_expectativa;
create policy alinh_ins on public.alinhamentos_expectativa for insert to authenticated with check (public.fn_eh_admin());
drop policy if exists alinh_upd on public.alinhamentos_expectativa;
create policy alinh_upd on public.alinhamentos_expectativa for update to authenticated using (public.fn_eh_admin()) with check (public.fn_eh_admin());
drop policy if exists alinh_del on public.alinhamentos_expectativa;
create policy alinh_del on public.alinhamentos_expectativa for delete to authenticated using (public.fn_eh_admin());

create or replace function public.fn_alinhamento_ciente(p_id uuid, p_comentario text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'não autenticado'; end if;
  if p_comentario is not null and length(p_comentario) > 1500 then raise exception 'texto grande demais'; end if;
  update public.alinhamentos_expectativa set ciente_em = coalesce(ciente_em, now()), comentario_colaborador = p_comentario
   where id = p_id and usuario_id = auth.uid();
end; $$;
revoke all on function public.fn_alinhamento_ciente(uuid, text) from public, anon;
grant execute on function public.fn_alinhamento_ciente(uuid, text) to authenticated;
