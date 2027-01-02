-- Meu Dia: checklist por pessoa, rotinas e quadro de problemas. Pode rodar de novo sem apagar o que foi registrado.
create table if not exists meu_dia_pessoas (usuario_id uuid primary key, pessoa text not null check (pessoa in ('rafael','marilia')));
create or replace function meu_dia_pode() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from usuarios u where u.id = auth.uid() and coalesce(u.ativo, true)
    and (u.perfil = 'admin' or exists (select 1 from meu_dia_pessoas p where p.usuario_id = u.id)))
$$;
create table if not exists meu_dia_config (id int primary key default 1 check (id = 1), contato_vistoria numeric not null default 0.05, inicio date not null default '2027-01-02');
insert into meu_dia_config (id) values (1) on conflict do nothing;
create table if not exists meu_dia_modelos (
  id text primary key, pessoa text not null, dias int[] not null, titulo text not null, porque text not null,
  tipo text not null, alvo int, peso int not null default 2, de date, ate date, ativo boolean not null default true
);
create table if not exists meu_dia_tarefas (
  id uuid primary key default gen_random_uuid(), modelo_id text, pessoa text not null, data date not null,
  titulo text not null, porque text, tipo text not null default 'outro', alvo int, feito int not null default 0,
  peso int not null default 2, ignorada boolean not null default false, criado_em timestamptz not null default now(),
  unique (modelo_id, data)
);
create index if not exists meu_dia_tarefas_data on meu_dia_tarefas (data);
create table if not exists meu_dia_problemas (
  id uuid primary key default gen_random_uuid(), titulo text not null, descricao text not null, cliente text,
  prazo date, urgencia text not null default 'normal', responsavel text not null default 'rafael',
  status text not null default 'aberto', solucoes jsonb, escolhida text, desfecho text,
  criado_em timestamptz not null default now(), resolvido_em timestamptz
);

