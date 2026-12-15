// Envia à equipe o e-mail de aviso do portal (mensagem de cliente, pedido de acesso, alteração de dados).
// Não recebe nenhum dado: só olha a fila de alertas do banco (via painel_bridge) e manda UM e-mail resumindo
// o que está pendente. Por isso pode ser chamado pelo portal e pelo painel sem risco de alguém forjar conteúdo.
// Variáveis de ambiente (Vercel): PORTAL_BRIDGE_DATABASE_URL (já existe) e RESEND_API_KEY (mesma conta do Resend
// que envia os e-mails do sistema). Opcional: PORTAL_ALERTA_EMAIL (padrão rfiresistemas@gmail.com).
import { neon } from "@neondatabase/serverless";

type Req = { method?: string };
type Res = { status: (c: number) => Res; json: (b: unknown) => void; setHeader: (k: string, v: string) => void };

const DESTINO = process.env.PORTAL_ALERTA_EMAIL || "rfiresistemas@gmail.com";
const DE = "PORTIBRAS <adm@portibras.com.br>";
const PAINEL = "https://www.portibras.com.br/painel/portal";

const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
const fmtCnpj = (c: string | null) => (c ?? "").replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");

type Alerta = { id: number | string; tipo: "mensagem" | "vinculo" | "alteracao"; cnpj: string | null; cliente_nome: string | null; resumo: string | null };
const ROTULO = { mensagem: "💬 Mensagem de cliente", vinculo: "🔑 Pedido de acesso", alteracao: "✏️ Alteração de dados" } as const;

export default async function handler(req: Req, res: Res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ erro: "método não permitido" });
  const dbUrl = process.env.PORTAL_BRIDGE_DATABASE_URL;
  const chave = process.env.RESEND_API_KEY;
  if (!dbUrl) return res.status(503).json({ erro: "ponte_nao_configurada" });
  // Sem chave de e-mail os alertas ficam guardados na fila (e aparecem no painel); nada é perdido.
  if (!chave) return res.status(200).json({ enviados: 0, motivo: "email_nao_configurado" });

  const sql = neon(dbUrl);
  let itens: Alerta[] = [];
  try {
    itens = (await sql`select * from public.ponte_alertas_reservar()`) as unknown as Alerta[];
  } catch {
    return res.status(502).json({ erro: "falha ao ler a fila" });
  }
  if (itens.length === 0) return res.status(200).json({ enviados: 0 });

  const linhas = itens.map((a) => `<tr>
    <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;font-size:13px;white-space:nowrap">${ROTULO[a.tipo] ?? esc(a.tipo)}</td>
    <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;font-size:13px"><b>${esc(a.cliente_nome ?? "Cliente")}</b><br><span style="color:#6b7280">${esc(fmtCnpj(a.cnpj))}</span>
      ${a.resumo ? `<br><span style="color:#374151">${esc(String(a.resumo).slice(0, 300))}</span>` : ""}</td></tr>`).join("");
  const msgs = itens.filter((a) => a.tipo === "mensagem").length;
  const assunto = msgs > 0
    ? `Cliente aguardando atendimento no portal${itens.length > 1 ? ` (${itens.length} avisos)` : ""}`
    : `Portal do Cliente: ${itens.length} aviso${itens.length > 1 ? "s" : ""} novo${itens.length > 1 ? "s" : ""}`;
  const html = `<div style="font-family:Segoe UI,Arial,sans-serif;max-width:560px;margin:auto">
    <div style="background:#1a6b2f;color:#fff;padding:18px 22px;border-radius:12px 12px 0 0"><b style="font-size:18px">PORTIBRAS</b><br><span style="font-size:12px;opacity:.85">Portal do Cliente · avisos para a equipe</span></div>
    <table style="width:100%;border-collapse:collapse;border:1px solid #e5e7eb;border-top:0">${linhas}</table>
    <p style="margin:18px 0"><a href="${PAINEL}" style="background:#1a6b2f;color:#fff;text-decoration:none;padding:11px 20px;border-radius:10px;font-weight:600;font-size:14px">Abrir no sistema</a></p></div>`;

  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${chave}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: DE, to: [DESTINO], subject: assunto, html }),
    });
    if (!r.ok) throw new Error(`resend ${r.status}`);
    return res.status(200).json({ enviados: itens.length });
  } catch {
    // Falhou: devolve os alertas à fila para a próxima tentativa.
    try { await sql`select public.ponte_alertas_liberar(${itens.map((a) => Number(a.id))}::bigint[])`; } catch { /* segue */ }
    return res.status(502).json({ erro: "falha ao enviar o e-mail" });
  }
}
