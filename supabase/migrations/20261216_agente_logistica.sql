-- Agente de Logística: plano de entrega, ordem de compra, tempos médios de serviço
-- Execute no Supabase Dashboard > SQL Editor (pode rodar mais de uma vez).

alter table logistica_pedidos
  add column if not exists data_sinal date,       -- pagamento do sinal: o prazo conta a partir daqui
  add column if not exists prazo_entrega date;    -- prazo final do serviço (calculado pelo agente)

-- Ordem de compra: o que foi pedido, em qual fábrica, previsão e documentos
alter table logistica_aquisicoes
  add column if not exists fabrica text,
  add column if not exists previsao_entrega date,
  add column if not exists comprado_em date,
  add column if not exists boleto_url text,
  add column if not exists nf_url text;

-- Tempo médio de execução por tipo de serviço (base do cálculo de dias de serviço)
create table if not exists logistica_tempos_servico (
  id uuid primary key default gen_random_uuid(),
  servico text not null unique,
  palavras text not null default '',            -- palavras-chave separadas por vírgula
  minutos_unidade numeric(8,1) not null,
  origem text not null default 'padrao',        -- 'padrao' (estimativa inicial) | 'planilha' | 'manual'
  atualizado_em timestamptz not null default now()
);

-- Plano gerado pelo agente (rascunho até você aprovar)
create table if not exists logistica_planos (
  pedido_id uuid primary key references logistica_pedidos(id) on delete cascade,
  status text not null default 'rascunho' check (status in ('rascunho','aprovado')),
  extracao jsonb,          -- o que o agente leu do PDF
  plano jsonb,             -- mapa de entrega calculado (datas)
  texto_cliente jsonb,     -- texto simples exibido no portal do cliente
  gerado_em timestamptz not null default now(),
  aprovado_em timestamptz,
  aprovado_por text
);

alter table logistica_tempos_servico enable row level security;
alter table logistica_planos enable row level security;
drop policy if exists "auth_tempos" on logistica_tempos_servico;
drop policy if exists "auth_planos" on logistica_planos;
create policy "auth_tempos" on logistica_tempos_servico for all to authenticated using (true) with check (true);
create policy "auth_planos" on logistica_planos for all to authenticated using (true) with check (true);

-- Estimativas iniciais (AJUSTE na tela do agente ou envie a planilha de execução para calibrar)
insert into logistica_tempos_servico (servico, palavras, minutos_unidade) values
  ('Troca de dobradiça', 'dobradica,dobradiça', 20),
  ('Troca de fechadura', 'fechadura,maçaneta,macaneta', 30),
  ('Troca de porta corta-fogo', 'troca de porta,instalacao de porta,instalação de porta,porta corta', 240),
  ('Manutenção de porta corta-fogo', 'manutencao,manutenção,regulagem,ajuste', 30),
  ('Outros serviços', 'outros', 60)
on conflict (servico) do nothing;
