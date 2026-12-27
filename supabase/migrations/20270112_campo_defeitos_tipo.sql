-- Motivos da condenação / problemas: lista separada para Vistoria e para Serviço. Rode depois de 20270111_campo_defeitos.sql. Pode rodar de novo.
alter table public.campo_defeitos add column if not exists tipo text not null default 'vistoria';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'campo_defeitos_tipo_chk') then
    alter table public.campo_defeitos add constraint campo_defeitos_tipo_chk check (tipo in ('vistoria','servico'));
  end if;
end $$;
