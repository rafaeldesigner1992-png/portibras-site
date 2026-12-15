-- Sincronização Base de Clientes (sistema interno) -> clientes do portal. Só cria/atualiza, nunca apaga.
create or replace function public.ponte_sincronizar_clientes(p_itens jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  it jsonb; v_cnpj text; v_nome text; e text; t text;
  n_cli int := 0; n_con int := 0; n_ign int := 0; ign jsonb := '[]'::jsonb;
begin
  if jsonb_typeof(p_itens) <> 'array' then raise exception 'formato inválido'; end if;
  for it in select * from jsonb_array_elements(p_itens) loop
    v_cnpj := public.so_digitos(it->>'cnpj');
    v_nome := left(trim(coalesce(it->>'nome', '')), 200);
    if v_nome = '' or not public.cnpj_valido(v_cnpj) then
      n_ign := n_ign + 1;
      if jsonb_array_length(ign) < 300 then ign := ign || to_jsonb(coalesce(nullif(v_nome, ''), '(sem nome)')); end if;
      continue;
    end if;
    insert into public.clientes_portal (cnpj, nome) values (v_cnpj, v_nome)
      on conflict (cnpj) do update set nome = excluded.nome, atualizado_em = now()
      where public.clientes_portal.nome is distinct from excluded.nome;
    n_cli := n_cli + 1;
    for e in select lower(trim(x)) from jsonb_array_elements_text(coalesce(it->'emails', '[]'::jsonb)) x loop
      if e ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
        insert into public.contatos_cliente (cnpj, tipo, valor) values (v_cnpj, 'email', e) on conflict do nothing;
        n_con := n_con + 1;
      end if;
    end loop;
    for t in select public.so_digitos(x) from jsonb_array_elements_text(coalesce(it->'telefones', '[]'::jsonb)) x loop
      if length(t) between 10 and 13 then
        insert into public.contatos_cliente (cnpj, tipo, valor) values (v_cnpj, 'telefone', t) on conflict do nothing;
        n_con := n_con + 1;
      end if;
    end loop;
  end loop;
  return jsonb_build_object('clientes', n_cli, 'contatos', n_con, 'ignorados', n_ign, 'nomes_ignorados', ign);
end $$;
revoke all on function public.ponte_sincronizar_clientes(jsonb) from public, anonymous, authenticated;
grant execute on function public.ponte_sincronizar_clientes(jsonb) to painel_bridge;
