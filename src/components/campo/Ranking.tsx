import { useCallback, useEffect, useState } from "react";
import { Crown, Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

type Periodo = "semana" | "mes" | "ano";
interface Linha { nome: string; concluidos: number; portas: number }

const inicio = (p: Periodo) => {
  const d = new Date();
  if (p === "semana") { d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); }
  else if (p === "mes") d.setDate(1);
  else { d.setMonth(0, 1); }
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const chave = (n: string) => n.trim().toLowerCase();
const iniciais = (n: string) => n.trim().split(/\s+/).slice(0, 2).map(x => x[0]?.toUpperCase()).join("");

// 1 ponto por serviço/vistoria concluído (agenda da Logística + serviços avulsos do app). Desempate: portas atendidas.
async function calcular(p: Periodo): Promise<Linha[]> {
  const ini = inicio(p);
  const [at, sv] = await Promise.all([
    supabase.from("atendimentos").select("responsaveis, data_agendada").eq("status", "Concluído").gte("data_agendada", ini),
    supabase.from("servicos_campo").select("tecnico_nome, atendimento_id, resumo, data_servico").eq("status", "finalizado").gte("data_servico", ini),
  ]);
  if (at.error || sv.error) throw new Error("sem dados");
  const mapa = new Map<string, Linha>();
  const pega = (nome: string) => { const k = chave(nome); if (!mapa.has(k)) mapa.set(k, { nome: nome.trim(), concluidos: 0, portas: 0 }); return mapa.get(k)!; };
  (at.data ?? []).forEach(a => ((a.responsaveis as string[] | null) ?? []).filter(Boolean).forEach(n => { pega(n).concluidos++; }));
  (sv.data ?? []).forEach(s => {
    if (!s.tecnico_nome) return;
    const l = pega(s.tecnico_nome);
    if (!s.atendimento_id) l.concluidos++;
    l.portas += (s.resumo as { portas?: number } | null)?.portas ?? 0;
  });
  return [...mapa.values()].filter(l => l.concluidos > 0).sort((a, b) => b.concluidos - a.concluidos || b.portas - a.portas || a.nome.localeCompare(b.nome));
}

export function Ranking({ meuNome, online }: { meuNome: string | null; online: boolean }) {
  const [periodo, setPeriodo] = useState<Periodo>("mes");
  const [linhas, setLinhas] = useState<Linha[] | null>(null);
  const [offline, setOffline] = useState(false);

  const carregar = useCallback(async () => {
    const k = `campo_ranking_${periodo}`;
    try {
      if (!navigator.onLine) throw new Error("offline");
      const r = await calcular(periodo);
      setLinhas(r); setOffline(false);
      try { localStorage.setItem(k, JSON.stringify(r)); } catch { /* ok */ }
    } catch {
      try { const c = localStorage.getItem(k); setLinhas(c ? (JSON.parse(c) as Linha[]) : []); } catch { setLinhas([]); }
      setOffline(true);
    }
  }, [periodo]);
  useEffect(() => { setLinhas(null); carregar(); }, [carregar, online]);

  const meu = meuNome ? linhas?.findIndex(l => chave(l.nome).split(/\s+/)[0] === chave(meuNome).split(/\s+/)[0]) ?? -1 : -1;
  const top = linhas?.slice(0, 3) ?? [];
  const resto = linhas?.slice(3) ?? [];
  // pódio: 2º à esquerda, 1º no centro, 3º à direita
  const pod = [top[1], top[0], top[2]] as (Linha | undefined)[];
  const posicoes = [2, 1, 3];
  const cores = ["bg-slate-500", "bg-amber-400", "bg-orange-500"];
  const alturas = ["h-16", "h-24", "h-12"];

  return (
    <div className="mx-auto max-w-3xl p-4 pb-24">
      <div className="mb-3 flex items-center gap-2">
        {([["semana", "Semana"], ["mes", "Mês"], ["ano", "Ano"]] as const).map(([k, r]) => (
          <button key={k} onClick={() => setPeriodo(k)} className={cn("rounded-full px-3.5 py-1.5 text-xs font-semibold", periodo === k ? "bg-[#1a6b2f] text-white" : "bg-gray-100 text-gray-600")}>{r}</button>
        ))}
        {offline && <span className="ml-auto text-[11px] font-semibold text-amber-600">dados salvos</span>}
      </div>

      {linhas === null ? (
        <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-gray-300" /></div>
      ) : linhas.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-gray-200 p-8 text-center text-sm text-gray-400">Ninguém concluiu serviços neste período ainda.</p>
      ) : (
        <>
          <div className="rounded-3xl bg-gradient-to-b from-amber-50 to-white p-4 ring-1 ring-amber-100">
            <p className="mb-3 text-center text-xs font-bold uppercase tracking-wide text-amber-700">Quem mais conclui · {periodo === "semana" ? "esta semana" : periodo === "mes" ? "este mês" : "este ano"}</p>
            <div className="grid grid-cols-3 items-end gap-2">
              {pod.map((l, i) => (
                <div key={i} className="flex flex-col items-center">
                  {l ? (
                    <>
                      {posicoes[i] === 1 && <Crown className="mb-0.5 h-5 w-5 text-amber-500" />}
                      <div className={cn("flex items-center justify-center rounded-full bg-white font-bold text-gray-700 shadow ring-4", posicoes[i] === 1 ? "h-16 w-16 text-lg ring-amber-300" : "h-12 w-12 text-sm", posicoes[i] === 2 ? "ring-slate-300" : posicoes[i] === 3 ? "ring-orange-300" : "")}>{iniciais(l.nome)}</div>
                      <p className="mt-1 max-w-full truncate text-xs font-bold text-gray-800">{l.nome.split(" ")[0]}</p>
                      <p className="text-[11px] font-semibold text-gray-500">{l.concluidos} concl.</p>
                    </>
                  ) : <div className="h-12" />}
                  <div className={cn("mt-2 flex w-full items-start justify-center rounded-t-xl pt-1.5 text-sm font-black text-white", cores[i], alturas[i])}>{posicoes[i]}</div>
                </div>
              ))}
            </div>
          </div>

          {resto.length > 0 && (
            <div className="mt-3 overflow-hidden rounded-2xl bg-white ring-1 ring-gray-100">
              <div className="flex px-4 py-2 text-[10px] font-bold uppercase tracking-wide text-gray-400"><span className="w-8">Pos.</span><span className="flex-1">Técnico</span><span className="w-20 text-right">Concluídos</span></div>
              {resto.map((l, i) => (
                <div key={l.nome} className="flex items-center border-t border-gray-50 px-4 py-2.5 text-sm">
                  <span className="w-8 font-bold text-gray-400">{i + 4}</span>
                  <span className="flex-1 truncate font-semibold text-gray-800">{l.nome}</span>
                  <span className="w-20 text-right font-bold tabular-nums text-gray-700">{l.concluidos}</span>
                </div>
              ))}
            </div>
          )}

          {meu >= 0 && linhas[meu] && (
            <div className="fixed inset-x-4 bottom-20 mx-auto flex max-w-3xl items-center gap-3 rounded-2xl bg-white p-3 shadow-lg ring-1 ring-[#1a6b2f]/30">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#1a6b2f]/10 text-sm font-black text-[#1a6b2f]">#{meu + 1}</span>
              <div className="min-w-0 flex-1"><p className="truncate text-sm font-bold text-gray-900">{linhas[meu].nome} <span className="ml-1 rounded bg-[#1a6b2f]/10 px-1.5 py-0.5 text-[9px] font-bold text-[#1a6b2f]">VOCÊ</span></p><p className="text-[11px] text-gray-500">{linhas[meu].concluidos} concluído{linhas[meu].concluidos !== 1 ? "s" : ""} · {linhas[meu].portas} porta{linhas[meu].portas !== 1 ? "s" : ""}</p></div>
            </div>
          )}
          <p className="mt-4 text-center text-[11px] text-gray-400">1 ponto por serviço ou vistoria concluído. Empate: mais portas atendidas.</p>
        </>
      )}
    </div>
  );
}
