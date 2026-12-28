import { supabase } from "@/lib/supabase";

// De onde veio o lead. Fica gravado no CRM para o marketing medir custo por lead e por contrato fechado, por canal.
export const ORIGENS: { id: string; label: string; cor: string; pago?: boolean }[] = [
  { id: "google_ads", label: "Google Ads", cor: "bg-blue-100 text-blue-700", pago: true },
  { id: "instagram", label: "Instagram", cor: "bg-pink-100 text-pink-700" },
  { id: "site", label: "Site", cor: "bg-teal-100 text-teal-700" },
  { id: "whatsapp", label: "WhatsApp direto", cor: "bg-green-100 text-green-700" },
  { id: "indicacao", label: "Indicação", cor: "bg-amber-100 text-amber-700" },
  { id: "hunter", label: "Hunter (prospecção ativa)", cor: "bg-violet-100 text-violet-700" },
  { id: "base_clientes", label: "Base de clientes", cor: "bg-sky-100 text-sky-700" },
  { id: "renovacao", label: "Renovação / garantia", cor: "bg-orange-100 text-orange-700" },
  { id: "outro", label: "Outro", cor: "bg-gray-100 text-gray-600" },
];
export const origemDe = (id: string | null | undefined) => ORIGENS.find(o => o.id === id) ?? null;

// Grava o lead com origem; se o banco ainda não tem a coluna (SQL 20270118 não rodou), grava sem ela e não perde o lead.
const semOrigem = ({ origem: _o, campanha: _c, ...resto }: Record<string, unknown>) => resto;
const faltaColuna = (e: { message?: string } | null) => !!e && /origem|campanha|column/i.test(e.message ?? "");

export async function inserirLeadComOrigem(dados: Record<string, unknown>) {
  const r = await supabase.from("crm_leads").insert(dados).select("id").single();
  if (r.error && faltaColuna(r.error)) return supabase.from("crm_leads").insert(semOrigem(dados)).select("id").single();
  return r;
}
export async function atualizarLeadComOrigem(id: string, dados: Record<string, unknown>) {
  const r = await supabase.from("crm_leads").update(dados).eq("id", id);
  if (r.error && faltaColuna(r.error)) return supabase.from("crm_leads").update(semOrigem(dados)).eq("id", id);
  return r;
}

// Lê o código "(ref:...)" que o site anexa à primeira mensagem do WhatsApp e devolve origem/campanha.
export function lerRefMensagem(texto: string): { origem: string; campanha: string | null } | null {
  const m = /ref:\s*([a-z0-9-]+)/i.exec(texto || "");
  if (!m) return null;
  const c = m[1].toLowerCase();
  if (c.startsWith("gads")) return { origem: "google_ads", campanha: c.length > 5 ? c.slice(5).replace(/-/g, " ") : null };
  if (c === "insta") return { origem: "instagram", campanha: null };
  if (c === "site") return { origem: "site", campanha: null };
  return null;
}
