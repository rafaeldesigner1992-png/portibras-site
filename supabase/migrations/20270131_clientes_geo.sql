-- Posição de cada cliente no mapa (preenchida pelo botão "Localizar clientes" da Máquina de Clientes).
alter table public.clientes add column if not exists lat double precision;
alter table public.clientes add column if not exists lng double precision;
alter table public.clientes add column if not exists geo_fonte text;      -- 'cep', 'endereco', 'bairro' (aproximado) ou 'falhou'
alter table public.clientes add column if not exists geo_em timestamptz;
