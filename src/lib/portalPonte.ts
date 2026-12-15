import { supabase } from "@/lib/supabase";

// Chamada do sistema interno para /api/portal-admin (o servidor confere o login do Supabase e o perfil admin).
export type RespostaPonte = { data: unknown; error: unknown; status: number };

export async function ponte(acao: string, extra: Record<string, unknown> = {}): Promise<RespostaPonte> {
  try {
    const { data: s } = await supabase.auth.getSession();
    const token = s.session?.access_token;
    if (!token) return { data: null, error: { message: "Sessão expirada. Entre novamente no sistema." }, status: 401 };
    const r = await fetch("/api/portal-admin", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ acao, ...extra }),
    });
    const j = (await r.json().catch(() => ({}))) as { dados?: unknown; erro?: string };
    if (!r.ok) return { data: null, error: { message: j.erro ?? "Falha ao falar com o portal" }, status: r.status };
    return { data: j.dados ?? null, error: null, status: r.status };
  } catch {
    return { data: null, error: { message: "Sem conexão com o servidor" }, status: 0 };
  }
}

// Pede ao servidor para mandar o e-mail de aviso da fila (não envia dado nenhum; ver api/portal-alerta.ts).
export function enviarAvisosPendentes() {
  try { void fetch("/api/portal-alerta", { method: "POST", keepalive: true }).catch(() => {}); } catch { /* ignora */ }
}
