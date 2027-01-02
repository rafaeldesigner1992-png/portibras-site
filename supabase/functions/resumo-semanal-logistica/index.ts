// Agente semanal da Logística: lê os pedidos abertos e envia por e-mail, toda segunda 7h, o que falta fazer em cada um.
// Segurança: só roda com o segredo das rotinas (x-cron-secret = CRON_SECRET) ou com a chave de serviço.
// Destinatários: segredo RESUMO_EMAILS (e-mails separados por vírgula). Se não existir, usa adm@portibras.com.br.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") ?? "";
const FROM = "PORTIBRAS <adm@portibras.com.br>";
const LEAD: Record<string, number> = { cobranca: 2, compra: 5, separar: 1, agendar: 2, entregar: 1 };
const ROT: Record<string, string> = { cobranca: "Cobrar e emitir nota", compra: "Comprar material", separar: "Separar material", agendar: "Agendar", entregar: "Entregar" };

const hojeBR = () => new Date(new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const br = (s?: string | null) => (s ? s.slice(0, 10).split("-").reverse().join("/") : "—");
const util = (d: Date) => d.getDay() !== 0 && d.getDay() !== 6; // feriados não considerados aqui (aproximação)
function duEntre(de: string, ate: string): number {
  const a = new Date(de + "T12:00:00"), b = new Date(ate + "T12:00:00"); const sinal = b >= a ? 1 : -1; let n = 0;
  const d = new Date(sinal > 0 ? a : b); const fim = sinal > 0 ? b : a;
  while (d < fim) { d.setDate(d.getDate() + 1); if (util(d)) n++; }
  return n * sinal;
}
function somaDU(de: string, n: number): string { const d = new Date(de + "T12:00:00"); while (n > 0) { d.setDate(d.getDate() + 1); if (util(d)) n--; } return iso(d); }
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

serve(async (req) => {
  const srv = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const seg = Deno.env.get("CRON_SECRET"); const h = req.headers.get("x-cron-secret");
  if (!((seg && h && h === seg) || token === srv)) return new Response(JSON.stringify({ error: "Não autorizado" }), { status: 401 });

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, srv);
  const { data: peds, error } = await sb.from("logistica_pedidos").select("*").not("etapa", "in", "(concluido,cancelado)");
  if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500 });
  const abertos = (peds ?? []).filter((p: any) => !p.is_ticket);
  const ids = abertos.map((p: any) => p.atendimento_id).filter(Boolean);
  const agend: Record<string, string | null> = {};
  if (ids.length) { const { data: a } = await sb.from("atendimentos").select("id, data_agendada").in("id", ids); (a ?? []).forEach((x: any) => agend[x.id] = x.data_agendada); }

  const hoje = iso(hojeBR());
  const linhas = abertos.map((p: any) => {
    const semCob = p.tipo_cobranca === "sem_cobranca";
    const dsp = (f: string) => (p.etapas_dispensadas ?? []).includes(f);
    const ag = p.agendado_em || (p.atendimento_id ? agend[p.atendimento_id] : null);
    const passos = [
      { f: "cobranca", ok: semCob || dsp("cobranca") || (!!p.cobranca_feita_em && !!p.nf_emitida_em), prazo: p.prazo_cobranca },
      { f: "compra", ok: dsp("compra") || !!p.compra_feita_em, prazo: p.prazo_compra },
      { f: "separar", ok: dsp("separar") || !!p.material_separado_em, prazo: null },
      { f: "agendar", ok: dsp("agendar") || !!ag, prazo: null },
      { f: "entregar", ok: false, prazo: p.data_entrega },
    ];
    const prox = passos.find(s => !s.ok)!;
    const limite = p.data_entrega || p.prazo_comercial || p.prazo_entrega || null;
    const du = passos.filter(s => !s.ok).reduce((a, s) => a + LEAD[s.f], 0);
    const prev = somaDU(hoje, du);
    const atrasoEtapa = prox.prazo ? duEntre(hoje, prox.prazo) : null;
    const atrasoLim = limite ? duEntre(hoje, limite) : null;
    const passa = limite ? duEntre(prev, limite) < 0 : false;
    const vencendo = (atrasoEtapa !== null && atrasoEtapa <= 5) || (atrasoLim !== null && atrasoLim <= 5);
    const antes = passos.slice(0, passos.indexOf(prox)).filter(s => !s.ok).map(s => ROT[s.f]);
    return { p, prox, limite, prev, atrasoEtapa, atrasoLim, passa, vencendo, antes };
  }).sort((a: any, b: any) => (a.limite ?? "9999").localeCompare(b.limite ?? "9999"));

  const urg = linhas.filter((l: any) => (l.atrasoEtapa !== null && l.atrasoEtapa < 0) || (l.atrasoLim !== null && l.atrasoLim < 0) || l.passa);
  const card = (l: any) => {
    const nome = esc(l.p.cliente_empresa || l.p.cliente_nome || "Sem nome");
    const avisos: string[] = [];
    if (l.atrasoEtapa !== null && l.atrasoEtapa < 0) avisos.push(`prazo de "${ROT[l.prox.f]}" venceu há ${-l.atrasoEtapa} dia(s) útil(eis)`);
    if (l.atrasoLim !== null && l.atrasoLim < 0) avisos.push(`entrega atrasada ${-l.atrasoLim} dia(s) útil(eis)`);
    else if (l.passa) avisos.push(`previsão (${br(l.prev)}) passa do limite (${br(l.limite)})`);
    if (l.antes.length) avisos.push(`falta antes: ${l.antes.join(", ")}`);
    return `<tr><td style="padding:10px 12px;border-bottom:1px solid #eee;font-size:13px"><b>${nome}</b><br><span style="color:#555">Próxima: <b>${ROT[l.prox.f]}</b> · Responsável: ${esc(l.p.responsavel || "—")}</span><br><span style="color:#777;font-size:12px">Limite: ${br(l.limite)} · Previsão: ${br(l.prev)}</span>${avisos.length ? `<br><span style="color:#b91c1c;font-size:12px">⚠ ${esc(avisos.join(" · "))}</span>` : ""}</td></tr>`;
  };
  const porFase = (f: string) => linhas.filter((l: any) => l.prox.f === f);
  const bloco = (titulo: string, arr: any[]) => arr.length ? `<h3 style="margin:18px 0 6px;font-size:14px;color:#1a6b2f">${titulo} (${arr.length})</h3><table width="100%" cellspacing="0" style="background:#fff;border:1px solid #eee;border-radius:8px">${arr.map(card).join("")}</table>` : "";
  const html = `<div style="font-family:Segoe UI,Arial,sans-serif;max-width:640px;margin:auto;background:#f4f6f8;padding:20px">
    <h2 style="margin:0 0 4px;color:#1a6b2f">Logística · o que fazer nesta semana</h2>
    <p style="margin:0 0 10px;color:#666;font-size:12px">${br(hoje)} · ${linhas.length} pedido(s) aberto(s) · ${urg.length} com atraso ou risco</p>
    ${bloco("🔴 Atrasados ou em risco", urg)}${bloco("1. Cobrar e emitir nota", porFase("cobranca"))}${bloco("2. Comprar material", porFase("compra"))}${bloco("3. Separar material", porFase("separar"))}${bloco("4. Agendar", porFase("agendar"))}${bloco("5. Entregar", porFase("entregar"))}
    ${linhas.length === 0 ? "<p>Nenhum pedido aberto. 🎉</p>" : ""}
    <p style="margin-top:18px;color:#888;font-size:11px">Abra o painel: Logística → A fazer, para filtrar e agir. Este aviso é automático (segunda, 7h).</p></div>`;

  const para = (Deno.env.get("RESUMO_EMAILS") || "adm@portibras.com.br").split(",").map(s => s.trim()).filter(Boolean);
  if (!RESEND_API_KEY) return new Response(JSON.stringify({ error: "RESEND_API_KEY ausente", pedidos: linhas.length }), { status: 500 });
  const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM, to: para, subject: `Logística: ${linhas.length} pedido(s) · ${urg.length} em atraso/risco (${br(hoje)})`, html }) });
  const out = await r.json();
  return new Response(JSON.stringify({ ok: r.ok, enviado_para: para, pedidos: linhas.length, atrasados: urg.length, resend: out }), { status: r.ok ? 200 : 500, headers: { "Content-Type": "application/json" } });
});
