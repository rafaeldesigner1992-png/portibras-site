-- Grande implantação: quadro de etapas, tarefas e portas de passagem (aba em Versões e melhorias).
-- Supabase → SQL Editor → New query → colar tudo → Run. Pode rodar de novo sem duplicar.
-- As datas partem da semana 1 = segunda 28/12/2026 e podem ser editadas na própria aba.

create table if not exists public.implantacao_etapas (
  id text primary key,
  ordem integer not null default 0,
  titulo text not null,
  resumo text,
  inicio date not null,
  fim date not null,
  depende_ids text[] not null default '{}',
  cor text not null default 'violet',
  criado_em timestamptz not null default now()
);

create table if not exists public.implantacao_itens (
  id uuid primary key default gen_random_uuid(),
  etapa_id text not null references public.implantacao_etapas(id) on delete cascade,
  ordem integer not null default 0,
  tipo text not null default 'tarefa' check (tipo in ('tarefa','porta')),
  titulo text not null,
  quem text not null default 'Claude',
  caminho text,
  prazo date,
  feito boolean not null default false,
  feito_em date,
  criado_em timestamptz not null default now()
);
create index if not exists implantacao_itens_etapa_idx on public.implantacao_itens (etapa_id, ordem);

alter table public.implantacao_etapas enable row level security;
alter table public.implantacao_itens enable row level security;
drop policy if exists "auth_implantacao_etapas" on public.implantacao_etapas;
create policy "auth_implantacao_etapas" on public.implantacao_etapas for all to authenticated using (true) with check (true);
drop policy if exists "auth_implantacao_itens" on public.implantacao_itens;
create policy "auth_implantacao_itens" on public.implantacao_itens for all to authenticated using (true) with check (true);

-- Etapas (sw = semana de início, ew = semana de fim; semana 1 começa em 28/12/2026)
insert into public.implantacao_etapas (id, ordem, titulo, resumo, inicio, fim, depende_ids, cor)
select v.id, v.ordem, v.titulo, v.resumo,
       date '2026-12-28' + (v.sw - 1) * 7,
       date '2026-12-28' + v.ew * 7 - 1,
       case when v.dep = '' then '{}'::text[] else string_to_array(v.dep, ',') end,
       v.cor
  from (values
    ('s0', 1, 'Sprint 0 · Pedidos e fundação', 'Tudo o que tem fila de aprovação sai na semana 1: token do Google, verificação da Meta, conta Gmail, Clarity. É o que mais atrasa se ficar para depois.', 1, 1, '', 'violet'),
    ('s1', 2, 'Radar de novos clientes e funil de contato', 'Lista priorizada de prédios (Receita Federal) vira funil de e-mail com lembretes, pré-triagem e descadastro.', 1, 4, 's0', 'sky'),
    ('s2', 3, 'Caixa de entrada (Gmail, vendas@ e outros e-mails)', 'E-mails da empresa lidos e respondidos pelo painel; pedido de orçamento vira card já ligado ao cliente.', 2, 5, 's1', 'emerald'),
    ('s3', 4, 'WhatsApp dentro do painel', 'API oficial da Meta ligada ao painel: o comercial atende só por ele.', 2, 7, 's0', 'teal'),
    ('s4', 5, 'Robôs de atendimento (SDR)', 'Do rascunho aprovado com 1 clique até respostas automáticas por categoria e lead qualificado entregue pronto.', 5, 12, 's2,s3', 'indigo'),
    ('s5', 6, 'Marketing autônomo (anúncios)', 'Analista de anúncios em 4 fases: fundação, leitura, ações com aprovação e autonomia limitada.', 1, 14, 's0', 'amber'),
    ('s6', 7, 'Agentes de decisão C-level', 'Relatório toda sexta, a cada 15 e a cada 30 dias para Rafael e Marília: Comercial, Financeiro, Logística, Pessoas e TI.', 2, 6, 's1', 'rose'),
    ('s7', 8, 'Zona de TI', 'Fila única de solicitações, suporte às equipes externas e quadro de versões.', 1, 3, '', 'orange')
  ) as v(id, ordem, titulo, resumo, sw, ew, dep, cor)
on conflict (id) do nothing;

