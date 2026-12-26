/**
 * relatorio-semanal — Edge Function
 * Toda segunda (pg_cron) cruza os dados do sistema com o que cada pessoa fez e gera com IA:
 *  • uma análise por setor (resumo, impacto de cada indicador na empresa e objetivos);
 *  • o desempenho e o feedback de cada colaborador, ligados ao objetivo anual da empresa.
 * Guarda em public.relatorios_semanais. Sem parâmetros: só gera se a semana ainda não tem relatório.
 * { "forcar": true } (somente administrador logado) refaz a semana.
 * Usa OPENAI_API_KEY (já configurado).
 */
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { ...CORS, "Content-Type": "application/json" } });
// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const RECEBIDO = ["RECEIVED", "PAID", "ACQUITTED", "RECEBIDO", "PAGO"];
const CANCELADO = ["CANCELED", "CANCELLED", "CANCELADO"];
const primeiro = (n: string) => (n ?? "").trim().toLowerCase().split(/\s+/)[0];

async function openai(key: string, system: string, user: string, maxTokens: number) {
  const r = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: "gpt-4o-mini", response_format: { type: "json_object" }, temperature: 0.3, max_tokens: maxTokens, messages: [{ role: "system", content: system }, { role: "user", content: user }] }),
  });
  if (!r.ok) throw new Error(`OpenAI ${r.status}`);
  const d = await r.json();
  return JSON.parse(d.choices?.[0]?.message?.content ?? "{}");
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const key = Deno.env.get("OPENAI_API_KEY");
    if (!key) return json({ error: "OPENAI_API_KEY não configurado." }, 500);
    const url = Deno.env.get("SUPABASE_URL")!;
    const sb = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    const body = await req.json().catch(() => ({}));
    const forcar = body?.forcar === true;

    // Refazer a semana: só administrador logado
    if (forcar) {
      const uc = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
      const { data: u } = await uc.auth.getUser();
      if (!u?.user) return json({ error: "Não autorizado." }, 401);
      const { data: p } = await sb.from("usuarios").select("perfil").eq("id", u.user.id).maybeSingle();
      if (p?.perfil !== "admin") return json({ error: "Somente administrador." }, 403);
    }

    // Semana do relatório = segunda-feira desta semana (fuso de Brasília)
    const agora = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
    const seg = new Date(agora); seg.setDate(seg.getDate() - ((seg.getDay() + 6) % 7));
    const semana = iso(seg);
    if (!forcar) {
      const { count } = await sb.from("relatorios_semanais").select("id", { count: "exact", head: true }).eq("semana", semana).eq("tipo", "empresa");
      if ((count ?? 0) > 0) return json({ ja_gerado: true, semana });
    }

    // ── Indicadores da empresa ───────────────────────────────────────────
    const mesIni = iso(new Date(agora.getFullYear(), agora.getMonth(), 1));
    const mesFim = iso(new Date(agora.getFullYear(), agora.getMonth() + 1, 1));
    const seisMeses = iso(new Date(agora.getTime() - 180 * 86400000));
    const hoje = iso(agora);

    const cobr: Row[] = [];
    for (let de = 0; de < 20000; de += 1000) {
      const { data, error } = await sb.from("ca_cobrancas").select("valor, valor_pago, status, tipo, vencimento, pago_em").not("vencimento", "is", null).range(de, de + 999);
      if (error) break; cobr.push(...(data ?? [])); if (!data || data.length < 1000) break;
    }
    const [clientes, leadsAb, fech6m, vendasMes, contas, contratos, metaC, pedidos, atend, mats, estrat, metas, membros, usuarios, cargos] = await Promise.all([
      sb.from("clientes").select("status"),
      sb.from("crm_leads").select("etapa").not("etapa", "in", '("fechado","perdido")'),
      sb.from("crm_leads").select("id").eq("etapa", "fechado").gte("data_fechamento", seisMeses),
      sb.from("ca_vendas").select("valor_total, status").gte("data_emissao", mesIni).lt("data_emissao", mesFim),
      sb.from("ca_contas_pagar").select("valor, status").gte("vencimento", mesIni).lt("vencimento", mesFim),
      sb.from("ca_contratos").select("status"),
      sb.from("metas_kpis").select("meta_valor").eq("indicador", "novos_contratos").maybeSingle(),
      sb.from("logistica_pedidos").select("etapa, arquivado").neq("etapa", "cancelado"),
      sb.from("atendimentos").select("status, data_agendada, responsaveis").neq("status", "Cancelado"),
      sb.from("logistica_materiais_comprar").select("id").eq("status", "Pendente"),
      sb.from("estrategia_empresa").select("*").order("atualizado_em", { ascending: false }).limit(1).maybeSingle(),
      sb.from("metas_kpis").select("*").limit(40),
      sb.from("equipe_membros").select("nome, funcao, missao, responsabilidades, obrigacoes, indicadores, usuario_id, tipo").eq("tipo", "pessoa"),
      sb.from("usuarios").select("id, nome, perfil, ativo, cargo_acesso_id"),
      sb.from("cargos_acesso").select("id, nome, visao"),
    ]);

    const st = (v: unknown) => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
    const faturadas = (vendasMes.data ?? []).filter((v) => /FATURAD/.test(st(v.status)) && !/CANCEL|ESTORN|DEVOLV/.test(st(v.status)));
    const abertas = cobr.filter((c) => (!c.tipo || ["receita", "income"].includes(c.tipo)) && !c.pago_em && !RECEBIDO.includes(String(c.status ?? "").toUpperCase()) && !CANCELADO.includes(String(c.status ?? "").toUpperCase()))
      .map((c) => ({ ab: Math.max(0, Number(c.valor || 0) - Number(c.valor_pago || 0)), v: String(c.vencimento).slice(0, 10) })).filter((c) => c.ab > 0);
    const leadsPorEtapa: Record<string, number> = {};
    (leadsAb.data ?? []).forEach((l) => { leadsPorEtapa[l.etapa] = (leadsPorEtapa[l.etapa] ?? 0) + 1; });
    const pedidosAbertos = (pedidos.data ?? []).filter((p) => !p.arquivado && p.etapa !== "concluido");
    const faturamento = faturadas.reduce((s, v) => s + Number(v.valor_total || 0), 0);

    const empresa = {
      comercial: { leads_abertos: (leadsAb.data ?? []).length, leads_por_etapa: leadsPorEtapa, fechados_6m: (fech6m.data ?? []).length,
        clientes_ativos: (clientes.data ?? []).filter((c) => c.status === "ativo").length, clientes_inativos: (clientes.data ?? []).filter((c) => c.status === "inativo").length,
        contratos_ativos: (contratos.data ?? []).filter((c) => ["ACTIVE", "ATIVO"].includes(String(c.status ?? "").trim().toUpperCase())).length, meta_contratos: Number(metaC.data?.meta_valor ?? 20) },
      logistica: { pedidos_em_aberto: pedidosAbertos.length, pedidos_em_execucao: pedidosAbertos.filter((p) => p.etapa === "em_execucao").length,
        atendimentos_programados: (atend.data ?? []).filter((a) => a.status === "Programado").length,
        atendimentos_atrasados: (atend.data ?? []).filter((a) => a.status === "Programado" && a.data_agendada && String(a.data_agendada).slice(0, 10) < hoje).length,
        materiais_pendentes: (mats.data ?? []).length },
      financeiro: { faturamento_mes: faturamento, vendas_faturadas_mes: faturadas.length,
        a_receber: abertas.filter((c) => c.v >= hoje).reduce((s, c) => s + c.ab, 0), em_atraso: abertas.filter((c) => c.v < hoje).reduce((s, c) => s + c.ab, 0), titulos_em_atraso: abertas.filter((c) => c.v < hoje).length,
        custos_mes: (contas.data ?? []).filter((d) => !CANCELADO.includes(String(d.status ?? "").toUpperCase())).reduce((s, d) => s + Number(d.valor || 0), 0) },
    };

    // ── O que cada pessoa fez (serviços/vistorias concluídos) ────────────
    const anoIni = `${agora.getFullYear()}-01-01`;
    const triIni = iso(new Date(agora.getFullYear(), Math.floor(agora.getMonth() / 3) * 3, 1));
    const semAnt = iso(new Date(seg.getTime() - 7 * 86400000));
    const [concl, avulsos] = await Promise.all([
      sb.from("atendimentos").select("responsaveis, data_agendada").eq("status", "Concluído").gte("data_agendada", anoIni),
      sb.from("servicos_campo").select("tecnico_nome, atendimento_id, resumo, data_servico").eq("status", "finalizado").gte("data_servico", anoIni),
    ]);
    const feitos: { nome: string; data: string; portas: number }[] = [];
    (concl.data ?? []).forEach((a) => ((a.responsaveis as string[] | null) ?? []).forEach((n) => feitos.push({ nome: n, data: String(a.data_agendada).slice(0, 10), portas: 0 })));
    (avulsos.data ?? []).forEach((s) => { if (s.tecnico_nome && !s.atendimento_id) feitos.push({ nome: s.tecnico_nome, data: String(s.data_servico).slice(0, 10), portas: Number(s.resumo?.portas ?? 0) }); });
    const atividade = (nome: string) => {
      const f = feitos.filter((x) => primeiro(x.nome) === primeiro(nome));
      const conta = (ini: string, fim?: string) => f.filter((x) => x.data >= ini && (!fim || x.data < fim)).length;
      return { concluidos_semana_passada: conta(semAnt, semana), concluidos_mes: conta(mesIni), concluidos_trimestre: conta(triIni), concluidos_ano: conta(anoIni), portas_ano: f.reduce((s, x) => s + x.portas, 0) };
    };

    const cargoPor = new Map((cargos.data ?? []).map((c) => [c.id, c]));
    const ativos = (usuarios.data ?? []).filter((u) => u.ativo !== false);
    const pessoas = ativos.map((u) => {
      const c = u.cargo_acesso_id ? cargoPor.get(u.cargo_acesso_id) : null;
      const visao = u.perfil === "admin" ? "direcao" : c?.visao ?? ({ vendedor: "comercial", financeiro: "financeiro", logistica: "logistica", tecnico: "logistica" } as Record<string, string>)[u.perfil] ?? "comercial";
      const m = (membros.data ?? []).find((x) => x.usuario_id === u.id) ?? (membros.data ?? []).find((x) => primeiro(x.nome) === primeiro(u.nome));
      return { id: u.id, nome: u.nome, cargo: u.perfil === "admin" ? "Administrador" : c?.nome ?? u.perfil, visao,
        ficha: m ? { funcao: m.funcao, missao: m.missao, obrigacoes: m.obrigacoes, indicadores: m.indicadores } : null, atividade: atividade(u.nome) };
    });

    const objetivoAnual = { estrategia: JSON.stringify(estrat.data ?? {}).slice(0, 4000), metas_kpis: JSON.stringify(metas.data ?? []).slice(0, 2500) };

    const BASE = `Você é o consultor de performance da PORTIBRAS (manutenção e instalação de portas corta-fogo, Rio de Janeiro; empresa pequena). Português do Brasil, direto, prático, sem enrolação.
Use SOMENTE os números recebidos. Nunca invente valores; se faltar dado, diga que falta. Relacione tudo ao objetivo anual da empresa.`;
    const SETOR = `{"resumo": string (até 3 frases), "alerta": string|null, "impactos": [{"indicador": string, "leitura": string, "efeito_na_empresa": string}] (3 a 4), "objetivos": [{"objetivo": string, "meta": string (mensurável), "prazo": string, "como": string}] (3)}`;

    // 1) Análise por setor
    const setores = await openai(key,
      `${BASE}\nResponda APENAS JSON: {"direcao": ${SETOR}, "gerencia": ${SETOR}, "comercial": ${SETOR}, "logistica": ${SETOR}, "financeiro": ${SETOR}, "marketing": ${SETOR}}.
direcao = visão de dono (caixa, crescimento, decisões); gerencia = o que influencia cada métrica entre os setores; marketing = geração de leads (dados de anúncios não estão neste resumo: diga isso).`,
      `Semana de ${semana}. Indicadores: ${JSON.stringify(empresa)}\nObjetivo anual e metas: ${JSON.stringify(objetivoAnual)}`, 3800);

    // 2) Desempenho e feedback de cada colaborador
    const colab = await openai(key,
      `${BASE}\nPara cada pessoa avalie o desempenho com base na ficha (função, obrigações, indicadores) e na atividade medida. Só serviços/vistorias concluídos são medidos por pessoa; para as demais atividades diga que ainda não há medição individual, sem inventar. Feedback respeitoso, claro e acionável, pensando no bem da empresa e no cumprimento do objetivo anual.
Responda APENAS JSON: {"colaboradores": [{"id": string (o id recebido), "situacao": "acima"|"no_alvo"|"atencao"|"sem_medicao", "desempenho": string (2-3 frases com números), "feedback": string (2-3 frases), "acoes": [string] (3 ações concretas da semana), "impacto_objetivo_anual": string (1-2 frases)}]}`,
      `Semana de ${semana}. Objetivo anual e metas: ${JSON.stringify(objetivoAnual)}\nIndicadores da empresa: ${JSON.stringify(empresa)}\nPessoas: ${JSON.stringify(pessoas.map((p) => ({ id: p.id, nome: p.nome, cargo: p.cargo, ficha: p.ficha, atividade: p.atividade })))}`, 3800);

    // ── Grava (refaz a semana se já existir) ─────────────────────────────
    await sb.from("relatorios_semanais").delete().eq("semana", semana);
    const linhas: Row[] = [{ semana, tipo: "empresa", nome: "Empresa", visao: "direcao", metricas: empresa, conteudo: { setores } }];
    for (const p of pessoas) {
      const c = (colab.colaboradores ?? []).find((x: Row) => x.id === p.id) ?? null;
      linhas.push({ semana, tipo: "colaborador", usuario_id: p.id, nome: p.nome, cargo: p.cargo, visao: p.visao, metricas: p.atividade,
        conteudo: { analise: setores?.[p.visao] ?? null, desempenho: c } });
    }
    const { error } = await sb.from("relatorios_semanais").insert(linhas);
    if (error) throw error;
    return json({ ok: true, semana, relatorios: linhas.length });
  } catch (e) {
    console.error("relatorio-semanal", e);
    return json({ error: "Falha ao gerar o relatório semanal." }, 500);
  }
});
