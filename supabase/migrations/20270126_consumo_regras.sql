-- Regras de consumo: o que cada serviço/material do pedido leva de materiais de uso comum (calculado automático no pedido).
-- Execute no Supabase Dashboard > SQL Editor (pode rodar mais de uma vez). Precisa do 20270125_consumiveis.sql antes.
create table if not exists logistica_consumo_regras (
  id uuid primary key default gen_random_uuid(),
  nome text not null,                      -- ex.: Troca de dobradiça
  palavras text not null default '',       -- palavras que identificam o serviço/material, separadas por vírgula (ex.: dobradiça, dobradica)
  aplica_em text not null default 'servico' check (aplica_em in ('servico','material','ambos')),
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
create table if not exists logistica_consumo_regra_itens (
  id uuid primary key default gen_random_uuid(),
  regra_id uuid not null references logistica_consumo_regras(id) on delete cascade,
  consumivel_id uuid not null references logistica_consumiveis(id) on delete cascade,
  quantidade numeric(12,4) not null default 1,   -- unidades do material por unidade do serviço (ex.: 6 parafusos por dobradiça trocada)
  criado_em timestamptz not null default now()
);
create index if not exists idx_regra_itens_regra on logistica_consumo_regra_itens(regra_id);
alter table logistica_consumo_regras enable row level security;
alter table logistica_consumo_regra_itens enable row level security;
drop policy if exists "regras_all" on logistica_consumo_regras;
create policy "regras_all" on logistica_consumo_regras for all to authenticated using (true) with check (true);
drop policy if exists "regra_itens_all" on logistica_consumo_regra_itens;
create policy "regra_itens_all" on logistica_consumo_regra_itens for all to authenticated using (true) with check (true);
