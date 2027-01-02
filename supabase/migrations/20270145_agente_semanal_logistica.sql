-- Agente semanal da Logística: toda segunda às 7h (Brasília = 10h UTC) chama a função "resumo-semanal-logistica", que envia o e-mail.
-- Pré-requisito: publicar a função no Supabase (Edge Functions) e ter rodado o passo 11 do segredo das rotinas (public.seg_cron_valor()).
-- ROLLBACK: select cron.unschedule('resumo-semanal-logistica');
select cron.unschedule(jobname) from cron.job where jobname = 'resumo-semanal-logistica';
select cron.schedule('resumo-semanal-logistica', '0 10 * * 1', $job$
  select net.http_post(
    url := 'https://odmuutijqikhzlgzjnwv.supabase.co/functions/v1/resumo-semanal-logistica',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', public.seg_cron_valor(),
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9kbXV1dGlqcWlraHpsZ3pqbnd2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMzNTkzNTYsImV4cCI6MjEwODkzNTM1Nn0.grjNr7wSnvDEvnVT-dzbhezNHdYsDsBLJM-ijoZ4mTE'),
    body := '{}'::jsonb, timeout_milliseconds := 60000); $job$);
-- Conferir: select jobname, schedule, active from cron.job where jobname = 'resumo-semanal-logistica';
