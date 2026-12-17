-- Foto do usuário do painel: guardada como imagem pequena (miniatura 256x256) na própria linha do usuário.
alter table public.usuarios add column if not exists foto_url text;

-- Cada pessoa só consegue trocar a PRÓPRIA foto (e nada mais do cadastro: perfil, e-mail e acesso ficam protegidos).
create or replace function public.fn_salvar_minha_foto(p_foto text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'não autenticado'; end if;
  if p_foto is not null and length(p_foto) > 250000 then raise exception 'foto grande demais'; end if;
  update public.usuarios set foto_url = p_foto where id = auth.uid();
end;
$$;

revoke all on function public.fn_salvar_minha_foto(text) from public, anon;
grant execute on function public.fn_salvar_minha_foto(text) to authenticated;
