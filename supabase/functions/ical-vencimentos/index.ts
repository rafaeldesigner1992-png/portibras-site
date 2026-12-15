// Agenda de vencimentos: gera um calendário (.ics) assinável com os boletos
// a receber dos clientes cadastrados no Conta Azul (tabela ca_cobrancas).
//
// Dois usos:
//  1) POST/GET {action:"link"} com o login do usuário  → devolve a URL privada da agenda
//  2) GET ?token=XXXX (Google/Apple/Outlook Agenda)     → devolve o calendário
//
// O token é derivado da chave de serviço do projeto: não precisa configurar nada.
// Publicar:  supabase functions deploy ical-vencimentos --no-verify-jwt
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, apikey, x-client-info",
};

async function gerarToken(): Promise<string> {
  const data = new TextEncoder().encode(`${SERVICE_KEY}:ical-vencimentos:v1`);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

const esc = (s: string) =>
  s.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

function fold(line: string): string {
  // RFC 5545: linhas com mais de 75 caracteres são quebradas
  const out: string[] = [];
  let rest = line;
  while (rest.length > 74) { out.push(rest.slice(0, 74)); rest = " " + rest.slice(74); }
  out.push(rest);
  return out.join("\r\n");
}

const fmtBRL = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const PAGO = ["RECEIVED", "PAID", "ACQUITTED", "RECEBIDO", "PAGO"];
const CANCELADO = ["CANCELED", "CANCELLED", "CANCELADO"];

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });

  const url = new URL(req.url);
  let action = url.searchParams.get("action");
  if (!action && req.method === "POST") {
    try { action = (await req.json())?.action ?? null; } catch { /* sem corpo */ }
  }
  const supabase = createClient(SUPABASE_URL, SERVICE_KEY);
  const tokenEsperado = await gerarToken();

  // 1) Link privado — só para usuário logado
  if (action === "link") {
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data, error } = await supabase.auth.getUser(jwt);
    if (error || !data?.user) {
      return new Response(JSON.stringify({ error: "Não autorizado" }), {
        status: 401, headers: { ...CORS, "Content-Type": "application/json" },
      });
    }
    return new Response(
      JSON.stringify({ url: `${SUPABASE_URL}/functions/v1/ical-vencimentos?token=${tokenEsperado}` }),
      { headers: { ...CORS, "Content-Type": "application/json" } },
    );
  }

  // 2) Calendário
  if (url.searchParams.get("token") !== tokenEsperado) {
    return new Response("Unauthorized", { status: 401, headers: CORS });
  }

  const desde = new Date(Date.now() - 120 * 86400000).toISOString().slice(0, 10);
  const ate = new Date(Date.now() + 400 * 86400000).toISOString().slice(0, 10);
  const { data: cobrancas, error } = await supabase
    .from("ca_cobrancas")
    .select("id, descricao, cliente_nome, valor, valor_pago, vencimento, status, tipo")
    .gte("vencimento", desde)
    .lte("vencimento", ate)
    .order("vencimento", { ascending: true })
    .limit(5000);
  if (error) return new Response("Erro interno", { status: 500, headers: CORS });

  const agora = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const L: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//PORTIBRAS//Vencimentos de boletos//PT",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:PORTIBRAS - Vencimentos",
    "X-WR-TIMEZONE:America/Sao_Paulo",
    "X-WR-CALDESC:Boletos a receber dos clientes (Conta Azul)",
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "X-PUBLISHED-TTL:PT1H",
  ];

  for (const c of cobrancas ?? []) {
    const st = String(c.status ?? "").toUpperCase();
    if (!c.vencimento || PAGO.includes(st) || CANCELADO.includes(st)) continue;
    if (c.tipo && !["receita", "receber", "income"].includes(String(c.tipo).toLowerCase())) continue;

    const dia = String(c.vencimento).slice(0, 10);            // AAAA-MM-DD
    const ini = dia.replace(/-/g, "");
    const fimDate = new Date(`${dia}T12:00:00Z`); fimDate.setUTCDate(fimDate.getUTCDate() + 1);
    const fim = fimDate.toISOString().slice(0, 10).replace(/-/g, "");
    const aberto = Math.max(Number(c.valor ?? 0) - Number(c.valor_pago ?? 0), 0);
    const vencido = dia < new Date().toISOString().slice(0, 10);
    const cliente = c.cliente_nome || "Cliente";

    L.push(
      "BEGIN:VEVENT",
      `UID:cobranca-${c.id}@portibras.com.br`,
      `DTSTAMP:${agora}`,
      `DTSTART;VALUE=DATE:${ini}`,
      `DTEND;VALUE=DATE:${fim}`,
      fold(`SUMMARY:${esc(`${vencido ? "⚠️ " : "💰 "}${fmtBRL(aberto)} — ${cliente}`)}`),
      fold(`DESCRIPTION:${esc([
        `Cliente: ${cliente}`,
        `Valor: ${fmtBRL(aberto)}`,
        c.descricao ? `Descrição: ${c.descricao}` : "",
        vencido ? "Situação: VENCIDO" : "Situação: a vencer",
      ].filter(Boolean).join("\n"))}`),
      "TRANSP:TRANSPARENT",
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      "DESCRIPTION:Vencimento de boleto hoje",
      "TRIGGER;VALUE=DURATION:PT9H",
      "END:VALARM",
      "END:VEVENT",
    );
  }
  L.push("END:VCALENDAR");

  return new Response(L.join("\r\n") + "\r\n", {
    headers: {
      ...CORS,
      "Content-Type": "text/calendar; charset=utf-8",
      "Cache-Control": "no-cache",
    },
  });
});