-- Tarefas e portas (w = semana do prazo; o prazo cai no sábado da semana)
insert into public.implantacao_itens (etapa_id, ordem, tipo, titulo, quem, caminho, prazo)
select v.e, v.o, v.t, v.ti, v.q, v.c, date '2026-12-28' + ((v.w - 1) * 7 + 5)
  from (values
    -- s0
    ('s0', 1, 'tarefa', 'Rodar no Supabase os SQLs pendentes (melhorias, peso por município)', 'Rafael', 'Supabase → SQL Editor → New query → colar → Run', 1),
    ('s0', 2, 'tarefa', 'Clicar em "Atualizar cliente ideal do robô"', 'Rafael', 'Painel → Hunter → Novos clientes → botão no topo', 1),
    ('s0', 3, 'tarefa', 'Republicar a função radar-robo', 'Rafael', 'Supabase → Edge Functions → radar-robo → Code → colar → Deploy', 1),
    ('s0', 4, 'tarefa', 'Criar a conta Gmail do funil e ligar a verificação em duas etapas', 'Rafael', 'accounts.google.com → Criar conta; depois Conta Google → Segurança', 1),
    ('s0', 5, 'tarefa', 'Pedir o token de desenvolvedor do Google Ads (conta gerente)', 'Rafael', 'O Google mudou esse pedido para o Google Cloud Console; o Claude passa o caminho exato na hora', 1),
    ('s0', 6, 'tarefa', 'Iniciar a verificação do negócio na Meta e criar o app de anúncios', 'Rafael', 'O Claude passa o caminho exato na hora (Meta Business Suite)', 1),
    ('s0', 7, 'tarefa', 'Definir o número exclusivo do WhatsApp e o teto diário de anúncios', 'Rafael', 'Decisão sua, é só responder no chat', 1),
    ('s0', 8, 'tarefa', 'Instalar o Microsoft Clarity (mapa de calor) no site', 'Claude', 'Você só cria a conta gratuita em clarity.microsoft.com', 1),
    ('s0', 9, 'tarefa', 'Responder: outras contas de e-mail, conta gerente Google/Meta e GA4 do site', 'Rafael', 'Resposta no chat', 1),
    ('s0', 10, 'porta', 'Todos os pedidos enviados (token Google, Meta, Gmail, Clarity)', 'Rafael', null, 1),
    -- s1
    ('s1', 1, 'tarefa', 'Conferir o painel "A região pesa no cliente ideal?" e mandar os 4 números do diagnóstico de zonas', 'Rafael', 'Painel → Hunter → Novos clientes', 1),
    ('s1', 2, 'tarefa', 'Construir o funil (etapas, registro de contatos, lista "não contatar")', 'Claude', null, 2),
    ('s1', 3, 'tarefa', 'Construir a página de pré-triagem (3 perguntas) e a de descadastro', 'Claude', null, 2),
    ('s1', 4, 'tarefa', 'Validar o texto do e-mail e a política de privacidade com o jurídico', 'Rafael', 'Envie o texto ao advogado', 3),
    ('s1', 5, 'tarefa', 'Instalar o Apps Script de envio na conta Gmail do funil', 'Rafael', 'script.google.com → Novo projeto → colar o código (o Claude entrega pronto)', 3),
    ('s1', 6, 'tarefa', 'Aquecimento: 10, 20 e depois 30 e-mails por dia (teto 60)', 'Claude', null, 4),
    ('s1', 7, 'tarefa', 'Robô investigador de administradoras (só canais de empresa)', 'Claude', null, 4),
    ('s1', 8, 'porta', '300 envios feitos, taxa de resposta medida e nenhuma reclamação de spam', 'Claude', null, 4),
    -- s2
    ('s2', 1, 'tarefa', 'Criar tabelas e função de recebimento dos e-mails', 'Claude', null, 2),
    ('s2', 2, 'tarefa', 'Instalar o Apps Script de leitura em cada conta Gmail', 'Rafael', 'script.google.com → Novo projeto (uma vez por conta)', 3),
    ('s2', 3, 'tarefa', 'Página Atendimento (e-mail), ligação ao cliente e regras de criação de card', 'Claude', null, 4),
    ('s2', 4, 'tarefa', 'Responder e-mail pelo card', 'Claude', null, 4),
    ('s2', 5, 'tarefa', 'Mover o DNS para a Cloudflare e encaminhar o vendas@ para um Gmail', 'Rafael', 'O Claude guia passo a passo, com o site no ar o tempo todo', 4),
    ('s2', 6, 'tarefa', 'Ligar as demais contas de e-mail', 'Rafael', null, 5),
    ('s2', 7, 'porta', '1 semana sem e-mail perdido e respostas saindo só pelo painel', 'Rafael', null, 5),
    -- s3
    ('s3', 1, 'tarefa', 'Concluir a verificação do negócio na Meta (aguardar aprovação)', 'Externo', null, 4),
    ('s3', 2, 'tarefa', 'Função de recebimento e tabelas de conversas', 'Claude', null, 3),
    ('s3', 3, 'tarefa', 'Tela de atendimento do WhatsApp (contador de 24 h, assumir e devolver ao robô)', 'Claude', null, 5),
    ('s3', 4, 'tarefa', 'Cadastrar os modelos de mensagem na Meta (boas-vindas, orçamento, agendamento)', 'Rafael', 'O Claude passa o caminho exato na hora', 5),
    ('s3', 5, 'tarefa', 'Rodar em paralelo com o WhatsApp atual do comercial', 'Rafael', null, 6),
    ('s3', 6, 'porta', '1 semana com o comercial atendendo só pelo painel', 'Rafael', null, 7),
    -- s4
    ('s4', 1, 'tarefa', 'Montar o questionário de qualificação no painel (o Claude propõe, você aprova)', 'Rafael', null, 5),
    ('s4', 2, 'tarefa', 'Base aprovada: perguntas frequentes dos clientes e roteiros de venda', 'Rafael', 'Mande as perguntas que mais se repetem', 6),
    ('s4', 3, 'tarefa', 'Robô em modo rascunho (WhatsApp e e-mail)', 'Claude', null, 7),
    ('s4', 4, 'tarefa', 'Aprovar ou corrigir os rascunhos com 1 clique', 'Rafael', null, 9),
    ('s4', 5, 'tarefa', 'Liberar a 1ª categoria automática: status e prazo de serviço', 'Claude', null, 9),
    ('s4', 6, 'tarefa', 'Liberar a 2ª e a 3ª: horários e dúvidas frequentes', 'Claude', null, 10),
    ('s4', 7, 'tarefa', 'Qualificação completa com entrega do lead pronto ao humano', 'Claude', null, 11),
    ('s4', 8, 'porta', '3 categorias automáticas por 2 semanas sem erro grave', 'Rafael', null, 12),
    -- s5
    ('s5', 1, 'tarefa', 'F0 · Conferir conversões atuais e criar "lead qualificado" e "venda"', 'Claude', null, 2),
    ('s5', 2, 'tarefa', 'F0 · Gravar UTM e gclid (origem) em cada lead', 'Claude', null, 2),
    ('s5', 3, 'porta', 'F0 · 100% dos leads com origem registrada por 1 semana', 'Claude', null, 3),
    ('s5', 4, 'tarefa', 'F1 · Ligar métricas do Google Ads, Meta, GA4 e Search Console', 'Claude', null, 3),
    ('s5', 5, 'tarefa', 'F1 · Analista diário: diagnóstico, alertas e histórico', 'Claude', null, 4),
    ('s5', 6, 'tarefa', 'F1 · Aprovação do token do Google e do app da Meta', 'Externo', null, 5),
    ('s5', 7, 'porta', 'F1 · Relatório diário sem falha por 7 dias', 'Claude', null, 5),
    ('s5', 8, 'tarefa', 'F2 · Fila de ações com botão aprovar', 'Claude', null, 6),
    ('s5', 9, 'tarefa', 'F2 · Devolver lead qualificado e venda ao Google e à Meta', 'Claude', null, 7),
    ('s5', 10, 'tarefa', 'F2 · Aprovar as ações sugeridas pelo analista', 'Rafael', null, 10),
    ('s5', 11, 'tarefa', 'F2 · Radar de concorrentes pelas bibliotecas públicas', 'Claude', null, 9),
    ('s5', 12, 'porta', 'F2 · 80% das sugestões aprovadas e 4 semanas sem ação que quebre regra', 'Rafael', null, 10),
    ('s5', 13, 'tarefa', 'F3 · Definir com você as faixas de autonomia (lance, pausa, criativo)', 'Rafael', null, 11),
    ('s5', 14, 'tarefa', 'F3 · Ativar autonomia limitada e criativos novos de briefing aprovado', 'Claude', null, 12),
    ('s5', 15, 'tarefa', 'F3 · TikTok e YouTube Ads (verificar API e acesso)', 'Claude', null, 13),
    ('s5', 16, 'porta', 'F3 · Custo por lead qualificado abaixo da linha de base e revisão mensal feita', 'Rafael', null, 14),
    -- s6
    ('s6', 1, 'tarefa', 'Página Agentes e tabela de relatórios', 'Claude', null, 2),
    ('s6', 2, 'tarefa', 'Definir com a Marília as metas do mês (receita, leads, vendas)', 'Rafael', 'Conversa de vocês dois; me mande os números', 3),
    ('s6', 3, 'tarefa', 'Agente Comercial e Marketing (relatório de sexta)', 'Claude', null, 3),
    ('s6', 4, 'tarefa', 'Agente Financeiro (confirmar as fontes oficiais: Receita, Banco Central, legislação)', 'Claude', null, 4),
    ('s6', 5, 'tarefa', 'Agente de Logística e Operações', 'Claude', null, 5),
    ('s6', 6, 'tarefa', 'Agentes Pessoas e Jurídico e TI; agendar sexta, quinzenal e mensal', 'Claude', null, 5),
    ('s6', 7, 'porta', '4 sextas seguidas com relatório entregue até as 18h', 'Rafael', null, 6),
    -- s7
    ('s7', 1, 'tarefa', 'Página Zona de TI com fila de solicitações', 'Claude', null, 2),
    ('s7', 2, 'tarefa', 'Ligar o "Abrir ticket" do painel e do app de campo à fila', 'Claude', null, 2),
    ('s7', 3, 'tarefa', 'Respostas padrão de suporte às equipes externas', 'Claude', null, 3),
    ('s7', 4, 'tarefa', 'Roteiro de primeiro acesso e checklist de treinamento por cargo', 'Claude', null, 3),
    ('s7', 5, 'porta', 'Solicitações classificadas em 24 h por 1 semana', 'Rafael', null, 3)
  ) as v(e, o, t, ti, q, c, w)
 where not exists (select 1 from public.implantacao_itens i where i.etapa_id = v.e and i.titulo = v.ti);
