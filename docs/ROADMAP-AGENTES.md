# Agentes da PORTIBRAS — plano das próximas etapas

Base já pronta: Agente de Logística v1 (lê o PDF do orçamento, plano de entrega em dias úteis, compras, tarefas, ordem de compra com boleto/NF). Sincronização com o Conta Azul já existe (vendas, contas a receber, contas a pagar, NFS-e, contratos, saldos). E-mail via Resend já existe (portal).

## Princípio de arquitetura
- **Os números vêm do código (SQL), nunca da IA.** O Claude só redige o texto e sugere o plano a partir de números já calculados. Evita "alucinar" valor, data ou cliente.
- **Uma base comum para os 3 agentes:** agendador (Vercel Cron) + tabela `agente_eventos` (o que cada agente viu/fez) + montador de e-mail (um só) + mesma tela de configuração. Cada agente é um módulo.
- **Agentes:** Logística (inclui o fiscal de prazos, mesma estrutura, rotinas separadas), Financeiro, Comercial. Toda sexta, um **e-mail consolidado** monta as 3 seções.
- **Tudo com aprovação humana** quando mexe em dado (pré-agendamento, plano de compra). E-mail de alerta é automático.

## Etapa A — Fechar o Agente de Logística (depois que você rodar SQL e colocar as chaves)
1. Testar o PDF real e ajustar o extrator.
2. Calibrar os tempos médios com a planilha de execução (preciso do arquivo/link).
3. Texto da previsão no portal do cliente (após sua aprovação): Neon `andamento_portal` + coluna de detalhe, home e Serviços.
4. Google Maps: sugestão de clientes próximos por zona (Norte/Sul/Oeste/Centro) para encaixar serviço de até 2 h, e pré-agendamento para você aprovar. Precisa de chave do Google Maps (Distance Matrix/Geocoding).

## Etapa B — Fiscal de prazos (Logística)
**Rotina diária (dia útil, ~8h), um e-mail agrupado por cliente:**
- Sinal: pega o vencimento do 1º boleto no Conta Azul. Quando consta como pago, grava `data_sinal` automaticamente (boleto compensa em D+1). Se ainda não consta pago, não conta prazo.
- D+1 do sinal: pergunta "já fez a compra deste cliente?". Repete todo dia até você marcar como comprado no card; vários clientes pendentes vão no mesmo e-mail.
- Compra registrada (com NF/boleto ou pagamento à vista): reinicia a contagem de 15 dias úteis, recalcula chegada, janela e prazo final.
- Prazo máximo: cada pedido tem um prazo máximo (campo novo, editável; padrão a definir). Semáforo: verde, amarelo (folga ≤ 3 dias úteis), vermelho (vai estourar em X dias). Amarelo/vermelho entram no topo do e-mail: "vamos estourar o prazo em X dias, efetue a compra".
- Atrasos de fornecedor: previsão de entrega vencida sem recebimento vira alerta.
**Tarefas técnicas:** colunas `prazo_maximo`, `comprado_em`, `ultimo_lembrete`; função de recálculo; `api/agente-prazos.ts` + cron diário; Resend; sincronização do Conta Azul antes da rodada.

## Etapa C — Boleto e nota fiscal
- **Dois tipos:** (1) do cliente: boleto de venda + NFS-e emitidos no Conta Azul; (2) da compra: boleto/NF do fornecedor (contas a pagar).
- **Automático (se a API permitir):** o sync já traz os dados (valor, vencimento, status, número da NFS-e). O que **não confirmei** é baixar o arquivo PDF do boleto/NF pela API do Conta Azul. Fazer um teste de 1 hora antes de prometer.
- **Plano B manual (já funciona):** você, a Marília ou qualquer colaborador anexa no card (já existe). O agente financeiro lê os **dados** (valor, vencimento) mesmo sem PDF, pelo sync.
- Ligação cobrança ↔ pedido: por CNPJ (coluna nova nos pedidos) com `clientes.ca_cliente_id`.

## Etapa D — Agente Financeiro
- **Segunda-feira:** boletos emitidos no mês, ticket médio, dias/semanas em que mais recebemos, a receber × a pagar, saldos, plano financeiro da semana: vencimentos, compras necessárias, quanto de venda falta para a meta.
- **Diário (leve):** vencimentos de hoje/amanhã, boletos vencidos sem baixa, NFs pendentes.
- Dados: `ca_cobrancas`, `ca_contas_pagar`, `ca_saldos`, `ca_nfse`, `ca_vendas`, metas já existentes no painel.
- A parte de "plano" é a IA recebendo os números calculados e propondo ações; você aprova.

## Etapa E — Agente Comercial
- **Segunda:** foco da semana de vendas (leads por etapa, propostas paradas, renovações pendentes, meta financeira vinda do agente Financeiro).
- **Sexta:** feedback do que aconteceu e do que faltou.
- Dados: CRM, propostas, renovações, fluxo dos cards. Pode enviar também a cada vendedor o que é dele.

## Etapa F — E-mail consolidado de sexta
Um e-mail só, três seções: boletos (quantos, médias, ticket médio, quem foi cobrado), vendas (fechados, perdidos), logística (entregues, atrasados, compras feitas, prazos em risco). Cron na sexta à tarde; guardado em `agente_relatorios` para histórico no painel.

## Decisões que preciso de você (quando voltar)
1. Prazo máximo do serviço: quantos dias úteis após o sinal (e se varia por tipo de pedido).
2. Destinatários dos e-mails (só você? Marília? vendedores no comercial?) e horário de envio.
3. Chave do Google Maps (etapa A) e confirmação do plano do Vercel (cron diário em plano gratuito, mais frequente exige plano pago).
4. Planilha de execução (tempos).

## Riscos e limites
- Conta Azul: token precisa estar válido; rodar o sync antes de cada rodada.
- Pagamento do sinal só é detectado automaticamente se o boleto for baixado no Conta Azul; sem baixa, o agente pergunta no e-mail.
- Entrega de e-mail depende do domínio verificado no Resend.
- Custo de IA: centavos por relatório/PDF; sem custo extra para os cálculos.

## Renovações automáticas (Conta Azul) — entra nos relatórios dos agentes
- Fonte: `crm_renovacoes` (origem `conta_azul` ou certificado da Logística). Vencimento = venda faturada + 6 meses.
- Indicadores prontos para os relatórios: renovações **vencidas** (em aberto e `vence_em < hoje`), a vencer em 30 dias, contatadas, renovadas e perdidas; valor potencial = última venda faturada do cliente.
- Agente comercial (segunda): lista dos vencidos há mais tempo + próximos 30 dias. Sexta: quantas foram contatadas/renovadas na semana.

## Inteligência de atendimento (planilha Master Serviços)
- Importado em `atendimento_metricas` (1 linha por atendimento: itens, inviáveis, minutos) e `atendimento_tempos_tipo` (mediana/média por tipo de serviço). Migration `20261217_inteligencia_atendimento.sql`.
- Aparece no Dashboard (cartão), na Logística (painel recolhível) e em Metas & KPIs.
- Calibra o agente de logística (`logistica_tempos_servico`, origem `planilha`).
- Próximos: reimportar a planilha periodicamente (hoje é carga manual); cruzar tempo × cliente/bairro para o pré-agendamento por zona; relatório semanal do agente com tendência de min/porta e taxa de inviabilidade.
- Limites dos dados: Hora_Termino quase sempre vazia e técnico em branco; por isso o tempo vem das fotos antes/depois. Manutenção por porta sai muito curta (~2 min) porque o registro é feito no ritmo do trabalho.
