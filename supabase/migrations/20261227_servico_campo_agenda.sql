-- App de campo: vínculo com a agenda (atendimentos) e vistorias da Logística + checklist
-- Execute no Supabase SQL Editor (depois de 20261226_servico_campo.sql). Seguro rodar mais de uma vez.
alter table servicos_campo add column if not exists tipo text not null default 'servico';   -- servico | vistoria
alter table servicos_campo add column if not exists atendimento_id uuid;
alter table servicos_campo add column if not exists vistoria_id uuid;
alter table servicos_campo add column if not exists checklist jsonb not null default '[]'::jsonb;
create index if not exists servicos_campo_atend_idx on servicos_campo(atendimento_id);
create index if not exists servicos_campo_vist_idx on servicos_campo(vistoria_id);