do $$
declare t text;
begin
  foreach t in array array['meu_dia_config','meu_dia_modelos','meu_dia_tarefas','meu_dia_problemas'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists meu_dia_acesso on %I', t);
    execute format('create policy meu_dia_acesso on %I for all to authenticated using (meu_dia_pode()) with check (meu_dia_pode())', t);
  end loop;
  -- quem é quem: só o admin altera; cada um lê o próprio vínculo
  alter table meu_dia_pessoas enable row level security;
  drop policy if exists meu_dia_pessoas_ler on meu_dia_pessoas;
  create policy meu_dia_pessoas_ler on meu_dia_pessoas for select to authenticated using (meu_dia_pode());
  drop policy if exists meu_dia_pessoas_admin on meu_dia_pessoas;
  create policy meu_dia_pessoas_admin on meu_dia_pessoas for all to authenticated
    using (exists (select 1 from public.usuarios u where u.id = auth.uid() and u.perfil = 'admin'))
    with check (exists (select 1 from public.usuarios u where u.id = auth.uid() and u.perfil = 'admin'));
  -- a sócia precisa ler as metas do plano para ver a projeção
  foreach t in array array['plano_agenda_premissas','plano_agenda_meses','plano_agenda_dias'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop policy if exists agenda_meu_dia_ler on %I', t);
      execute format('create policy agenda_meu_dia_ler on %I for select to authenticated using (meu_dia_pode())', t);
    end if;
  end loop;
end $$;

insert into meu_dia_modelos (id, pessoa, dias, titulo, porque, tipo, alvo, peso, de, ate) values
('r-vist-jan','rafael','{2,3,4}','Fazer vistorias','Vistoria é o que vira orçamento','vistoria',2,3,null,'2027-01-31'),
('r-vist','rafael','{1,3,4}','Fazer vistorias','Vistoria é o que vira orçamento','vistoria',2,3,'2027-02-01',null),
('r-exec','rafael','{1,2,3,4,5}','Executar os serviços da agenda, com fotos de antes e depois','Serviço executado é o que fatura; a foto é o padrão','execucao',null,3,null,null),
('r-orc','rafael','{1,2,3,4,5}','Enviar orçamento das vistorias em até 24h','Orçamento rápido fecha mais','proposta',1,3,null,null),
('r-card','rafael','{1,2,3,4,5}','Atualizar os cards no fim do dia (10 min)','O sistema só ajuda com informação atualizada','admin',null,1,null,null),
('r-sem','rafael','{5}','Fechar a semana: vendido, contratos e pendências','Mostra o desvio enquanto dá para corrigir','admin',null,2,null,null),
('r-padrao','rafael','{5}','Fotografar e explicar 1 serviço em áudio','Vira o passo a passo de treinamento','sistema',1,1,null,null),
('r-sab1','rafael','{6}','Alinhamento da semana com a Marília (1h)','Os dois começam a semana sabendo as prioridades','admin',null,3,null,null),
('r-sab2','rafael','{6}','Administrativo: notas, contas, cobranças e imposto (2h)','Evita multa e surpresa no caixa','admin',null,2,null,null),
('r-sab3','rafael','{6}','Desenvolver marketing automático e sistema (5h)','Traz cliente sem depender do seu tempo','sistema',5,2,null,null),
('m-prosp','marilia','{1,2,4,5}','Contatos novos: síndicos e administradoras','Contato hoje é venda daqui a cerca de 30 dias','prospeccao',10,3,null,null),
('m-reat','marilia','{3}','Reativar clientes antigos','Cliente que já conhece fecha mais fácil','prospeccao',5,3,null,null),
('m-prop','marilia','{1,2,3,4,5}','Retornar propostas (1, 3, 7 e 15 dias)','Proposta sem retorno esfria','proposta',3,3,null,null),
('m-contr','marilia','{2,4}','Oferecer manutenção em 12x','Contrato reduz a venda necessária nos meses seguintes','contrato',2,3,null,null),
('m-leads','marilia','{1,2,3,4,5}','Responder WhatsApp e e-mail e registrar problemas','Problema anotado não se perde','admin',null,2,null,null),
('m-conf','marilia','{1,2,3,4,5}','Confirmar com os clientes a agenda de amanhã','Evita viagem perdida','admin',null,2,null,null),
('m-cobr','marilia','{2,5}','Cobrar valores em aberto','Dinheiro já vendido precisa entrar','cobranca',null,3,null,null),
('m-sab','marilia','{6}','Alinhamento da semana com o Rafael (1h)','Os dois começam a semana sabendo as prioridades','admin',null,3,null,null)
on conflict (id) do nothing;

insert into meu_dia_tarefas (modelo_id, pessoa, data, titulo, porque, tipo, peso) values
('u-liberacao','rafael','2027-01-02','Confirmar quando o imóvel da Taquara libera (1º/2?) e a multa de saída','Define a data da mudança sem surpresa','mudanca',3),
('u-escola','marilia','2027-01-04','Procurar escola perto da Rua Mapendi e pedir preço e vaga','Sem escola resolvida a mudança não fecha','mudanca',3),
('u-contador','rafael','2027-01-04','Perguntar ao contador sobre ajudante intermitente, piso e Simples','Define o custo real da equipe','admin',2),
('u-contrato','rafael','2027-01-15','Fechar escola e aluguel da Taquara','Prazo para mudar em fevereiro','mudanca',3),
('u-organizar','marilia','2027-01-29','Organizar a mudança: transporte, água, luz e internet','Para fevereiro começar trabalhando','mudanca',3),
('u-chaves','rafael','2027-02-01','Receber o imóvel da Taquara (confirmar data)','Início da rotina no Rio','mudanca',3)
on conflict (modelo_id, data) do nothing;

-- Libera a Marília automaticamente (pode trocar depois em Meu Dia → Ajustes)
insert into meu_dia_pessoas (usuario_id, pessoa)
select u.id, 'marilia' from usuarios u
where u.nome ilike 'mar_lia%' and coalesce(u.ativo, true)
  and not exists (select 1 from meu_dia_pessoas where pessoa = 'marilia')
limit 1
on conflict (usuario_id) do nothing;
