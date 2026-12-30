-- ============================================================
-- Hunter · Radar de novos clientes (robô diário)
-- Rode UMA vez: Supabase → SQL Editor → New query → colar → Run.
-- (Se aparecer aviso de "tabelas sem RLS", as tabelas abaixo já têm RLS: pode clicar em Run.)
-- Requer as extensões pg_cron e pg_net (Database → Extensions), as mesmas da sincronização do Conta Azul.
-- ============================================================
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Prédios/empresas candidatos a cliente
create table if not exists public.hunter_prospectos (
  id            uuid primary key default gen_random_uuid(),
  chave         text not null unique,            -- nome normalizado + bairro (evita duplicar)
  nome          text not null,
  tipo          text,                            -- condominio | comercial | administradora | outro
  categoria     text,                            -- categoria do Google Maps
  endereco      text, numero text, bairro text, cidade text default 'Rio de Janeiro', uf text default 'RJ', cep text,
  lat double precision, lng double precision,
  andares       int,                             -- do OpenStreetMap, quando existe
  ano_construcao int,                            -- do OpenStreetMap, quando existe
  maps_url text, website text, rating numeric, reviews int, place_id text,
  fontes        text[] default '{}',             -- osm, maps...
  -- Receita Federal (via CNPJ)
  cnpj text, razao_social text, situacao text, data_abertura date, cnae text, porte text, capital numeric,
  cnpj_confianca int,                            -- pontos de conferência do endereço (0-12)
  -- Contatos
  telefones text[] default '{}', emails text[] default '{}', contatos jsonb default '[]',  -- [{valor,fonte,tipo}]
  -- Notícias e bombeiros
  noticias jsonb default '[]',                   -- [{titulo,url,data,fonte,sinais:[...]}]
  sinais text[] default '{}',                    -- incendio, interdicao, bombeiros, obra, elevador...
  cbmerj_status text default 'pendente',         -- pendente | sem_autos | com_autos | sem_cnpj
  cbmerj_valor numeric, cbmerj_obs text, cbmerj_em timestamptz,
  -- Andamento
  etapas jsonb default '{}',                     -- resultado de cada fonte (ok/erro)
  tentativas int default 0,
  enriquecido_em timestamptz,
  status text not null default 'novo' check (status in ('novo','contatado','descartado','convertido')),
  motivo text, crm_lead_id uuid,
  criado_em timestamptz default now(), atualizado_em timestamptz default now()
);
create index if not exists hunter_prospectos_status_idx on public.hunter_prospectos(status);
create index if not exists hunter_prospectos_enriq_idx on public.hunter_prospectos(enriquecido_em nulls first);
create index if not exists hunter_prospectos_bairro_idx on public.hunter_prospectos(bairro);

-- Fila de buscas: cada linha = um bairro + um tipo de lugar, revisitado a cada 14 dias
create table if not exists public.hunter_radar_fila (
  id uuid primary key default gen_random_uuid(),
  bairro text not null, cidade text not null default 'Rio de Janeiro', termo text not null,
  prioridade int not null default 50,            -- menor = antes
  proxima_em timestamptz not null default now(),
  ultima_em timestamptz, ultimo_total int,
  unique (bairro, cidade, termo)
);

-- Diário do robô: o que cada fonte devolveu (para você ver o que está funcionando)
create table if not exists public.hunter_radar_log (
  id bigserial primary key,
  em timestamptz default now(),
  modo text, item text, novos int default 0, enriquecidos int default 0,
  fontes jsonb default '{}', ms int
);
create index if not exists hunter_radar_log_em_idx on public.hunter_radar_log(em desc);

alter table public.hunter_prospectos enable row level security;
alter table public.hunter_radar_fila enable row level security;
alter table public.hunter_radar_log enable row level security;
drop policy if exists "hunter_prospectos autenticado" on public.hunter_prospectos;
create policy "hunter_prospectos autenticado" on public.hunter_prospectos for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
drop policy if exists "hunter_radar_fila autenticado" on public.hunter_radar_fila;
create policy "hunter_radar_fila autenticado" on public.hunter_radar_fila for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
drop policy if exists "hunter_radar_log leitura" on public.hunter_radar_log;
create policy "hunter_radar_log leitura" on public.hunter_radar_log for select using (auth.role() = 'authenticated');

-- Robô: acorda a cada 5 minutos e faz um pequeno lote (busca ou enriquecimento). Dentro de um dia isso passa de 200 prédios.
select cron.unschedule('hunter-radar-ciclo') where exists (select 1 from cron.job where jobname = 'hunter-radar-ciclo');
select cron.schedule(
  'hunter-radar-ciclo',
  '*/5 * * * *',
  $job$
    select net.http_post(
      url     := 'https://odmuutijqikhzlgzjnwv.supabase.co/functions/v1/hunter-radar',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9kbXV1dGlqcWlraHpsZ3pqbnd2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMzNTkzNTYsImV4cCI6MjEwODkzNTM1Nn0.grjNr7wSnvDEvnVT-dzbhezNHdYsDsBLJM-ijoZ4mTE'
      ),
      body    := '{"modo":"ciclo"}'::jsonb,
      timeout_milliseconds := 150000
    );
  $job$
);
-- Conferir: select jobname, schedule, active from cron.job;   ·   select * from hunter_radar_log order by em desc limit 20;
