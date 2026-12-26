/**
 * insights-perfil — Edge Function
 * IA do Dashboard por função: recebe a visão (comercial, logística, financeiro, marketing,
 * gerência, direção), os indicadores do sistema e a atividade da própria pessoa; devolve
 * resumo, impacto de cada indicador na empresa e objetivos claros.
 * Exige usuário logado (JWT validado). Usa OPENAI_API_KEY (já configurado nas outras funções).
 */
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const FOCO: Record<string, string> = {
  direcao: "Direção: visão de dono. Relacione todos os setores, diga o que mais pressiona o caixa e o crescimento e quais decisões só a direção pode tomar.",
  gerencia: "Gerência: explique o que está influenciando cada métrica da empresa, setor por setor, e onde a gestão deve agir primeiro.",
  comercial: "Comercial: funil, maturação, fechamentos e carteira de clientes. O que a pessoa precisa fazer para converter mais.",
  logistica: "Logística: atendimentos, execução de pedidos, materiais pendentes. O que destrava entregas e reduz atraso.",
  financeiro: "Financeiro: faturamento, recebimentos em atraso, custos e margem. O que protege o caixa.",
  marketing: "Marketing: geração de leads e entrada de clientes. O que melhora a qualidade e o volume do funil.",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const key = Deno.env.get("OPENAI_API_KEY");
    if (!key) return json({ error: "OPENAI_API_KEY não configurado." }, 500);

    const auth = req.headers.get("Authorization") ?? "";
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
    const { data: u, error: eu } = await sb.auth.getUser();
    if (eu || !u?.user) return json({ error: "Não autorizado." }, 401);

    const { visao, usuario, metricas, atividade } = await req.json();
    const foco = FOCO[String(visao)] ?? FOCO.direcao;

    const system = `Você é o consultor de performance da PORTIBRAS (manutenção e instalação de portas corta-fogo, Rio de Janeiro). Fale em português do Brasil, direto e prático, sem enrolação.
Use SOMENTE os números recebidos. Nunca invente valores; se um dado faltar, diga que falta. ${foco}
Responda APENAS um JSON com este formato:
{"resumo": string (até 3 frases), "alerta": string|null, "impactos": [{"indicador": string, "leitura": string, "efeito_na_empresa": string}] (3 a 5), "objetivos": [{"objetivo": string, "meta": string (mensurável), "prazo": string, "como": string (ação concreta)}] (3 a 4)}`;
    const user = `Pessoa: ${usuario?.nome} (${usuario?.perfil}). Visão: ${visao}.\nIndicadores do sistema: ${JSON.stringify(metricas)}\nO que a pessoa vem fazendo: ${JSON.stringify(atividade)}`;

    const r = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: "gpt-4o-mini", response_format: { type: "json_object" }, temperature: 0.4, max_tokens: 1500, messages: [{ role: "system", content: system }, { role: "user", content: user }] }),
    });
    if (!r.ok) return json({ error: `OpenAI ${r.status}` }, 502);
    const d = await r.json();
    const analise = JSON.parse(d.choices?.[0]?.message?.content ?? "{}");
    return json({ analise, gerado_em: new Date().toISOString() });
  } catch (e) {
    console.error("insights-perfil", e);
    return json({ error: "Falha ao gerar a análise." }, 500);
  }
});
