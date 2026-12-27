import { useEffect, useMemo, useRef, useState } from "react";
import { Timer, ChevronDown } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

// Base: planilha Master Serviços (ITENS_EXECUCAO) importada em atendimento_metricas / atendimento_tempos_tipo.
type Metrica = { id_execucao: string; data: string; itens: number; inviaveis: number; minutos: number };
type TempoTipo = { categoria: string; amostras: number; mediana_min: number; media_min: number };

export function fmtMin(m: number | null | undefined): string {
  if (m == null || !isFinite(m)) return "—";
  const t = Math.round(m);
  if (t < 60) return `${t} min`;
  const h = Math.floor(t / 60), r = t % 60;
  return r ? `${h}h${String(r).padStart(2, "0")}` : `${h}h`;
}
const mediana = (v: number[]) => { if (!v.length) return 0; const s = [...v].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

export function useTempoAtendimento() {
  const [metricas, setMetricas] = useState<Metrica[]>([]);
  const [tipos, setTipos] = useState<TempoTipo[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [semTabela, setSemTabela] = useState(false);
  useEffect(() => {
    (async () => {
      const [a, b] = await Promise.all([
        supabase.from("atendimento_metricas").select("id_execucao,data,itens,inviaveis,minutos").order("data", { ascending: true }),
        supabase.from("atendimento_tempos_tipo").select("categoria,amostras,mediana_min,media_min").order("mediana_min", { ascending: true }),
      ]);
      if (a.error) setSemTabela(true);
      setMetricas(((a.data ?? []) as Metrica[]).map(m => ({ ...m, minutos: Number(m.minutos), itens: Number(m.itens), inviaveis: Number(m.inviaveis) })));
      setTipos(((b.data ?? []) as TempoTipo[]).map(t => ({ ...t, mediana_min: Number(t.mediana_min), media_min: Number(t.media_min) })));
      setCarregando(false);
    })();
  }, []);
  const resumo = useMemo(() => {
    const n = metricas.length;
    const totalMin = metricas.reduce((t, m) => t + m.minutos, 0);
    const totalItens = metricas.reduce((t, m) => t + m.itens, 0);
    const totalInv = metricas.reduce((t, m) => t + m.inviaveis, 0);
    const porMes = new Map<string, number[]>();
    metricas.forEach(m => { const k = m.data.slice(0, 7); porMes.set(k, [...(porMes.get(k) ?? []), m.minutos]); });
    return {
      n,
      media: n ? totalMin / n : 0,
      mediana: mediana(metricas.map(m => m.minutos)),
      itensPorAtendimento: n ? totalItens / n : 0,
      minPorPorta: totalItens ? totalMin / totalItens : 0,
      pctInviavel: totalItens ? (totalInv / totalItens) * 100 : 0,
      portasPorHora: totalMin ? totalItens / (totalMin / 60) : 0,
      meses: [...porMes.entries()].sort().map(([mes, v]) => ({ mes, n: v.length, mediana: mediana(v), media: v.reduce((a, b) => a + b, 0) / v.length })),
    };
  }, [metricas]);
  return { carregando, semTabela, resumo, tipos };
}

/** Cartão compacto — Dashboard */
export function CardTempoAtendimento() {
  const { carregando, semTabela, resumo } = useTempoAtendimento();
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Tempo médio de atendimento</p>
          {carregando ? <div className="mt-1.5 h-7 w-20 animate-pulse rounded bg-gray-100" />
            : semTabela || resumo.n === 0 ? <p className="mt-1 text-sm text-gray-400">Rode a migration de inteligência de atendimento</p>
            : <p className="mt-1 text-2xl font-bold text-gray-900">{fmtMin(resumo.media)}</p>}
          {!carregando && resumo.n > 0 && (
            <p className="mt-0.5 text-xs text-gray-400">
              típico {fmtMin(resumo.mediana)} · <span className="font-semibold text-gray-600">{Math.round(resumo.minPorPorta)} min/porta</span> · {resumo.n} atendimentos
            </p>
          )}
        </div>
        <div className="ml-3 flex-shrink-0 rounded-lg bg-violet-50 p-2.5 text-violet-600"><Timer className="h-4 w-4" /></div>
      </div>
    </div>
  );
}

/** Painel completo — Logística e Metas & KPIs */
export function PainelTempoAtendimento({ abertoInicial = false, relogio = false, compacto = false }: { abertoInicial?: boolean; relogio?: boolean; compacto?: boolean }) {
  const { carregando, semTabela, resumo, tipos } = useTempoAtendimento();
  const [aberto, setAberto] = useState(abertoInicial);
  const caixa = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!relogio || !aberto) return;
    const fora = (e: MouseEvent | TouchEvent) => { if (caixa.current && !caixa.current.contains(e.target as Node)) setAberto(false); };
    document.addEventListener("mousedown", fora); document.addEventListener("touchstart", fora);
    return () => { document.removeEventListener("mousedown", fora); document.removeEventListener("touchstart", fora); };
  }, [relogio, aberto]);
  const maxMes = Math.max(1, ...resumo.meses.map(m => m.mediana));
  const maxTipo = Math.max(1, ...tipos.map(t => t.mediana_min));
  const NOME_MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  const itens: [string, string, string][] = [
    ["Tempo médio por atendimento", fmtMin(resumo.media), `típico (mediana): ${fmtMin(resumo.mediana)}`],
    ["Portas por atendimento", resumo.itensPorAtendimento.toFixed(1).replace(".", ","), `${resumo.n} atendimentos analisados`],
    ["Tempo por porta", `${Math.round(resumo.minPorPorta)} min`, `${resumo.portasPorHora.toFixed(1).replace(".", ",")} portas por hora`],
    ["Inviabilidade", `${resumo.pctInviavel.toFixed(1).replace(".", ",")}%`, "portas sem condição de reparo"],
  ];
  if (relogio) {
    const FRAC = Math.min(1, (resumo.media || 0) / 480); // jornada de 8 h
    const R = 19, C = 2 * Math.PI * R, ang = FRAC * 2 * Math.PI;
    const hx = 24 + 13 * Math.sin(ang), hy = 24 - 13 * Math.cos(ang);
    return (
      <div ref={caixa} className="relative">
        <button type="button" onClick={() => setAberto(a => !a)} title="Tempo médio de atendimento. Clique para ver os detalhes."
          className={cn("logi-relogio flex items-center rounded-full text-left", compacto ? "gap-1.5 py-0.5 pl-0.5 pr-2" : "gap-2.5 py-1 pl-1 pr-3.5")}>
          <svg viewBox="0 0 48 48" className={cn("flex-shrink-0", compacto ? "h-8 w-8" : "h-11 w-11")} aria-hidden>
            <circle cx="24" cy="24" r={R} fill="none" stroke="currentColor" strokeOpacity=".18" strokeWidth="4" />
            {!carregando && resumo.n > 0 && <circle cx="24" cy="24" r={R} fill="none" stroke="#8b5cf6" strokeWidth="4" strokeLinecap="round" strokeDasharray={`${FRAC * C} ${C}`} transform="rotate(-90 24 24)" />}
            {[0, 1, 2, 3].map(i => { const a = (i * Math.PI) / 2; return <line key={i} x1={24 + 14.5 * Math.sin(a)} y1={24 - 14.5 * Math.cos(a)} x2={24 + 16.5 * Math.sin(a)} y2={24 - 16.5 * Math.cos(a)} stroke="currentColor" strokeOpacity=".45" strokeWidth="1.2" />; })}
            {!carregando && resumo.n > 0 && <><line x1="24" y1="24" x2={hx} y2={hy} stroke="#8b5cf6" strokeWidth="2" strokeLinecap="round" /><circle cx="24" cy="24" r="2" fill="#8b5cf6" /></>}
          </svg>
          <span className="leading-tight">
            <span className={cn("block font-semibold uppercase tracking-wider opacity-60", compacto ? "text-[8px]" : "text-[9px]")}>Tempo médio</span>
            <span className={cn("block font-bold tabular-nums", compacto ? "text-xs" : "text-sm")}>{carregando ? "…" : resumo.n > 0 ? fmtMin(resumo.media) : "—"}</span>
            {!carregando && resumo.n > 0 && <span className={cn("block opacity-60", compacto ? "text-[9px]" : "text-[10px]")}>{Math.round(resumo.minPorPorta)} min/porta</span>}
          </span>
          {!compacto && <ChevronDown className={cn("h-3.5 w-3.5 opacity-50 transition-transform", aberto && "rotate-180")} />}
        </button>
        {aberto && (
          <div className="painel-solido absolute right-0 top-full z-40 mt-2 max-h-[75vh] w-[min(56rem,92vw)] overflow-y-auto rounded-xl border border-gray-200 shadow-2xl">
            <div className="flex items-center justify-between border-b border-gray-100 px-4 py-2.5">
              <span className="flex items-center gap-2 text-sm font-semibold text-gray-800"><Timer className="h-4 w-4 text-violet-600" />Tempo médio de atendimento</span>
              <button type="button" onClick={() => setAberto(false)} className="text-xs text-gray-400 hover:text-gray-700">Fechar</button>
            </div>
        <div className="space-y-5 border-t border-gray-100 p-4">
          {carregando ? <p className="text-sm text-gray-400">Carregando…</p>
            : semTabela || resumo.n === 0 ? <p className="text-sm text-gray-500">Sem dados ainda. Rode a migration <code>20261217_inteligencia_atendimento.sql</code> no Supabase.</p>
            : (<>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {itens.map(([t, v, s]) => (
                  <div key={t} className="rounded-lg border border-gray-100 bg-gray-50 p-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">{t}</p>
                    <p className="mt-1 text-xl font-bold text-gray-900">{v}</p>
                    <p className="text-xs text-gray-400">{s}</p>
                  </div>
                ))}
              </div>
              <div className="grid gap-5 lg:grid-cols-2">
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Tempo por tipo de serviço (por porta, mediana)</p>
                  <div className="space-y-1.5">
                    {tipos.map(t => (
                      <div key={t.categoria} className="flex items-center gap-2 text-xs">
                        <span className="w-40 shrink-0 truncate text-gray-600">{t.categoria}</span>
                        <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-gray-100"><div className="h-full rounded-full bg-violet-500" style={{ width: `${Math.max(3, (t.mediana_min / maxTipo) * 100)}%` }} /></div>
                        <span className="w-24 shrink-0 text-right tabular-nums text-gray-700">{fmtMin(t.mediana_min)} <span className="text-gray-400">({t.amostras})</span></span>
                      </div>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Tempo típico do atendimento por mês</p>
                  <div className="flex h-32 items-end gap-2">
                    {resumo.meses.map(m => (
                      <div key={m.mes} className="flex flex-1 flex-col items-center justify-end gap-1">
                        <span className="text-[10px] tabular-nums text-gray-500">{fmtMin(m.mediana)}</span>
                        <div className="w-full rounded-t bg-emerald-500" style={{ height: `${Math.max(6, (m.mediana / maxMes) * 84)}px` }} title={`${m.n} atendimento(s)`} />
                        <span className="text-[10px] uppercase text-gray-400">{NOME_MES[Number(m.mes.slice(5)) - 1]}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              <p className="text-xs leading-relaxed text-gray-400">
                Fonte: planilha Master Serviços (fotos antes/depois de cada porta). Atendimento = da primeira foto à última no mesmo dia; atendimentos com menos de 3 min ou mais de 12 h foram descartados como erro de registro. Pouca amostra em alguns meses: leia como tendência, não como verdade absoluta.
              </p>
            </>)}
        </div>
          </div>
        )}
      </div>
    );
  }
  return (
    <div className="mb-3 rounded-xl border border-gray-200 bg-white">
      <button onClick={() => setAberto(a => !a)} className="flex w-full items-center justify-between gap-3 px-3 py-1.5 text-left">
        <span className="flex items-center gap-2 text-xs font-semibold text-gray-600">
          <span className="text-violet-600"><Timer className="h-3.5 w-3.5" /></span>
          Tempo médio de atendimento
          {!carregando && resumo.n > 0 && <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs font-bold text-violet-700">{fmtMin(resumo.media)}</span>}
        </span>
        <span className="flex items-center gap-3 text-xs text-gray-400">
          {!carregando && resumo.n > 0 && <span className="hidden sm:inline">{Math.round(resumo.minPorPorta)} min/porta · {resumo.n} atendimentos</span>}
          <ChevronDown className={cn("h-4 w-4 transition-transform", aberto && "rotate-180")} />
        </span>
      </button>
      {aberto && (
        <div className="space-y-5 border-t border-gray-100 p-4">
          {carregando ? <p className="text-sm text-gray-400">Carregando…</p>
            : semTabela || resumo.n === 0 ? <p className="text-sm text-gray-500">Sem dados ainda. Rode a migration <code>20261217_inteligencia_atendimento.sql</code> no Supabase.</p>
            : (<>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {itens.map(([t, v, s]) => (
                  <div key={t} className="rounded-lg border border-gray-100 bg-gray-50 p-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">{t}</p>
                    <p className="mt-1 text-xl font-bold text-gray-900">{v}</p>
                    <p className="text-xs text-gray-400">{s}</p>
                  </div>
                ))}
              </div>
              <div className="grid gap-5 lg:grid-cols-2">
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Tempo por tipo de serviço (por porta, mediana)</p>
                  <div className="space-y-1.5">
                    {tipos.map(t => (
                      <div key={t.categoria} className="flex items-center gap-2 text-xs">
                        <span className="w-40 shrink-0 truncate text-gray-600">{t.categoria}</span>
                        <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-gray-100"><div className="h-full rounded-full bg-violet-500" style={{ width: `${Math.max(3, (t.mediana_min / maxTipo) * 100)}%` }} /></div>
                        <span className="w-24 shrink-0 text-right tabular-nums text-gray-700">{fmtMin(t.mediana_min)} <span className="text-gray-400">({t.amostras})</span></span>
                      </div>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Tempo típico do atendimento por mês</p>
                  <div className="flex h-32 items-end gap-2">
                    {resumo.meses.map(m => (
                      <div key={m.mes} className="flex flex-1 flex-col items-center justify-end gap-1">
                        <span className="text-[10px] tabular-nums text-gray-500">{fmtMin(m.mediana)}</span>
                        <div className="w-full rounded-t bg-emerald-500" style={{ height: `${Math.max(6, (m.mediana / maxMes) * 84)}px` }} title={`${m.n} atendimento(s)`} />
                        <span className="text-[10px] uppercase text-gray-400">{NOME_MES[Number(m.mes.slice(5)) - 1]}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              <p className="text-xs leading-relaxed text-gray-400">
                Fonte: planilha Master Serviços (fotos antes/depois de cada porta). Atendimento = da primeira foto à última no mesmo dia; atendimentos com menos de 3 min ou mais de 12 h foram descartados como erro de registro. Pouca amostra em alguns meses: leia como tendência, não como verdade absoluta.
              </p>
            </>)}
        </div>
      )}
    </div>
  );
}
