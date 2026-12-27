-- Nº de portas da vistoria (informado ao "Enviar para Vistoria"), base da estimativa / viabilidade de roteiro. Pode rodar de novo.
alter table public.atendimentos add column if not exists qtd_portas int;
