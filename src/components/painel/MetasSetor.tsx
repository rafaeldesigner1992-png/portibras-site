import { useCallback, useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronDown, ChevronUp, Compass, Loader2, Play } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useQuadroPlanejamento, type Area } from "@/components/painel/QuadroMetas";
import { cn } from "@/lib/utils";

export type ItemVarredura = { area: Area; titulo: string; planejado: number | null; realizado: number | null; pct: number | null; status: "ok" | "atencao" | "critico" | "sem_dado"; unidade: "brl" | "numero" | "pct"; detalhe?: string };
export type Varredura = { id: string; ano: number; executado_em: string; origem: string; status_geral: string; itens: ItemVarredura[] };

const NOMES: Record<Area, string> = { financeiro: "Financeiro", comercial: "Comercial", marketing: "Marketing", logistica: "Logística" };
const COR: Record<string, { barra: string; texto: string; nome: string }> = {
  ok: { barra: "bg-emerald-500", texto: "text-emerald-700", nome: "No ritmo" },
  atencao: { barra: "bg-amber-500", texto: "text-amber-700", nome: "Atenção" },
  critico: { barra: "bg-red-500", texto: "text-red-700", nome: "Abaixo da meta" },
  sem_dado: { barra: "bg-gray-300", texto: "text-gray-500", nome: "Sem dado" },
  sem_plano: { barra: "bg-gray-300", texto: "text-gray-500", nome: "Sem plano para medir" },
};
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const num = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
const val = (n: number | null, u: ItemVarredura["unidade"]) => (n === null ? "—" : u === "brl" ? brl(n) : u === "pct" ? `${num(n)}%` : num(n));
const dataBr = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Sao_Paulo" });

export function useUltimaVarredura() {
  const [v, setV] = useState<Varredura | null>(null);
  const [historico, setHistorico] = useState<Varredura[]>([]);
  const [tabelaOk, setTabelaOk] = useState(true);
  const carregar = useCallback(async () => {
    const { data, error } = await supabase.from("planejamento_varreduras").select("*").order("executado_em", { ascending: false }).limit(8);
    if (error) { setTabelaOk(false); return; }
    setTabelaOk(true); setHistorico((data ?? []) as Varredura[]); setV((data?.[0] as Varredura) ?? null);
  }, []);
  useEffect(() => { carregar(); }, [carregar]);
  return { ultima: v, historico, tabelaOk, recarregar: carregar };
}

function Linha({ i }: { i: ItemVarredura }) {
  const c = COR[i.status] ?? COR.sem_dado;
  const w = i.pct === null ? (i.status === "ok" ? 100 : 12) : Math.min(i.pct, 100);
  return (
    <li className="py-1.5">
      <div className="flex items-baseline justify-between gap-2 text-xs"><span className="font-medium text-gray-800">{i.titulo}</span><span className={cn("font-semibold", c.texto)}>{c.nome}{i.pct !== null ? ` · ${num(i.pct)}%` : ""}</span></div>
      <div className="mt-1 h-1.5 rounded-full bg-gray-100"><div className={cn("h-full rounded-full", c.barra)} style={{ width: `${w}%` }} /></div>
      <p className="mt-0.5 text-[11px] text-gray-500">Realizado {val(i.realizado, i.unidade)} de {val(i.planejado, i.unidade)} esperados até hoje{i.detalhe ? ` · ${i.detalhe}` : ""}</p>
    </li>
  );
}

