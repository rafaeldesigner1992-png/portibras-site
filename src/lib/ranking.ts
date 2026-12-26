import { supabase } from "@/lib/supabase";

export type PeriodoRanking = "semana" | "mes" | "trimestre" | "ano";
export interface LinhaRanking { nome: string; concluidos: number; portas: number }

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const trimestreDe = (d = new Date()) => Math.floor(d.getMonth() / 3) + 1;
export const faixaTrimestre = (ano: number, tri: number) => ({
  ini: iso(new Date(ano, (tri - 1) * 3, 1)),
  fim: iso(new Date(ano, tri * 3, 0)), // último dia do trimestre
});

export function faixaPeriodo(p: PeriodoRanking): { ini: string; fim?: string } {
  const d = new Date();
  if (p === "semana") { d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return { ini: iso(d) }; }
  if (p === "mes") { d.setDate(1); return { ini: iso(d) }; }
  if (p === "trimestre") return faixaTrimestre(d.getFullYear(), trimestreDe(d));
  return { ini: `${d.getFullYear()}-01-01` };
}

export const chaveNome = (n: string) => n.trim().toLowerCase();
export const iniciais = (n: string) => n.trim().split(/\s+/).slice(0, 2).map(x => x[0]?.toUpperCase()).join("");
export const mesmoTecnico = (a: string, b: string) => chaveNome(a).split(/\s+/)[0] === chaveNome(b).split(/\s+/)[0];

// 1 ponto por serviço/vistoria concluído (agenda da Logística + serviços avulsos do app de campo).
// Desempate: mais portas atendidas, depois ordem alfabética.
export async function calcularRanking(ini: string, fim?: string): Promise<LinhaRanking[]> {
  let qa = supabase.from("atendimentos").select("responsaveis, data_agendada").eq("status", "Concluído").gte("data_agendada", ini);
  let qs = supabase.from("servicos_campo").select("tecnico_nome, atendimento_id, resumo, data_servico").eq("status", "finalizado").gte("data_servico", ini);
  if (fim) { qa = qa.lte("data_agendada", `${fim}T23:59:59`); qs = qs.lte("data_servico", fim); }
  const [at, sv] = await Promise.all([qa, qs]);
  if (at.error) throw new Error("sem dados");
  const mapa = new Map<string, LinhaRanking>();
  const pega = (nome: string) => { const k = chaveNome(nome); if (!mapa.has(k)) mapa.set(k, { nome: nome.trim(), concluidos: 0, portas: 0 }); return mapa.get(k)!; };
  (at.data ?? []).forEach(a => ((a.responsaveis as string[] | null) ?? []).filter(Boolean).forEach(n => { pega(n).concluidos++; }));
  // serviços_campo pode ainda não existir (SQL não rodado): ignora sem derrubar o ranking
  (sv.data ?? []).forEach(s => {
    if (!s.tecnico_nome) return;
    const l = pega(s.tecnico_nome);
    if (!s.atendimento_id) l.concluidos++;
    l.portas += (s.resumo as { portas?: number } | null)?.portas ?? 0;
  });
  return [...mapa.values()].filter(l => l.concluidos > 0).sort((a, b) => b.concluidos - a.concluidos || b.portas - a.portas || a.nome.localeCompare(b.nome));
}

// Cache local (último resultado) para abrir mesmo sem internet
export async function rankingComCache(chave: string, ini: string, fim?: string): Promise<{ linhas: LinhaRanking[]; offline: boolean }> {
  const k = `ranking_${chave}`;
  try {
    if (typeof navigator !== "undefined" && !navigator.onLine) throw new Error("offline");
    const linhas = await calcularRanking(ini, fim);
    try { localStorage.setItem(k, JSON.stringify(linhas)); } catch { /* ok */ }
    return { linhas, offline: false };
  } catch {
    try { const c = localStorage.getItem(k); return { linhas: c ? (JSON.parse(c) as LinhaRanking[]) : [], offline: true }; } catch { return { linhas: [], offline: true }; }
  }
}
