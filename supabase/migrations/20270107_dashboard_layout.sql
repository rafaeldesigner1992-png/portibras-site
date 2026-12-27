-- Dashboard em módulos (widgets) editável por pessoa: libera a chave 'dashboard_layout' nas preferências.
-- Pode rodar de novo sem problema. Antes de rodar, 20261218_usuarios_preferencias.sql precisa ter sido executada.
create or replace function public.fn_salvar_minhas_preferencias(p jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare ok jsonb;
begin
  if auth.uid() is null then raise exception 'não autenticado'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'formato inválido'; end if;
  if length(p::text) > 4000 then raise exception 'preferências grandes demais'; end if;
  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) into ok
    from jsonb_each(p) where key in ('tema_modo', 'tema_acento', 'sidebar_recolhida', 'dashboard_layout');
  update public.usuarios set preferencias = coalesce(preferencias, '{}'::jsonb) || ok where id = auth.uid();
end;
$$;
revoke all on function public.fn_salvar_minhas_preferencias(jsonb) from public, anon;
grant execute on function public.fn_salvar_minhas_preferencias(jsonb) to authenticated;