/** Faixa fixa no topo de cada setor: metas do planejamento estratégico e resultado da última varredura. */
export function MetasDoSetor({ area, lateral }: { area: Area; lateral?: React.ReactNode }) {
  const { ano, carregando, metas } = useQuadroPlanejamento();
  const { ultima } = useUltimaVarredura();
  const [manuais, setManuais] = useState<{ id: string; titulo: string; alvo: number | null; unidade: "brl" | "numero" | "pct" | null }[]>([]);
  const [aberto, setAberto] = useState(false);
  useEffect(() => {
    if (carregando) return;
    supabase.from("planejamento_itens").select("id, titulo, alvo, unidade").eq("ano", ano).eq("area", area).eq("tipo", "meta").then(({ data }) => setManuais((data ?? []) as typeof manuais));
  }, [ano, area, carregando]);
  if (carregando) return null;
  const minhas = metas.filter((m) => m.area === area);
  const itens = (ultima?.itens ?? []).filter((i) => i.area === area);
  if (!minhas.length && !manuais.length && !itens.length) return null;
  const pior = itens.some((i) => i.status === "critico") ? "critico" : itens.some((i) => i.status === "atencao") ? "atencao" : itens.length ? "ok" : null;
  return (
    <div className="metas-faixa relative overflow-hidden rounded-2xl border border-gray-200 bg-white px-4 py-2.5 shadow-sm">
      <div aria-hidden className="metas-faixa-brilho pointer-events-none absolute inset-0" />
      <div className="relative">
      <div className="flex items-center gap-2">
      <button onClick={() => setAberto(!aberto)} className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1 text-left">
        <span className="flex items-center gap-1.5 text-xs font-bold text-gray-900"><Compass className="h-3.5 w-3.5 text-orange-500" /> Metas {ano} · {NOMES[area]}</span>
        {minhas.map((m) => <span key={m.titulo} className="text-xs text-gray-600">{m.titulo}: <b className="text-gray-900">{m.valor}</b></span>)}
        {manuais.map((m) => <span key={m.id} className="text-xs text-gray-600">{m.titulo}: <b className="text-gray-900">{val(m.alvo, m.unidade ?? "brl")}</b></span>)}
        <span className="ml-auto flex items-center gap-2">
          {pior && <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", pior === "ok" ? "bg-emerald-100 text-emerald-700" : pior === "atencao" ? "bg-amber-100 text-amber-700" : "bg-red-100 text-red-700")}>Varredura: {COR[pior].nome}</span>}
          {aberto ? <ChevronUp className="h-4 w-4 text-gray-400" /> : <ChevronDown className="h-4 w-4 text-gray-400" />}
        </span>
      </button>
      {lateral && <div className="flex-shrink-0">{lateral}</div>}
      </div>
      {aberto && (
        <div className="mt-2 border-t border-gray-100 pt-2">
          {itens.length ? <ul className="divide-y divide-gray-100">{itens.map((i) => <Linha key={i.titulo} i={i} />)}</ul> : <p className="text-xs text-gray-500">A primeira varredura automática acontece no dia 1 ou 16 do mês. Ela compara estas metas com o realizado.</p>}
          <p className="mt-2 flex items-center justify-between text-[11px] text-gray-400"><span>{ultima ? `Última varredura: ${dataBr(ultima.executado_em)}` : "Nenhuma varredura ainda"}</span><Link to="/painel/planejamento" className="text-orange-600 hover:underline">Abrir o planejamento</Link></p>
        </div>
      )}
      </div>
    </div>
  );
}

/** Painel na visão geral do planejamento: resultado da última varredura, histórico e botão para rodar agora. */
export function PainelVarredura() {
  const { ultima, historico, tabelaOk, recarregar } = useUltimaVarredura();
  const [rodando, setRodando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  async function rodar() {
    setRodando(true); setErro(null);
    const { error } = await supabase.rpc("planejamento_varredura", { p_ano: null, p_origem: "manual" });
    if (error) setErro(error.message); else await recarregar();
    setRodando(false);
  }
  const areas = (Object.keys(NOMES) as Area[]);
  return (
    <section className="space-y-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-gray-900">Varredura das metas</h2>
          <p className="text-xs text-gray-500">O sistema compara o planejado com o realizado sozinho, nos dias 1 e 16 de cada mês (a cada 15 dias, aproximadamente).</p>
        </div>
        <button onClick={rodar} disabled={rodando || !tabelaOk} className="flex items-center gap-1.5 rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-semibold hover:bg-gray-50 disabled:opacity-40">{rodando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />} Rodar agora</button>
      </div>
      {!tabelaOk && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Para ativar, rode uma vez <code>supabase/migrations/20261227_planejamento_varredura.sql</code> no SQL Editor do Supabase (com o pg_cron habilitado).</p>}
      {erro && <p className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{erro}</p>}
      {tabelaOk && !ultima && <p className="text-sm text-gray-500">Ainda não houve varredura.</p>}
      {ultima && (
        <>
          <p className="text-xs text-gray-500">Última varredura: <b>{dataBr(ultima.executado_em)}</b> ({ultima.origem}) · resultado geral: <b className={COR[ultima.status_geral]?.texto}>{COR[ultima.status_geral]?.nome ?? ultima.status_geral}</b>{ultima.status_geral === "sem_plano" && ` · para ${ultima.ano} ainda não há plano em andamento para medir`}</p>
          <div className="grid gap-3 lg:grid-cols-4">
            {areas.map((a) => (
              <div key={a} className="rounded-xl border border-gray-200 p-3">
                <p className="text-sm font-bold text-gray-900">{NOMES[a]}</p>
                {ultima.itens.filter((i) => i.area === a).length ? <ul className="mt-1 divide-y divide-gray-100">{ultima.itens.filter((i) => i.area === a).map((i) => <Linha key={i.titulo} i={i} />)}</ul> : <p className="mt-2 text-xs text-gray-400">Nada medido nesta área.</p>}
              </div>
            ))}
          </div>
          {historico.length > 1 && <p className="text-[11px] text-gray-400">Histórico: {historico.slice(0, 8).map((h) => `${dataBr(h.executado_em).slice(0, 5)} ${COR[h.status_geral]?.nome ?? h.status_geral}`).join(" · ")}</p>}
        </>
      )}
      <p className="text-[11px] text-gray-400">Critério: no ritmo se chegou a 95% ou mais do esperado até hoje; atenção entre 70% e 95%; abaixo disso, abaixo da meta. O investimento de marketing considera só o Google Ads e fica no ritmo entre 85% e 115% do planejado.</p>
    </section>
  );
}
