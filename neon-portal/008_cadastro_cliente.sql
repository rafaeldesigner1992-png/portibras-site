-- Cadastro do cliente (espelho do sistema interno) para o cliente conferir em "Meus dados".
-- O cliente lê pela policy já existente de clientes_portal (só o CNPJ vinculado); escrita só pela ponte.
alter table public.clientes_portal add column if not exists cadastro jsonb not null default '{}'::jsonb;

create or replace function public.ponte_atualizar_cadastros(p_itens jsonb)
returns int language plpgsql security definer set search_path = public as $$
declare it jsonb; v_cnpj text; n int := 0; k text; v jsonb := '{}'::jsonb; lst jsonb;
begin
  if jsonb_typeof(p_itens) <> 'array' then raise exception 'formato inválido'; end if;
  for it in select * from jsonb_array_elements(p_itens) loop
    v_cnpj := public.so_digitos(it->>'cnpj');
    v := '{}'::jsonb;
    foreach k in array array['endereco','bairro','cidade','uf','cep','sindico'] loop
      if nullif(btrim(coalesce(it->>k,'')),'') is not null then v := v || jsonb_build_object(k, left(btrim(it->>k), 200)); end if;
    end loop;
    foreach k in array array['emails','telefones'] loop
      select coalesce(jsonb_agg(left(btrim(x),200)), '[]'::jsonb) into lst
        from (select x from jsonb_array_elements_text(coalesce(it->k,'[]'::jsonb)) x where btrim(x) <> '' limit 20) s;
      v := v || jsonb_build_object(k, lst);
    end loop;
    update public.clientes_portal set cadastro = v where cnpj = v_cnpj and cadastro is distinct from v;
    if found then n := n + 1; end if;
  end loop;
  return n;
end $$;
revoke all on function public.ponte_atualizar_cadastros(jsonb) from public, anonymous, authenticated;
grant execute on function public.ponte_atualizar_cadastros(jsonb) to painel_bridge;
