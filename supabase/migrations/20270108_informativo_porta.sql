-- Informativo da porta no app de campo (Interno, Externo, Única, Extra, Acesso). Pode rodar de novo sem problema.
alter table public.servicos_campo_itens add column if not exists informativo_porta text;
