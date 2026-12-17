-- Preferências por usuário, para valerem em qualquer aparelho (celular, iPad, computador).
-- Pode rodar de novo sem problema. Já inclui a foto do perfil (se você ainda não rodou 20261218_usuarios_foto.sql, este arquivo basta).

alter table public.usuarios add column if not exists foto_url text;
alter table public.usuarios add column if not exists preferencias jsonb not null default '{}'::jsonb;

-- Cada pessoa só consegue trocar a PRÓPRIA foto (perfil, e-mail e acesso continuam protegidos).
create or replace function public.fn_salvar_minha_foto(p_foto text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'não autenticado'; end if;
  if p_foto is not null and length(p_foto) > 250000 then raise exception 'foto grande demais'; end if;
  update public.usuarios set foto_url = p_foto where id = auth.uid();
end;
$$;
revoke all on function public.fn_salvar_minha_foto(text) from public, anon;
grant execute on function public.fn_salvar_minha_foto(text) to authenticated;

-- Só aceita as chaves permitidas (tema claro/escuro, cor, menu recolhido) e só na PRÓPRIA linha.
create or replace function public.fn_salvar_minhas_preferencias(p jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare ok jsonb;
begin
  if auth.uid() is null then raise exception 'não autenticado'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'formato inválido'; end if;
  if length(p::text) > 4000 then raise exception 'preferências grandes demais'; end if;
  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) into ok
    from jsonb_each(p) where key in ('tema_modo', 'tema_acento', 'sidebar_recolhida');
  update public.usuarios set preferencias = coalesce(preferencias, '{}'::jsonb) || ok where id = auth.uid();
end;
$$;
revoke all on function public.fn_salvar_minhas_preferencias(jsonb) from public, anon;
grant execute on function public.fn_salvar_minhas_preferencias(jsonb) to authenticated;
