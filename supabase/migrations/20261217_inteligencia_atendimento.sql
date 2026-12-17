-- ============================================================
-- INTELIGÊNCIA DE ATENDIMENTO — base real da planilha Master Serviços (aba ITENS_EXECUCAO)
-- Tempo de cada atendimento = da 1ª foto "antes" até a última foto "depois" no mesmo dia.
-- Tempo por tipo de serviço = intervalo até a próxima porta (inclui deslocamento entre portas).
-- Rode UMA vez no Supabase → SQL Editor. Pode rodar de novo: não duplica.
-- Amostra: 50 atendimentos, fev–dez/2026 (descartados: <3 min e >12 h, que são erro de registro).
-- ============================================================
create table if not exists public.atendimento_metricas (
  id_execucao text primary key,
  data date not null,
  cliente text,
  tecnico text,
  itens integer not null default 0,        -- portas/itens atendidos
  inviaveis integer not null default 0,    -- itens sem condição de execução
  minutos numeric(8,1) not null,           -- duração do atendimento
  origem text not null default 'planilha',
  criado_em timestamptz not null default now()
);
create table if not exists public.atendimento_tempos_tipo (
  categoria text primary key,
  amostras integer not null,
  mediana_min numeric(8,1) not null,
  media_min numeric(8,1) not null,
  origem text not null default 'planilha',
  atualizado_em timestamptz not null default now()
);
alter table public.atendimento_metricas enable row level security;
alter table public.atendimento_tempos_tipo enable row level security;
drop policy if exists "auth_atend_metricas" on public.atendimento_metricas;
drop policy if exists "auth_atend_tempos" on public.atendimento_tempos_tipo;
create policy "auth_atend_metricas" on public.atendimento_metricas for all to authenticated using (true) with check (true);
create policy "auth_atend_tempos" on public.atendimento_tempos_tipo for all to authenticated using (true) with check (true);

insert into public.atendimento_metricas (id_execucao, data, cliente, tecnico, itens, inviaveis, minutos) values
  ('014ef229', '2026-07-01', 'f8c1d23e', '', 6, 0, 189.5),
  ('0466b5ca', '2026-04-08', 'f7c6de51', '', 47, 44, 177.7),
  ('07fcd1ea', '2026-03-29', '5fb85e0b', '', 3, 0, 289.6),
  ('0f56982f', '2026-02-24', 'd9cd7cde', '', 52, 6, 158.4),
  ('1406d598', '2026-12-11', '', 'Rafael Nunes', 48, 1, 114.7),
  ('19f5d930', '2026-09-23', '1a5f8ef0', '', 12, 0, 66.8),
  ('19fdff38', '2026-11-24', '07ea69b6', '', 7, 0, 42.1),
  ('1b834ff8', '2026-07-30', 'f7c6de51', '', 8, 0, 308.3),
  ('1d247b40', '2026-04-10', '5fb85e0b', '', 5, 0, 387.6),
  ('1d97193b', '2026-03-10', '5fb85e0b', '', 2, 0, 200.8),
  ('2a9bbee1', '2026-04-01', 'd392cfbc', '', 1, 0, 54.9),
  ('2e8f0fc1', '2026-07-23', 'f7c6de51', '', 14, 0, 343.1),
  ('32e732a5', '2026-03-31', 'd9cd7cde', '', 7, 0, 145.8),
  ('346a6bb5', '2026-07-09', '75b149d2', '', 24, 0, 56.3),
  ('39fa8774', '2026-11-10', 'a7c79761', '', 2, 0, 12.2),
  ('43bd6182', '2026-08-20', '745abd8e', '', 5, 0, 153.2),
  ('4949640f', '2026-07-02', '745abd8e', '', 16, 0, 89.4),
  ('49b70e12', '2026-11-19', '', '', 57, 0, 87.8),
  ('4e3c6d1a', '2026-09-23', '89f61f9d', 'Rafael Nunes', 6, 0, 65.6),
  ('5d707a0e', '2026-04-09', 'e10a43b1', '', 36, 11, 83.1),
  ('675c998a', '2026-04-16', 'd9cd7cde', '', 11, 0, 336.4),
  ('6a070ebb', '2026-04-01', 'd9cd7cde', '', 10, 0, 225.1),
  ('7be80270', '2026-11-17', '', '', 3, 0, 423.6),
  ('82cc5db5', '2026-03-19', 'd9cd7cde', '', 6, 0, 300.9),
  ('8a16d854', '2026-11-11', 'cb850e93', '', 4, 0, 130.1),
  ('9122d6d4', '2026-03-22', 'f853a4e7', '', 5, 0, 179.6),
  ('9ada05b2', '2026-04-07', 'b19a9699', '', 1, 0, 3.8),
  ('9adc84b7', '2026-04-02', '5fb85e0b', '', 4, 0, 305.0),
  ('a72b02fd', '2026-11-03', 'b6586ce5', '', 25, 0, 291.4),
  ('ab678855', '2026-07-29', '84b256f0', '', 35, 2, 75.7),
  ('b26b3bc6', '2026-11-13', '745abd8e', '', 2, 0, 19.6),
  ('b4116d9d', '2026-02-09', 'nan', 'nan', 5, 3, 65.7),
  ('b6c0c172', '2026-11-13', '1a5f8ef0', '', 4, 0, 165.9),
  ('c229f460', '2026-07-14', 'f7c6de51', '', 8, 0, 346.2),
  ('c48e5595', '2026-03-24', 'd9cd7cde', '', 15, 0, 271.6),
  ('c969aec1', '2026-08-27', '96a1ea04', '', 11, 0, 106.3),
  ('cc4be34a', '2026-04-14', '5fb85e0b', '', 4, 0, 418.5),
  ('ccacb675', '2026-04-20', '5fb85e0b', '', 2, 0, 158.3),
  ('d1727967', '2026-10-28', '96a1ea04', '', 11, 0, 188.2),
  ('d2054b28', '2026-04-12', 'f853a4e7', '', 4, 0, 129.3),
  ('d3187b9f', '2026-04-13', '5fb85e0b', '', 4, 0, 494.4),
  ('daf5d7c3', '2026-12-02', 'Condomínio Edifício Enseada Ville', 'Rafael Nunes', 4, 0, 111.3),
  ('dc72cc5f', '2026-11-25', '', '', 58, 0, 116.3),
  ('dda4aadf', '2026-03-20', '5fb85e0b', '', 3, 0, 363.2),
  ('dee1c80b', '2026-11-13', '', '', 2, 0, 66.0),
  ('e33770f4', '2026-08-20', '89f61f9d', '', 26, 0, 61.2),
  ('f0c60414', '2026-03-27', '5fb85e0b', '', 5, 0, 596.8),
  ('f127ddd2', '2026-12-09', '', 'Rafael Nunes', 6, 0, 270.6),
  ('fca1d0cb', '2026-09-24', '7dd3ef06', '', 24, 0, 67.7),
  ('fd448241', '2026-08-25', '670e80b3', '', 47, 0, 181.4)
