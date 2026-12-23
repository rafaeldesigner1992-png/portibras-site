// Ponte de LEITURA para o app Finanças da Família.
// Entrega só números consolidados do Financeiro (Conta Azul + custos fixos), nunca grava nada.
//
// Dois usos:
//  1) POST {action:"link"} com o login de um usuário ADMIN → devolve a URL privada da ponte
//  2) GET ?token=XXXX (ou cabeçalho x-bridge-token)       → devolve o resumo em JSON
//
// O token é derivado da chave de serviço do projeto (mesmo padrão da agenda ical-vencimentos):
// não precisa configurar segredo novo. Para invalidar o link: troque a versão em TOKEN_VERSION e publique de novo.
// Publicar:  supabase functions deploy resumo-familia --no-verify-jwt
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const TOKEN_VERSION = "v1";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, apikey, x-client-info, x-bridge-token",
};
const JSON_HEADERS = { ...CORS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });

async function gerarToken(): Promise<string> {
  const data = new TextEncoder().encode(`${SERVICE_KEY}:resumo-familia:${TOKEN_VERSION}`);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 40);
}
function igual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

const PAGO = ["RECEIVED", "PAID", "ACQUITTED", "RECEBIDO", "PAGO", "QUITADO"];
const CANCELADO = ["CANCELED", "CANCELLED", "CANCELADO"];
const aberto = (status: unknown) => {
  const s = String(status ?? "").toUpperCase();
  return !PAGO.includes(s) && !CANCELADO.includes(s);
};
const n = (v: unknown) => Math.round(Number(v ?? 0) * 100) / 100;
const dia = (d: Date) => d.toISOString().slice(0, 10);
const eDistribuicao = (c: { nome?: string; categoria?: string }) =>
  String(c.categoria ?? "").toLowerCase() === "pessoal" || /pr[oó][- ]?labore|adiantamento/i.test(String(c.nome ?? ""));

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (!SUPABASE_URL || !SERVICE_KEY) return json({ error: "Função sem configuração do projeto" }, 500);

  const url = new URL(req.url);
  let action = url.searchParams.get("action");
  if (!action && req.method === "POST") {
    try { action = (await req.json())?.action ?? null; } catch { /* sem corpo */ }
  }
  const supabase = createClient(SUPABASE_URL, SERVICE_KEY);
  const esperado = await gerarToken();

  // 1) Link privado — só para usuário logado com perfil admin
  if (action === "link") {
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data, error } = await supabase.auth.getUser(jwt);
    if (error || !data?.user) return json({ error: "Não autorizado" }, 401);
    const { data: u } = await supabase.from("usuarios").select("perfil, ativo").eq("id", data.user.id).maybeSingle();
    if (!u || u.ativo === false || u.perfil !== "admin") return json({ error: "Só administradores geram este link" }, 403);
    return json({ url: `${SUPABASE_URL}/functions/v1/resumo-familia?token=${esperado}` });
  }

  // 2) Resumo
  const token = url.searchParams.get("token") ?? req.headers.get("x-bridge-token") ?? "";
  if (!igual(token, esperado)) return json({ error: "Unauthorized" }, 401);

  const hoje = new Date();
  const desde = dia(new Date(hoje.getTime() - 60 * 86400000));
  const ate = dia(new Date(hoje.getTime() + 90 * 86400000));

  const [saldos, custos, dividas, pagarCA, receber, compras] = await Promise.all([
    supabase.from("ca_saldos").select("nome, saldo, ativo").limit(100),
    supabase.from("financeiro_custos_fixos").select("nome, categoria, valor_mensal, ativo").limit(500),
    supabase.from("financeiro_dividas").select("credor, descricao, categoria, parcela_mensal, vencimento_dia, status, ativo").limit(500),
    supabase.from("ca_contas_pagar").select("id, descricao, fornecedor_nome, valor, valor_pago, vencimento, status, categoria").gte("vencimento", desde).lte("vencimento", ate).limit(3000),
    supabase.from("ca_cobrancas").select("id, descricao, cliente_nome, valor, valor_pago, vencimento, status, tipo").gte("vencimento", desde).lte("vencimento", ate).limit(3000),
    supabase.from("financeiro_compras_pagar").select("id, descricao, fornecedor, valor, valor_pago, vencimento, status").gte("vencimento", desde).lte("vencimento", ate).limit(3000),
  ]);
  const consultas: [string, { error: { message?: string } | null }][] = [
    ["ca_saldos", saldos], ["financeiro_custos_fixos", custos], ["financeiro_dividas", dividas],
    ["ca_contas_pagar", pagarCA], ["ca_cobrancas", receber], ["financeiro_compras_pagar", compras],
  ];
  // "Compras a pagar" é opcional: se a tabela não existir neste projeto, segue sem ela.
  const falha = consultas.find(([nome, r]) => r.error && nome !== "financeiro_compras_pagar");
  if (falha) {
    // Só o nome da tabela e a mensagem do banco (sem dados) para achar o problema.
    return json({ error: `Erro ao ler ${falha[0]}: ${String(falha[1].error?.message ?? "").slice(0, 120)}` }, 500);
  }

  const contas = (saldos.data ?? []).filter((s) => s.ativo !== false).map((s) => ({ nome: s.nome, saldo: n(s.saldo) }));
  const ativos = (custos.data ?? []).filter((c) => c.ativo !== false);
  const empresa = ativos.filter((c) => !eDistribuicao(c)).map((c) => ({ nome: c.nome, categoria: c.categoria, valorMensal: n(c.valor_mensal) }));
  const distribuicoes = ativos.filter(eDistribuicao).map((c) => ({ nome: c.nome, valorMensal: n(c.valor_mensal) }));

  const aPagar = [
    ...(pagarCA.data ?? []).filter((c) => aberto(c.status)).map((c) => ({
      origem: "conta_azul", id: `ca-${c.id}`, descricao: c.descricao, fornecedor: c.fornecedor_nome, categoria: c.categoria,
      valor: Math.max(n(c.valor) - n(c.valor_pago), 0), vencimento: c.vencimento,
    })),
    ...(compras.data ?? []).filter((c) => c.status === "pendente").map((c) => ({
      origem: "compras", id: `fcp-${c.id}`, descricao: c.descricao, fornecedor: c.fornecedor, categoria: "Materiais",
      valor: Math.max(n(c.valor) - n(c.valor_pago), 0), vencimento: c.vencimento,
    })),
  ].filter((x) => x.vencimento && x.valor > 0).sort((a, b) => String(a.vencimento).localeCompare(String(b.vencimento)));

  const aReceber = (receber.data ?? [])
    .filter((c) => aberto(c.status) && (!c.tipo || ["receita", "receber", "income"].includes(String(c.tipo).toLowerCase())))
    .map((c) => ({ id: `cob-${c.id}`, descricao: c.descricao, cliente: c.cliente_nome, valor: Math.max(n(c.valor) - n(c.valor_pago), 0), vencimento: c.vencimento }))
    .filter((x) => x.vencimento && x.valor > 0)
    .sort((a, b) => String(a.vencimento).localeCompare(String(b.vencimento)));

  const parcelas = (dividas.data ?? [])
    .filter((d) => d.ativo !== false && d.status !== "quitada")
    .map((d) => ({ credor: d.credor, categoria: d.categoria, parcelaMensal: n(d.parcela_mensal), vencimentoDia: d.vencimento_dia, status: d.status }));

  const soma = (l: { valor?: number }[]) => n(l.reduce((s, x) => s + (x.valor ?? 0), 0));
  return json({
    versao: 1,
    geradoEm: hoje.toISOString(),
    moeda: "BRL",
    saldos: { total: n(contas.reduce((s, c) => s + c.saldo, 0)), contas },
    custosFixos: { empresaMensal: n(empresa.reduce((s, c) => s + c.valorMensal, 0)), itens: empresa },
    // Pró-labore e adiantamento: saem da empresa e entram como receita pessoal.
    distribuicoes: { mensal: n(distribuicoes.reduce((s, c) => s + c.valorMensal, 0)), itens: distribuicoes },
    dividas: { parcelaMensal: n(parcelas.reduce((s, d) => s + d.parcelaMensal, 0)), itens: parcelas },
    aPagar: { total: soma(aPagar), itens: aPagar },
    aReceber: { total: soma(aReceber), itens: aReceber },
  });
});
