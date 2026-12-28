-- Página "Versões e melhorias": lista de próximas melhorias (editável pelo administrador).
-- Supabase → SQL Editor → New query → cole tudo → Run. Pode rodar de novo sem duplicar.
CREATE TABLE IF NOT EXISTS public.melhorias_roadmap (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  titulo text NOT NULL,
  detalhe text,
  setor text NOT NULL DEFAULT 'geral',
  status text NOT NULL DEFAULT 'planejado' CHECK (status IN ('ideia','planejado','andamento','concluido')),
  prioridade text NOT NULL DEFAULT 'media' CHECK (prioridade IN ('alta','media','baixa')),
  versao_entregue integer,
  ordem integer NOT NULL DEFAULT 0,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.melhorias_roadmap ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_melhorias_roadmap" ON public.melhorias_roadmap;
CREATE POLICY "auth_melhorias_roadmap" ON public.melhorias_roadmap FOR ALL TO authenticated USING (true) WITH CHECK (true);

INSERT INTO public.melhorias_roadmap (titulo, detalhe, setor, status, prioridade, ordem)
SELECT v.titulo, v.detalhe, v.setor, v.status, v.prioridade, v.ordem FROM (VALUES
 ('Marketing automático e sazonal (máquina autônoma)', 'Ciclo completo: calendário anual derivado das metas (meses de decisão do síndico: jan–mar e out–dez), conteúdo semanal com aprovação, captação com origem do lead, nutrição automática e medição por canal. Verba sugerida: R$ 2.000/mês (R$ 24.000/ano). Mudança de verba só com ok do administrador.', 'marketing', 'planejado', 'alta', 1),
 ('Marketing · Fase 1: base de dados', 'Sincronizar Google Ads (Windsor) e gravar a origem (canal/campanha) de cada lead no CRM.', 'marketing', 'planejado', 'alta', 2),
 ('Marketing · Fase 2: calendário anual e painel de funil', 'Meta de contatos e contratos dividida por mês, com peso nos meses de decisão; funil na página Marketing.', 'marketing', 'ideia', 'alta', 3),
 ('Marketing · Fase 3: motor semanal de conteúdo', 'Roteiro, legenda e arte por tema do calendário, agendados na Metricool, com aprovação em um clique.', 'marketing', 'ideia', 'media', 4),
 ('Marketing · Fase 4: nutrição automática', 'Resposta imediata no WhatsApp, lembretes de orçamento parado, oferta de manutenção parcelada para avulsos recorrentes e régua de renovação de garantia (6 meses).', 'marketing', 'ideia', 'media', 5),
 ('Marketing · Fase 5: prospecção ativa pelo Hunter', 'Listas de síndicos e administradoras por região, seguindo a densidade mínima de rota.', 'marketing', 'ideia', 'media', 6),
 ('Definir domínio do site: portibras.com.br ou rfire.com.br', 'O canonical e o schema do index.html apontam para rfire.com.br. Definir antes de investir em anúncios.', 'marketing', 'planejado', 'alta', 7),
 ('Rodar as migrações SQL pendentes', '20270108, 20270110, 20270113, 20270114, 20270115, 20270116 e 20270117 (e as mais antigas, se ainda não rodaram). Republicar a função drive-backup-relatorio (Verify JWT desligado).', 'sistema', 'planejado', 'alta', 8),
 ('Rotacionar o secret do Google OAuth exposto', 'Segurança: gerar novo secret no Google Cloud e atualizar no Supabase.', 'sistema', 'planejado', 'alta', 9),
 ('Responsável técnico e ART do CREA-RJ nos relatórios', 'Informar nome e número do engenheiro responsável; incluir no DTS. Maior ganho de credibilidade.', 'campo', 'ideia', 'alta', 10),
 ('Página pública /verificar + QR no PDF', 'Cliente confere a autenticidade do relatório pelo selo SHA-256. Decidir como exibir o nome do cliente (LGPD).', 'campo', 'ideia', 'media', 11),
 ('Assinatura digital ICP-Brasil nos relatórios', 'Carimbo de tempo e assinatura válida juridicamente.', 'campo', 'ideia', 'baixa', 12),
 ('Velocidade: divisão de código e imagens em WebP', 'Teste local foi de 56 para 70 de 100 e carregamento 2x mais rápido. Testar CRM, Logística e Financeiro logado depois.', 'sistema', 'planejado', 'media', 13),
 ('Trocar "NBR 11.742:2018" por 2026 na Logística', 'Textos de garantia e manual de boas práticas, e a cláusula 5.1.5.1 da versão 2026.', 'logistica', 'planejado', 'media', 14),
 ('Emissão de Ordem de Serviço após o cliente fechar', 'Gerar a OS automaticamente a partir do pedido fechado.', 'logistica', 'ideia', 'media', 15),
 ('Layout moderno no DTE (laudo de execução)', 'Levar o novo padrão do relatório técnico (DTS) para o laudo de execução.', 'campo', 'ideia', 'media', 16),
 ('Conferência do Drive dos 36 clientes ativos', 'Primeiro só leitura; depois renomear pastas via função.', 'sistema', 'ideia', 'media', 17),
 ('Durabilidade por fabricante no Mapa do cliente', 'Comparar marcas de peças quando houver dados suficientes (exige o fabricante preenchido nos pedidos).', 'clientes', 'ideia', 'media', 18),
 ('Exclusão de agendamento só para admin, também no banco', 'Hoje a restrição é só na tela; reforçar com regra (RLS) no Supabase.', 'logistica', 'ideia', 'baixa', 19),
 ('Religar o BPO no CRM', 'Retomar quando chegar o alinhamento semanal.', 'comercial', 'ideia', 'baixa', 20),
 ('Revisão de advogado: /privacidade e termo de sigilo', 'Validar os textos jurídicos.', 'juridico', 'planejado', 'media', 21)
) AS v(titulo, detalhe, setor, status, prioridade, ordem)
WHERE NOT EXISTS (SELECT 1 FROM public.melhorias_roadmap);