on conflict (id_execucao) do update set minutos = excluded.minutos, itens = excluded.itens, inviaveis = excluded.inviaveis;

insert into public.atendimento_tempos_tipo (categoria, amostras, mediana_min, media_min) values
  ('Manutenção', 446, 1.7, 3.3),
  ('Dobradiça', 61, 12.3, 21.1),
  ('Fechadura', 83, 21.2, 24.4),
  ('Barra antipânico', 21, 31.0, 39.4),
  ('Mola aérea', 2, 12.6, 12.6),
  ('Troca de porta corta-fogo', 47, 64.6, 65.7)
on conflict (categoria) do update set amostras = excluded.amostras, mediana_min = excluded.mediana_min, media_min = excluded.media_min, atualizado_em = now();

-- calibra o agente de logística (só onde ainda está a estimativa inicial; ajustes manuais são mantidos)
do $$ begin
  if to_regclass('public.logistica_tempos_servico') is not null then
    update public.logistica_tempos_servico set minutos_unidade = 21, origem = 'planilha', atualizado_em = now() where servico = 'Troca de dobradiça' and origem = 'padrao';
    update public.logistica_tempos_servico set minutos_unidade = 24, origem = 'planilha', atualizado_em = now() where servico = 'Troca de fechadura' and origem = 'padrao';
    update public.logistica_tempos_servico set minutos_unidade = 66, origem = 'planilha', atualizado_em = now() where servico = 'Troca de porta corta-fogo' and origem = 'padrao';
    update public.logistica_tempos_servico set minutos_unidade = 3,  origem = 'planilha', atualizado_em = now() where servico = 'Manutenção de porta corta-fogo' and origem = 'padrao';
  end if;
end $$;

select count(*) as atendimentos, round(avg(minutos)) as media_min, round((percentile_cont(0.5) within group (order by minutos))::numeric) as mediana_min from public.atendimento_metricas;
