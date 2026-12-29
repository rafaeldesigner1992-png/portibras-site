-- Materiais de uso comum nos serviços (parafusos, lubrificantes...): custo, rendimento por porta, estoque e compras.
-- Execute no Supabase Dashboard > SQL Editor (pode rodar mais de uma vez).
create table if not exists logistica_consumiveis (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  categoria text not null default 'Outros',
  unidade_compra text not null default 'un',      -- como se compra: frasco, caixa com 100, un
  custo_unidade numeric(12,4) not null default 0,  -- custo de 1 unidade de compra (último valor pago)
  uso_por_porta numeric(12,4) not null default 0,  -- quantas unidades de compra uma porta consome (ex.: 6 parafusos = 6; 1 frasco p/ 20 portas = 0,05)
  portas_media numeric(12,2),                      -- 1 unidade rende, em média, X portas (opcional)
  portas_max numeric(12,2),                        -- ... e até Y portas no melhor caso (opcional)
  estoque numeric(12,2) not null default 0,
  estoque_minimo numeric(12,2) not null default 0,
  ativo boolean not null default true,
  observacoes text,
  criado_em timestamptz not null default now()
);
create table if not exists logistica_consumiveis_compras (
  id uuid primary key default gen_random_uuid(),
  consumivel_id uuid not null references logistica_consumiveis(id) on delete cascade,
  quantidade numeric(12,2) not null,
  valor_total numeric(12,2) not null,
  fornecedor text,
  data_compra date not null default current_date,
  criado_em timestamptz not null default now()
);
create index if not exists idx_cons_compras_item on logistica_consumiveis_compras(consumivel_id);
alter table logistica_consumiveis enable row level security;
alter table logistica_consumiveis_compras enable row level security;
drop policy if exists "cons_all" on logistica_consumiveis;
create policy "cons_all" on logistica_consumiveis for all to authenticated using (true) with check (true);
drop policy if exists "cons_compras_all" on logistica_consumiveis_compras;
create policy "cons_compras_all" on logistica_consumiveis_compras for all to authenticated using (true) with check (true);
