-- ============================================================
-- SERVIÇOS ANTERIORES (histórico manual do cliente) — base do LTV
-- Serve para lançar à mão o que foi feito ANTES do Conta Azul / do sistema, ou o que nunca foi emitido lá.
-- Cada lançamento tem valor cobrado e custo (material + mão de obra), para calcular a margem real por cliente.
-- Pode rodar de novo sem problema.
-- ============================================================
create table if not exists public.cliente_servicos_anteriores (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null,
  data_servico date not null,
  tipo text,
  descricao text,
  valor numeric(12,2) not null default 0,   -- quanto foi cobrado
  custo numeric(12,2) not null default 0,   -- quanto custou (material, mão de obra, terceiros)
  observacoes text,
  criado_por text,
  criado_em timestamptz not null default now()
);
create index if not exists cliente_serv_ant_cliente_idx on public.cliente_servicos_anteriores (cliente_id, data_servico desc);

-- Se o cadastro de clientes usa uuid, liga os dois (apagar o cliente apaga o histórico manual dele)
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'cliente_serv_ant_cliente_fk')
     and exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'clientes' and column_name = 'id' and data_type = 'uuid') then
    alter table public.cliente_servicos_anteriores
      add constraint cliente_serv_ant_cliente_fk foreign key (cliente_id) references public.clientes(id) on delete cascade;
  end if;
exception when others then
  raise notice 'vínculo com clientes não criado: %', sqlerrm;
end $$;

alter table public.cliente_servicos_anteriores enable row level security;
drop policy if exists "auth_cliente_serv_ant" on public.cliente_servicos_anteriores;
create policy "auth_cliente_serv_ant" on public.cliente_servicos_anteriores
  for all to authenticated using (true) with check (true);
