-- Serviço de Campo (substitui o AppSheet "Serviços"/DTE)
-- Execute no Supabase Dashboard > SQL Editor. Seguro rodar mais de uma vez.

create table if not exists servicos_campo (
  id                 uuid primary key,              -- gerado no aparelho (funciona offline)
  cliente_id         uuid references clientes(id) on delete set null,
  cliente_nome       text not null,
  endereco           text,
  data_servico       date not null default current_date,
  hora_inicio        text,
  hora_termino       text,
  acompanhado        boolean default false,
  nome_acompanhante  text,
  descricao          text,
  tecnico_nome       text,
  status             text not null default 'em_andamento'
                     check (status in ('em_andamento','finalizado')),
  resumo             jsonb,                         -- totais e materiais (para o PDF e o card do cliente)
  observacoes        text,
  pedido_id          uuid,                          -- vínculo opcional com a Logística
  criado_por         uuid default auth.uid(),
  criado_em          timestamptz default now(),
  atualizado_em      timestamptz default now()
);
create index if not exists servicos_campo_cliente_idx on servicos_campo(cliente_id);
create index if not exists servicos_campo_data_idx on servicos_campo(data_servico desc);

create table if not exists servicos_campo_itens (
  id                 uuid primary key,
  servico_id         uuid not null references servicos_campo(id) on delete cascade,
  ordem              int default 0,
  bloco_ala          text,
  andar_coluna       text,
  tipo_referencia    text,
  execucao_possivel  boolean default true,
  motivo_inviabilidade text,
  tipo_servico       text,                          -- manutencao | instalacao
  teste_funcionamento text,
  confirmacao_tecnica boolean default false,
  qtd_manutencao     int,
  materiais          jsonb default '{}'::jsonb,     -- {chave: quantidade} usados na manutenção
  condenados         jsonb default '{}'::jsonb,     -- {chave: quantidade} condenados
  motivo_falha       text,
  solucao_proposta   text,
  medida_largura     numeric,
  medida_altura      numeric,
  medida_espessura   numeric,
  cor                text,
  foto_antes         text,                          -- caminho no bucket servico-fotos
  foto_depois        text,
  foto_inviabilidade text,
  ts_antes           timestamptz,
  ts_depois          timestamptz,
  criado_em          timestamptz default now(),
  atualizado_em      timestamptz default now()
);
create index if not exists servicos_campo_itens_serv_idx on servicos_campo_itens(servico_id);

alter table servicos_campo enable row level security;
alter table servicos_campo_itens enable row level security;

drop policy if exists "Acesso autenticado servicos_campo" on servicos_campo;
create policy "Acesso autenticado servicos_campo" on servicos_campo
  for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');

drop policy if exists "Acesso autenticado servicos_campo_itens" on servicos_campo_itens;
create policy "Acesso autenticado servicos_campo_itens" on servicos_campo_itens
  for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');

-- Fotos (bucket privado)
insert into storage.buckets (id, name, public)
values ('servico-fotos', 'servico-fotos', false)
on conflict (id) do nothing;

drop policy if exists "servico-fotos leitura" on storage.objects;
create policy "servico-fotos leitura" on storage.objects
  for select using (bucket_id = 'servico-fotos' and auth.role() = 'authenticated');
drop policy if exists "servico-fotos upload" on storage.objects;
create policy "servico-fotos upload" on storage.objects
  for insert with check (bucket_id = 'servico-fotos' and auth.role() = 'authenticated');
drop policy if exists "servico-fotos atualiza" on storage.objects;
create policy "servico-fotos atualiza" on storage.objects
  for update using (bucket_id = 'servico-fotos' and auth.role() = 'authenticated');
