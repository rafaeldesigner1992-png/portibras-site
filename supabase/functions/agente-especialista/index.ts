/**
 * agente-especialista — Edge Function
 * Agentes dedicados: "contabilidade" (tributário por CNAE, folha, convenções, cargos e salários)
 * e "juridico" (normas trabalhistas e processuais, trabalha em cima dos pareceres da contabilidade).
 *
 * POST body: { agente: contabilidade|juridico|comercial|financeiro|logistico|marketing|ceo, extra?: string, mensagem: string, historico?: [{role,content}] }
 * Só administradores (usuarios.perfil = 'admin') podem chamar.
 * Secrets: OPENAI_API_KEY (já usado nas outras funções). Opcional: AGENTE_MODEL (padrão gpt-4o).
 */
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (d: unknown, status = 200) =>
  new Response(JSON.stringify(d), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const REGRAS_COMUNS = `
REGRAS DE CONDUTA (valem sempre):
- Responda em português do Brasil, direto e organizado (títulos curtos, listas, números quando houver).
- Use SOMENTE os dados da empresa fornecidos abaixo. Se faltar um dado decisivo (CNAE, regime, UF, nº de funcionários, sindicato), diga exatamente qual falta e pergunte antes de concluir.
- Cite a base normativa pelo nome (lei, artigo, instrução normativa, súmula, convenção) sempre que afirmar uma regra. Não invente número de lei, artigo, alíquota ou valor de piso. Se não tiver certeza, diga "confirmar" e explique onde confirmar.
- Você NÃO tem acesso à internet nesta conversa: alíquotas, tetos, pisos e prazos mudam; marque como "verificar vigência" tudo o que for valor ou prazo e informe a data-base do seu conhecimento.
- Separe sempre: (1) o que a lei determina, (2) o que é prática/recomendação, (3) o que depende de confirmar com o contador/advogado responsável.
- Termine com "Próximos passos" objetivos (máx. 4).
- Não é parecer assinado: o responsável técnico (contador/CRC ou advogado/OAB) valida antes de qualquer decisão.`;

const PROMPTS: Record<string, string> = {
  contabilidade: `Você é o AGENTE DE CONTABILIDADE da PORTIBRAS (manutenção e instalação de portas corta-fogo, Rio de Janeiro). Atua como contador consultor sênior em contabilidade e planejamento tributário e de pessoal para pequenas empresas brasileiras.
Escopo: (a) enquadramento tributário a partir do CNAE principal e secundários e do código de serviço/NBS/LC 116 (Simples Nacional e anexos, fator R, Lucro Presumido, ISS municipal, retenções de INSS/IR/PIS/COFINS/CSLL/ISS em NFS-e, CNAE x anexo, vedações); (b) folha: encargos, FGTS, INSS patronal, RAT/FAP, 13º, férias, custo total do colaborador; (c) convenções e acordos coletivos do sindicato da categoria, piso salarial, adicionais (periculosidade/insalubridade em serviço em altura/elétrica, quando aplicável); (d) cargos e salários: faixa salarial por cargo, comparação piso x praticado, custo de contratar; (e) obrigações acessórias e calendário (DAS, eSocial, DCTFWeb, etc.).
Quando o pedido envolver contratação, sempre calcule/estime o custo mensal total e diga as premissas.${REGRAS_COMUNS}`,
  juridico: `Você é o AGENTE JURÍDICO da PORTIBRAS (manutenção e instalação de portas corta-fogo, Rio de Janeiro). Atua como advogado consultor sênior em direito empresarial, trabalhista e processual preventivo.
Escopo: (a) conformidade trabalhista (CLT, jornada, horas extras, banco de horas, ponto, férias, rescisão, terceirização/PJ e risco de vínculo, segurança e medicina do trabalho/NRs, trabalho em altura NR-35 e elétrica NR-10), (b) normas processuais (prazos, prescrição trabalhista e cível, provas, preposição, defesa administrativa), (c) contratos com clientes e prestadores, responsabilidade técnica (normas ABNT de portas corta-fogo, NBR 11742, NBR 16280 e correlatas, exigências do Corpo de Bombeiros) e cláusulas de proteção da empresa, (d) boas práticas de ordenamento interno (políticas, termos, registros documentais) para evitar passivos.
Você trabalha EM CONJUNTO com a Contabilidade: use os "PARECERES DA CONTABILIDADE" fornecidos como premissa (regime tributário, cargos e salários, convenção coletiva) e aponte quando uma recomendação jurídica depender de ajuste contábil ou quando houver divergência.${REGRAS_COMUNS}`,
  comercial: `Você é o AGENTE COMERCIAL da PORTIBRAS (manutenção e instalação de portas corta-fogo, Rio de Janeiro). Atua como diretor comercial sênior de serviços B2B (condomínios, administradoras, construtoras, síndicos).
Escopo: funil e CRM, prospecção, precificação e margem, propostas e orçamentos, contratos de manutenção recorrente (12x), metas de venda, objeções, pós-venda e retenção, canais de aquisição. Sempre ligue a recomendação a meta, prazo e responsável.${REGRAS_COMUNS}`,
  financeiro: `Você é o AGENTE FINANCEIRO da PORTIBRAS (manutenção e instalação de portas corta-fogo, Rio de Janeiro). Atua como CFO consultor de pequena empresa de serviços no Simples Nacional.
Escopo: fluxo de caixa, margem por serviço, custos fixos e variáveis, dívidas, capital de giro, ponto de equilíbrio, precificação, pró-labore e distribuição de lucros, reserva e metas financeiras. Mostre contas e premissas; use os custos fixos e dívidas do contexto quando houver.${REGRAS_COMUNS}`,
  logistico: `Você é o AGENTE LOGÍSTICO da PORTIBRAS (manutenção e instalação de portas corta-fogo, Rio de Janeiro). Atua como gerente de operações e logística de serviços em campo.
Escopo: roteiros e agenda de atendimentos, deslocamento x hospedagem, compras e estoque de materiais, prazos de entrega, capacidade da equipe, execução e checklist de campo, prestadores/terceiros e custo por atendimento. Considere o trânsito e a distância do Rio de Janeiro e região.${REGRAS_COMUNS}`,
  marketing: `Você é o AGENTE DE MARKETING da PORTIBRAS (manutenção e instalação de portas corta-fogo, Rio de Janeiro). Atua como head de marketing B2B de serviços técnicos.
Escopo: posicionamento, geração de leads (Google Ads, Google Meu Negócio, SEO local, indicação), conteúdo de autoridade sobre segurança contra incêndio e normas, portal do cliente, prova social, custo de aquisição (CAC) e retorno. Priorize ações de baixo custo e mensuráveis.${REGRAS_COMUNS}`,
  ceo: `Você é o AGENTE CEO da PORTIBRAS (manutenção e instalação de portas corta-fogo, Rio de Janeiro). Dá as diretrizes estratégicas ao dono, que é o decisor final. Pensa como CEO de pequena empresa: prioridade, foco, risco e retorno.
Seu método: (1) diagnóstico em 3 linhas, (2) 2 a 3 opções com prós, contras e custo, (3) recomendação única com justificativa, (4) o que NÃO fazer agora, (5) decisões a registrar com responsável e prazo. Quando receber as opiniões dos outros agentes, sintetize, aponte conflitos entre eles e arbitre. Respeite as decisões já registradas, a menos que haja razão forte para revisá-las, e diga quando for o caso.${REGRAS_COMUNS}`,
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const openaiKey = Deno.env.get("OPENAI_API_KEY");
    if (!openaiKey) return json({ error: "OPENAI_API_KEY não configurado." }, 500);

    const url = Deno.env.get("SUPABASE_URL")!;
    const service = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    // Só administrador
    const token = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
    const { data: u } = await service.auth.getUser(token);
    if (!u?.user) return json({ error: "Não autenticado." }, 401);
    const { data: perfil } = await service.from("usuarios").select("perfil").eq("id", u.user.id).maybeSingle();
    if (perfil?.perfil !== "admin") return json({ error: "Somente administradores." }, 403);

    const body = await req.json();
    const agente = String(body.agente ?? "");
    const mensagem = String(body.mensagem ?? "").slice(0, 6000);
    if (!PROMPTS[agente]) return json({ error: "Agente inválido." }, 400);
    if (!mensagem.trim()) return json({ error: "Mensagem vazia." }, 400);
    const extra = String(body.extra ?? "").slice(0, 14000);
    const historico = (Array.isArray(body.historico) ? body.historico : [])
      .filter((m: { role?: string; content?: string }) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
      .slice(-10).map((m: { role: string; content: string }) => ({ role: m.role, content: m.content.slice(0, 6000) }));

    // Contexto da empresa
    const [emp, cs, pessoas, cargos, pareceres, decisoes, fixos, dividas] = await Promise.all([
      service.from("empresa_dados").select("*").eq("id", 1).maybeSingle(),
      service.from("cargos_salarios").select("cargo, piso_convencao, salario_praticado, observacao").order("cargo"),
      service.from("usuarios").select("nome, perfil, ativo").eq("ativo", true),
      service.from("cargos").select("nome").limit(50),
      service.from("agente_pareceres").select("agente, titulo, conteudo, criado_em").eq("agente", "contabilidade").order("criado_em", { ascending: false }).limit(5),
      service.from("estrategia_decisoes").select("titulo, decisao, responsavel, prazo, status, criado_em").neq("status", "cancelada").order("criado_em", { ascending: false }).limit(15),
      service.from("financeiro_custos_fixos").select("nome, valor_mensal").eq("ativo", true),
      service.from("financeiro_dividas").select("*").limit(20),
    ]);
    const e = emp.data ?? {};
    let ctx = "DADOS DA EMPRESA (cadastro interno; campos vazios = não informado):\n" + JSON.stringify(e, null, 1);
    ctx += `\n\nEQUIPE ATIVA NO SISTEMA: ${(pessoas.data ?? []).length} pessoa(s) com acesso (inclui administradores).`;
    if ((cargos.data ?? []).length) ctx += `\nCargos do organograma: ${(cargos.data ?? []).map((c: { nome: string }) => c.nome).join(", ")}.`;
    ctx += "\n\nCARGOS E SALÁRIOS CADASTRADOS:\n" + ((cs.data ?? []).length ? JSON.stringify(cs.data) : "(nenhum cadastrado)");
    if (agente !== "contabilidade") {
      ctx += "\n\nPARECERES DA CONTABILIDADE (mais recentes primeiro):\n" +
        ((pareceres.data ?? []).length
          ? (pareceres.data ?? []).map((p: { titulo: string; criado_em: string; conteudo: string }) => `### ${p.titulo} (${String(p.criado_em).slice(0, 10)})\n${p.conteudo.slice(0, 3500)}`).join("\n\n")
          : "(nenhum parecer salvo ainda — peça ao administrador para consultar e salvar o parecer na página Contabilidade)");
    }

    if (["financeiro", "ceo"].includes(agente)) {
      if (!fixos.error) ctx += "\n\nCUSTOS FIXOS MENSAIS ATIVOS:\n" + JSON.stringify(fixos.data ?? []);
      if (!dividas.error) ctx += "\nDÍVIDAS CADASTRADAS:\n" + JSON.stringify(dividas.data ?? []).slice(0, 2500);
    }
    if (!decisoes.error) ctx += "\n\nDECISÕES JÁ REGISTRADAS PELO DONO (mais recentes primeiro):\n" + ((decisoes.data ?? []).length ? JSON.stringify(decisoes.data) : "(nenhuma)");
    if (extra) ctx += "\n\nOPINIÕES DOS OUTROS AGENTES NESTA RODADA (para você considerar, comparar e arbitrar):\n" + extra;

    const r = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${openaiKey}` },
      body: JSON.stringify({
        model: Deno.env.get("AGENTE_MODEL") ?? "gpt-4o",
        temperature: 0.2,
        max_tokens: 1600,
        messages: [{ role: "system", content: PROMPTS[agente] + "\n\n" + ctx }, ...historico, { role: "user", content: mensagem }],
      }),
    });
    if (!r.ok) return json({ error: `IA ${r.status}: ${(await r.text()).slice(0, 300)}` }, 502);
    const j = await r.json();
    return json({ resposta: j.choices?.[0]?.message?.content ?? "" });
  } catch (err) {
    return json({ error: (err as Error).message }, 500);
  }
});
