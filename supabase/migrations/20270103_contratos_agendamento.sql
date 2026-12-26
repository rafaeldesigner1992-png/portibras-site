-- Contratos x Pipeline de pedidos: cada agendamento de contrato vira um card azul "Contrato" no pipeline.
-- Rode UMA vez no Supabase → SQL Editor (depois do 20270102_contratos_logistica.sql). Pode rodar de novo sem problema.

alter table public.atendimentos add column if not exists contrato_visita int check (contrato_visita in (1, 2));

alter table public.logistica_pedidos add column if not exists contrato_ref text;
alter table public.logistica_pedidos add column if not exists contrato_visita int;
alter table public.logistica_pedidos add column if not exists atendimento_id uuid;
create index if not exists logistica_pedidos_atendimento on public.logistica_pedidos (atendimento_id);
create index if not exists logistica_pedidos_contrato on public.logistica_pedidos (contrato_ref);

-- Atendimentos já realizados (data manual) e início do ciclo atual (1º e 2º atendimento do ciclo)
alter table public.logistica_contratos add column if not exists visita1_data date;
alter table public.logistica_contratos add column if not exists visita2_data date;
alter table public.logistica_contratos add column if not exists ciclo_inicio date;
