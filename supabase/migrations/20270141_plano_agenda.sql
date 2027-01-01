-- Agenda do ano no Planejamento: premissas, metas por mês e tarefas por dia. Pode rodar de novo sem apagar o que foi editado.
create table if not exists plano_agenda_premissas (
  ano int primary key,
  margem_pecas numeric not null default 0, imposto numeric not null default 0, margem_inclui_imposto boolean not null default false,
  ticket numeric not null default 0, fechamento numeric not null default 0, avulsa numeric not null default 0, margem_avulsa numeric not null default 0,
  contrato_valor numeric not null default 0, custo_contrato numeric not null default 0, contratos_base int not null default 0, valor_base numeric not null default 0,
  prosp_dia int not null default 10
);
create table if not exists plano_agenda_meses (
  ano int not null, mes int not null check (mes between 1 and 12),
  casa numeric not null default 0, dividas numeric not null default 0, tecnico numeric not null default 0, reserva numeric not null default 0,
  contratos_meta int not null default 0, contratos_real int, vendido numeric, das_valor numeric, das_pago boolean not null default false,
  primary key (ano, mes)
);
create table if not exists plano_agenda_dias (
  data date primary key, voce text, comercial text, marco text,
  feito boolean not null default false, vistorias int, prospeccoes int
);
do $$
declare t text;
begin
  foreach t in array array['plano_agenda_premissas','plano_agenda_meses','plano_agenda_dias'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists agenda_admin on %I', t);
    execute format('create policy agenda_admin on %I for all to authenticated using (exists (select 1 from public.usuarios u where u.id = auth.uid() and u.perfil = ''admin'' and coalesce(u.ativo, true))) with check (exists (select 1 from public.usuarios u where u.id = auth.uid() and u.perfil = ''admin'' and coalesce(u.ativo, true)))', t);
  end loop;
end $$;
