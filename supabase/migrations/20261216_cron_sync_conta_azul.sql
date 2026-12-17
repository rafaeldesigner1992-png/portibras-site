-- ============================================================
-- Sincronização automática com o Conta Azul (todo dia, 02:30 UTC = 23:30 em Brasília)
-- Roda ANTES da rotina de status dos clientes (03:00 UTC).
-- Rode UMA vez no Supabase → SQL Editor. Requer as extensões pg_cron e pg_net
-- (Dashboard → Database → Extensions → ativar as duas, se ainda não estiverem ativas).
-- A função já busca 2 anos de vendas, cobranças, contas a pagar, NFS-e, contratos e saldos.
-- ============================================================
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

SELECT cron.unschedule('sync-conta-azul-diario')
  WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'sync-conta-azul-diario');

SELECT cron.schedule(
  'sync-conta-azul-diario',
  '30 2 * * *',
  $job$
    SELECT net.http_post(
      url     := 'https://odmuutijqikhzlgzjnwv.supabase.co/functions/v1/sync-conta-azul',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9kbXV1dGlqcWlraHpsZ3pqbnd2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMzNTkzNTYsImV4cCI6MjEwODkzNTM1Nn0.grjNr7wSnvDEvnVT-dzbhezNHdYsDsBLJM-ijoZ4mTE'
      ),
      body    := '{}'::jsonb,
      timeout_milliseconds := 120000
    );
  $job$
);

-- Conferir depois: SELECT jobname, schedule, active FROM cron.job;
-- Histórico:       SELECT * FROM cron.job_run_details ORDER BY start_time DESC LIMIT 10;
