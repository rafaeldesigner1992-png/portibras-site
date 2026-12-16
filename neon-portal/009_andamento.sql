-- Andamento dos serviços em aberto (espelho do kanban da Logística) para mostrar o percentual ao cliente.
create table if not exists public.andamento_portal (
  cnpj text not null references public.clientes_portal(cnpj) on delete cascade,
  pedido_id text not null,
  titulo text not null,
  etapa text not null,
  percentual int not null check (percentual between 0 and 100),
  ativo boolean not null default true,
  atualizado_em timestamptz not null default now(),
  primary key (cnpj, pedido_id)
);
alter table public.andamento_portal enable row level security;
drop policy if exists le_andamento on public.andamento_portal;
create policy le_andamento on public.andamento_portal for select to authenticated
  using (public.tem_acesso(cnpj) or public.eh_equipe());
grant select on public.andamento_portal to authenticated;

-- Substitui o espelho inteiro (só a ponte chama). Serviço que saiu do kanban (concluído/cancelado) fica inativo e some da tela do cliente.
create or replace function public.ponte_atualizar_andamento(p_itens jsonb)
returns int language plpgsql security definer set search_path = public as $$
declare it jsonb; n int := 0; v_cnpj text; v_pct int; v_keys text[] := '{}';
begin
  if jsonb_typeof(p_itens) <> 'array' then raise exception 'formato inválido'; end if;
  for it in select * from jsonb_array_elements(p_itens) loop
    v_cnpj := public.so_digitos(it->>'cnpj');
    v_pct := greatest(0, least(100, coalesce((it->>'percentual')::int, 0)));
    insert into public.andamento_portal (cnpj, pedido_id, titulo, etapa, percentual)
      select v_cnpj, left(it->>'pedido_id', 60), left(coalesce(nullif(btrim(it->>'titulo'), ''), 'Serviço'), 120), left(coalesce(it->>'etapa', ''), 60), v_pct
      where exists (select 1 from public.clientes_portal where cnpj = v_cnpj)
      on conflict (cnpj, pedido_id) do update set ativo = true, titulo = excluded.titulo, etapa = excluded.etapa, percentual = excluded.percentual, atualizado_em = now();
    v_keys := v_keys || (v_cnpj || '|' || left(it->>'pedido_id', 60));
    n := n + 1;
  end loop;
  update public.andamento_portal a set ativo = false, atualizado_em = now() where a.ativo and not ((a.cnpj || '|' || a.pedido_id) = any(v_keys));
  return n;
end $$;
revoke all on function public.ponte_atualizar_andamento(jsonb) from public, anonymous, authenticated;
grant execute on function public.ponte_atualizar_andamento(jsonb) to painel_bridge;
