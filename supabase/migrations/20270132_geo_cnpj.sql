-- Posição dos clientes no mapa, agora conferida pelo endereço oficial do CNPJ.
alter table public.clientes add column if not exists lat double precision;
alter table public.clientes add column if not exists lng double precision;
alter table public.clientes add column if not exists geo_fonte text;      -- 'cnpj', 'endereco', 'bairro' (aproximado) ou 'falhou'
alter table public.clientes add column if not exists geo_em timestamptz;
alter table public.clientes add column if not exists geo_versao int;       -- 2 = localizado e conferido pelo CNPJ
alter table public.clientes add column if not exists geo_endereco text;    -- endereço que foi usado para achar o ponto
alter table public.clientes add column if not exists geo_bairro text;      -- bairro segundo o CNPJ
