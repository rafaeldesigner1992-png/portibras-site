-- Radar sem custo — correção de lentidão (rode uma vez; pode rodar de novo sem problema)
-- Problema: a regra de acesso checava a permissão linha por linha (40 mil vezes) e estourava o tempo limite do Supabase.
-- Correção: checar a permissão uma única vez por consulta.
do $$
declare t text; cond text;
begin
  cond := case when to_regprocedure('public.tem_modulo(text)') is not null
               then $c$((select public.tem_modulo('hunter')) or (select public.tem_modulo('crm')))$c$
               else $c$(select auth.role()) = 'authenticated'$c$ end;
  foreach t in array array['receita_condominios','receita_resumo','radar_config','radar_pesos','radar_zonas'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists radar_acesso on public.%I', t);
    execute format('create policy radar_acesso on public.%I for all to authenticated using (%s) with check (%s)', t, cond, cond);
  end loop;
end $$;
