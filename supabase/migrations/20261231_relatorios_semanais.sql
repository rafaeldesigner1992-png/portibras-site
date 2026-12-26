-- Relatório semanal automático (IA): análise por setor + desempenho e feedback de cada colaborador.
-- Rode UMA vez no Supabase → SQL Editor. Requer pg_cron e pg_net (já usados na sincronização do Conta Azul).
-- Depois publique a função "relatorio-semanal" (supabase/functions/relatorio-semanal).

create table if not exists public.relatorios_semanais (
  id uuid primary key default gen_random_uuid(),
  semana date not null,                                   -- segunda-feira da semana do relatório
  tipo text not null check (tipo in ('empresa','colaborador')),
  usuario_id uuid references auth.users(id) on delete cascade,
  nome text,
  cargo text,
  visao text,
  metricas jsonb not null default '{}'::jsonb,
  conteudo jsonb not null default '{}'::jsonb,
  gerado_em timestamptz not null default now()
);
create unique index if not exists relatorios_semanais_uniq
  on public.relatorios_semanais (semana, tipo, coalesce(usuario_id, '00000000-0000-0000-0000-000000000000'::uuid));
create index if not exists relatorios_semanais_semana on public.relatorios_semanais (semana desc);

alter table public.relatorios_semanais enable row level security;

-- Cada pessoa lê o próprio relatório; administração e Gerência leem todos. Ninguém escreve pelo app (só a função com chave de serviço).
drop policy if exists relatorios_semanais_select on public.relatorios_semanais;
create policy relatorios_semanais_select on public.relatorios_semanais for select to authenticated using (
  usuario_id = auth.uid()
  or exists (select 1 from public.usuarios u where u.id = auth.uid() and u.perfil = 'admin')
  or exists (select 1 from public.usuarios u join public.cargos_acesso c on c.id = u.cargo_acesso_id
             where u.id = auth.uid() and c.ativo and c.visao = 'gerencia')
);

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- Toda segunda às 10:00 UTC (07:00 em Brasília) e de novo às 12:00 UTC, caso a primeira falhe.
-- A função só gera se ainda não existir relatório da semana, então rodar duas vezes não custa nada a mais.
SELECT cron.unschedule(jobname) FROM cron.job WHERE jobname IN ('relatorio-semanal-a', 'relatorio-semanal-b');

SELECT cron.schedule('relatorio-semanal-a', '0 10 * * 1', $job$
  SELECT net.http_post(
    url := 'https://odmuutijqikhzlgzjnwv.supabase.co/functions/v1/relatorio-semanal',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9kbXV1dGlqcWlraHpsZ3pqbnd2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMzNTkzNTYsImV4cCI6MjEwODkzNTM1Nn0.grjNr7wSnvDEvnVT-dzbhezNHdYsDsBLJM-ijoZ4mTE'),
    body := '{}'::jsonb, timeout_milliseconds := 140000); $job$);
SELECT cron.schedule('relatorio-semanal-b', '0 12 * * 1', $job$
  SELECT net.http_post(
    url := 'https://odmuutijqikhzlgzjnwv.supabase.co/functions/v1/relatorio-semanal',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9kbXV1dGlqcWlraHpsZ3pqbnd2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMzNTkzNTYsImV4cCI6MjEwODkzNTM1Nn0.grjNr7wSnvDEvnVT-dzbhezNHdYsDsBLJM-ijoZ4mTE'),
    body := '{}'::jsonb, timeout_milliseconds := 140000); $job$);

-- Conferir: SELECT jobname, schedule, active FROM cron.job WHERE jobname LIKE 'relatorio%';
