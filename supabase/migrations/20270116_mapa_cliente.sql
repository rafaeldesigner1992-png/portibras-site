-- Mapa do cliente: ficha da construção + fabricante das peças nos pedidos.
-- Execute no Supabase Dashboard > SQL Editor > New query > cole tudo > Run. Seguro rodar mais de uma vez.

-- 1) Ficha da construção, em cada cliente do Banco de Clientes
alter table public.clientes add column if not exists fabricante_portas text;   -- marca das portas desde a construção
alter table public.clientes add column if not exists qtd_blocos int;           -- nº de blocos/torres (quando ainda não foi vistoriado)
alter table public.clientes add column if not exists medida_padrao text;       -- ex.: 0,90 x 2,10 (se quiser fixar manualmente)
alter table public.clientes add column if not exists mapa_obs text;            -- observações do mapa

-- 2) Fabricante da peça nos pedidos (aba Aquisição da Logística)
alter table public.logistica_aquisicoes add column if not exists fabricante text;      -- quem fabricou a peça comprada
alter table public.logistica_aquisicoes add column if not exists material_chave text;  -- tipo de peça (ex.: dobradica_com_mola), para medir durabilidade

create index if not exists logaq_fabricante_idx on public.logistica_aquisicoes(fabricante);
