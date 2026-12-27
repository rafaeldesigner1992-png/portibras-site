-- Status da pasta do cliente no Google Drive (aparece no card do cliente)
-- Pode rodar de novo sem problema.
alter table public.clientes add column if not exists drive_pasta_id text;
alter table public.clientes add column if not exists drive_pasta_erro text;
alter table public.clientes add column if not exists drive_pasta_em timestamptz;
