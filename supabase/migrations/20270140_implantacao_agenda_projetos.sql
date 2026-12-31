-- Grande implantação v2: várias implantações (abas), horas por item, agenda de trabalho e etapa do Painel do Cliente.
-- Rode DEPOIS do 20270139. Pode rodar mais de uma vez sem duplicar.

create table if not exists public.implantacao_projetos (
  id text primary key,
  titulo text not null,
  status text not null default 'ativo' check (status in ('ativo','concluido')),
  concluido_em date,
  -- horas disponíveis por dia da semana, na ordem domingo..sábado
  horas_dia numeric[] not null default '{2,1.5,1.5,1.5,1.5,1.5,8}',
  criado_em timestamptz not null default now()
);
create table if not exists public.implantacao_dias (
  projeto_id text references public.implantacao_projetos(id) on delete cascade,
  data date not null,
  horas numeric not null,
  primary key (projeto_id, data)
);
alter table public.implantacao_projetos enable row level security;
alter table public.implantacao_dias enable row level security;
drop policy if exists auth_implantacao_projetos on public.implantacao_projetos;
create policy auth_implantacao_projetos on public.implantacao_projetos for all to authenticated using (true) with check (true);
drop policy if exists auth_implantacao_dias on public.implantacao_dias;
create policy auth_implantacao_dias on public.implantacao_dias for all to authenticated using (true) with check (true);

insert into public.implantacao_projetos (id, titulo)
values ('grande-1', 'Grande implantação 1 · Virada de chave comercial')
on conflict (id) do nothing;

alter table public.implantacao_etapas add column if not exists projeto_id text references public.implantacao_projetos(id) on delete cascade;
update public.implantacao_etapas set projeto_id = 'grande-1' where projeto_id is null;

do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='implantacao_itens' and column_name='horas') then
    alter table public.implantacao_itens add column horas numeric not null default 0;
    update public.implantacao_itens set horas = 1 where quem = 'Rafael' and tipo = 'tarefa';
  end if;
end $$;

-- Nova etapa: Painel do cliente automático (semanas 3 a 10; semana 1 = segunda 2026-12-28)
insert into public.implantacao_etapas (id, ordem, titulo, resumo, inicio, fim, depende_ids, cor, projeto_id)
values ('s8', 9, 'Painel do cliente automático (PWA)',
  'Ao fechar contrato, o painel do cliente nasce sozinho: chat com Comercial, Logística e Financeiro, notas, boletos, DTS/DTE e agente de dúvidas com as normas.',
  date '2026-12-28' + 2*7, date '2026-12-28' + 10*7 - 1, array['s0','s3'], 'teal', 'grande-1')
on conflict (id) do nothing;

insert into public.implantacao_itens (etapa_id, ordem, tipo, titulo, quem, caminho, prazo, horas)
select 's8', v.ordem, v.tipo, v.titulo, v.quem, v.caminho, date '2026-12-28' + v.dias, v.horas
from (values
 (1,'tarefa','Criar o painel do cliente automaticamente quando o contrato for fechado (acesso ligado ao CNPJ)','Claude',null,19,0),
 (2,'tarefa','Tornar o site instalável no celular do cliente (PWA: ícone, tela cheia, abertura rápida)','Claude',null,19,0),
 (3,'tarefa','Menu próprio "Painel do cliente" no sistema, fora da aba Marketing','Claude',null,26,0),
 (4,'tarefa','Chat do cliente com 3 canais: Comercial, Logística e Financeiro (mensagens chegam na caixa de atendimento)','Claude',null,33,0),
 (5,'tarefa','Nota fiscal emitida copia o link da NFS-e para o card e para o painel do cliente','Claude',null,33,0),
 (6,'tarefa','Decidir como o boleto do Conta Azul chega ao painel: começar manual (anexar PDF/link no card) e depois testar automação','Rafael','Conta Azul → Vendas → Boletos (ver se existe exportação por e-mail ou integração); serve para escolher a forma sem custo',40,1),
 (7,'tarefa','DTS e DTE de cada execução vão sozinhos para o card e para o painel do cliente','Claude',null,47,0),
 (8,'tarefa','Agente do cliente: responde só com a base de normas e dados do próprio cliente; sem norma na base, abre solicitação de compra no sistema','Claude',null,54,0),
 (9,'tarefa','Reunir e cadastrar as normas (Corpo de Bombeiros, regras de serviço em condomínio); normas pagas ficam em armazenamento privado, nunca no GitHub público','Rafael','Painel → nova solicitação de norma; compra no site do órgão ou da ABNT',61,3),
 (10,'tarefa','Piloto com 1 cliente real: ele usa chat, vê nota, boleto e DTS pelo celular','Rafael',null,68,2),
 (11,'porta','3 clientes usando o painel por 2 semanas, com nota, DTS e mensagens chegando sem perda','Rafael',null,68,0)
) as v(ordem,tipo,titulo,quem,caminho,dias,horas)
where not exists (select 1 from public.implantacao_itens i where i.etapa_id='s8' and i.titulo=v.titulo);
