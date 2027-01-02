-- Corrige o fuso da consulta pública de validade (/verificar): o banco roda em UTC e current_date virava "amanhã" depois das 21h (Brasília),
-- encerrando a garantia 3 horas antes do fim do último dia. Agora usa a data de Brasília. Só recria a função (nada é apagado).
-- Para desfazer: rode de novo o 20270143_verificar_documento.sql.
create or replace function public.verificar_documento(p_codigo text)
returns table (
  encontrado boolean, tipo text, registro text, versao int, data_servico date, emitido_em timestamptz,
  cliente_resumo text, garantia_meses int, valido_ate date, valido boolean
)
language sql
security definer
set search_path = public
stable
as $$
  select true, r.tipo, r.registro, r.versao, s.data_servico, r.gerado_em,
         split_part(btrim(s.cliente_nome), ' ', 1)
           || coalesce(nullif(regexp_replace(substr(btrim(s.cliente_nome), length(split_part(btrim(s.cliente_nome), ' ', 1)) + 1), '(\S)\S*', '\1.', 'g'), ''), ''),
         6, (s.data_servico + interval '6 months')::date,
         (now() at time zone 'America/Sao_Paulo')::date <= (s.data_servico + interval '6 months')::date
  from public.relatorios_campo r
  join public.servicos_campo s on s.id = r.servico_id
  where r.registro = lower(btrim(p_codigo)) and length(btrim(p_codigo)) = 8
  order by r.versao desc
  limit 1;
$$;
revoke all on function public.verificar_documento(text) from public;
grant execute on function public.verificar_documento(text) to anon, authenticated;
