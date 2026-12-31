import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, ChevronDown, KeyRound, Loader2, Lock, Plus, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

interface Etapa { id: string; ordem: number; titulo: string; resumo: string | null; inicio: string; fim: string; depende_ids: string[]; cor: string }
interface Item { id: string; etapa_id: string; ordem: number; tipo: "tarefa" | "porta"; titulo: string; quem: string; caminho: string | null; prazo: string | null; feito: boolean; feito_em: string | null }

const DIA = 864e5;
const CORES: Record<string, { barra: string; suave: string; texto: string; borda: string }> = {
  violet: { barra: "bg-violet-500", suave: "bg-violet-500/15", texto: "text-violet-600", borda: "border-violet-300" },
  sky: { barra: "bg-sky-500", suave: "bg-sky-500/15", texto: "text-sky-600", borda: "border-sky-300" },
  emerald: { barra: "bg-emerald-500", suave: "bg-emerald-500/15", texto: "text-emerald-600", borda: "border-emerald-300" },
  teal: { barra: "bg-teal-500", suave: "bg-teal-500/15", texto: "text-teal-600", borda: "border-teal-300" },
  indigo: { barra: "bg-indigo-500", suave: "bg-indigo-500/15", texto: "text-indigo-600", borda: "border-indigo-300" },
  amber: { barra: "bg-amber-500", suave: "bg-amber-500/15", texto: "text-amber-600", borda: "border-amber-300" },
  rose: { barra: "bg-rose-500", suave: "bg-rose-500/15", texto: "text-rose-600", borda: "border-rose-300" },
  orange: { barra: "bg-orange-500", suave: "bg-orange-500/15", texto: "text-orange-600", borda: "border-orange-300" },
};
const corDe = (c: string) => CORES[c] ?? CORES.violet!;
const QUEM: Record<string, string> = { Rafael: "bg-violet-500/15 text-violet-600", Claude: "bg-sky-500/15 text-sky-600", Externo: "bg-gray-500/15 text-gray-500" };

const parse = (s: string) => new Date(`${s}T12:00:00`);
const curto = (s: string | null) => (s ? s.split("-").reverse().slice(0, 2).join("/") : "—");
const hojeISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

export function GrandeImplantacao() {
  const [etapas, setEtapas] = useState<Etapa[]>([]);
  const [itens, setItens] = useState<Item[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [semTabela, setSemTabela] = useState(false);
  const [fechadas, setFechadas] = useState<Record<string, boolean>>({});
  const [novos, setNovos] = useState<Record<string, string>>({});

  const carregar = useCallback(async () => {
    const [e, i] = await Promise.all([
      supabase.from("implantacao_etapas").select("*").order("ordem"),
      supabase.from("implantacao_itens").select("*").order("ordem").order("criado_em"),
    ]);
    if (e.error || i.error) setSemTabela(true);
    else { setSemTabela(false); setEtapas((e.data ?? []) as Etapa[]); setItens((i.data ?? []) as Item[]); }
    setCarregando(false);
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  async function alternar(it: Item) {
    const feito = !it.feito;
    const feito_em = feito ? hojeISO() : null;
    setItens(l => l.map(x => (x.id === it.id ? { ...x, feito, feito_em } : x)));
    await supabase.from("implantacao_itens").update({ feito, feito_em }).eq("id", it.id);
  }
  async function mudarPrazo(it: Item, prazo: string) {
    setItens(l => l.map(x => (x.id === it.id ? { ...x, prazo: prazo || null } : x)));
    await supabase.from("implantacao_itens").update({ prazo: prazo || null }).eq("id", it.id);
  }
  async function mudarEtapa(e: Etapa, campo: "inicio" | "fim", valor: string) {
    if (!valor) return;
    setEtapas(l => l.map(x => (x.id === e.id ? { ...x, [campo]: valor } : x)));
    await supabase.from("implantacao_etapas").update({ [campo]: valor }).eq("id", e.id);
  }
  async function adicionar(e: Etapa) {
    const titulo = (novos[e.id] ?? "").trim();
    if (!titulo) return;
    const ordem = (itens.filter(x => x.etapa_id === e.id).at(-1)?.ordem ?? 0) + 1;
    const { data } = await supabase.from("implantacao_itens").insert({ etapa_id: e.id, ordem, tipo: "tarefa", titulo, quem: "Rafael", prazo: e.fim }).select().single();
    if (data) setItens(l => [...l, data as Item]);
    setNovos(n => ({ ...n, [e.id]: "" }));
  }
  async function excluir(it: Item) {
    if (!window.confirm("Excluir este item do quadro?")) return;
    setItens(l => l.filter(x => x.id !== it.id));
    await supabase.from("implantacao_itens").delete().eq("id", it.id);
  }

  const hoje = hojeISO();
  const porEtapa = useMemo(() => {
    const m: Record<string, Item[]> = {};
    for (const it of itens) (m[it.etapa_id] ??= []).push(it);
    return m;
  }, [itens]);

  const resumo = useMemo(() => {
    const info: Record<string, { total: number; feitos: number; liberada: boolean; concluida: boolean }> = {};
    for (const e of etapas) {
      const l = porEtapa[e.id] ?? [];
      const portas = l.filter(x => x.tipo === "porta");
      const feitos = l.filter(x => x.feito).length;
      const liberada = portas.length > 0 ? portas.every(x => x.feito) : l.length > 0 && feitos === l.length;
      info[e.id] = { total: l.length, feitos, liberada, concluida: l.length > 0 && feitos === l.length };
    }
    return info;
  }, [etapas, porEtapa]);

  const grade = useMemo(() => {
    if (etapas.length === 0) return null;
    const base = Math.min(...etapas.map(e => parse(e.inicio).getTime()));
    const fim = Math.max(...etapas.map(e => parse(e.fim).getTime()));
    const semanas = Math.max(1, Math.ceil(((fim - base) / DIA + 1) / 7));
    const idx = (s: string) => Math.max(0, Math.floor((parse(s).getTime() - base) / (7 * DIA)));
    const th = Math.floor((parse(hoje).getTime() - base) / (7 * DIA));
    return { base, semanas, idx, th, cabecalho: Array.from({ length: semanas }, (_, i) => new Date(base + i * 7 * DIA)) };
  }, [etapas, hoje]);

  const bloqueadaPor = (e: Etapa) => e.depende_ids.filter(d => !(resumo[d]?.liberada)).map(d => etapas.find(x => x.id === d)?.titulo ?? d);

  const totalItens = itens.length;
  const totalFeitos = itens.filter(i => i.feito).length;
  const pct = totalItens ? Math.round((totalFeitos / totalItens) * 100) : 0;
  const proximos = useMemo(() => {
    const livres = new Set(etapas.filter(e => e.depende_ids.every(d => resumo[d]?.liberada)).map(e => e.id));
    return itens.filter(i => !i.feito && livres.has(i.etapa_id) && i.tipo === "tarefa")
      .sort((a, b) => (a.prazo ?? "9999").localeCompare(b.prazo ?? "9999")).slice(0, 6);
  }, [etapas, itens, resumo]);

  if (carregando) return <Loader2 className="mx-auto my-10 h-5 w-5 animate-spin text-gray-300" />;
  if (semTabela) return <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">Para ativar este quadro, rode uma vez o arquivo <code>supabase/migrations/20270139_grande_implantacao.sql</code> no Supabase (SQL Editor → New query → colar → Run).</p>;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 lg:grid-cols-[1fr_2fr]">
        <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-wide text-gray-500">Progresso geral</p>
          <p className="mt-1 text-3xl font-bold text-gray-900">{pct}%</p>
          <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-gray-100"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} /></div>
          <p className="mt-2 text-xs text-gray-500">{totalFeitos} de {totalItens} itens · {grade && grade.th >= 0 ? `hoje é a semana ${Math.min(grade.th + 1, grade.semanas)} de ${grade.semanas}` : "ainda não começou"}</p>
          <p className="mt-1 text-[11px] text-gray-400">Marque a caixinha ao concluir; as datas podem ser mudadas em cada item.</p>
        </div>
        <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-wide text-gray-500">Próximos passos (por prazo)</p>
          <ul className="mt-2 space-y-1">
            {proximos.map(i => (
              <li key={i.id} className="flex items-center gap-2 text-sm">
                <button onClick={() => alternar(i)} className="h-4 w-4 flex-shrink-0 rounded border border-gray-300 hover:border-emerald-500" aria-label="Marcar como feito" />
                <span className="flex-1 text-gray-800">{i.titulo}</span>
                <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold", QUEM[i.quem] ?? QUEM.Externo)}>{i.quem}</span>
                <span className="w-12 text-right text-[11px] text-gray-400">{curto(i.prazo)}</span>
              </li>
            ))}
            {proximos.length === 0 && <li className="text-sm text-gray-400">Nada pendente nas etapas liberadas.</li>}
          </ul>
        </div>
      </div>

      {grade && (
        <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white p-3 shadow-sm">
          <div className="min-w-[860px]">
            <div className="grid items-end" style={{ gridTemplateColumns: `200px repeat(${grade.semanas}, minmax(40px, 1fr))` }}>
              <span className="pb-1 text-[11px] font-bold uppercase tracking-wide text-gray-500">Etapa</span>
              {grade.cabecalho.map((d, i) => (
                <span key={i} className={cn("border-l border-gray-100 px-1 pb-1 text-center text-[10px]", i === grade.th ? "bg-amber-100 font-bold text-amber-700" : "text-gray-400")}>
                  S{i + 1}<br />{String(d.getDate()).padStart(2, "0")}/{String(d.getMonth() + 1).padStart(2, "0")}
                </span>
              ))}
            </div>
            {etapas.map(e => {
              const c = corDe(e.cor);
              const r = resumo[e.id];
              const p = r && r.total ? Math.round((r.feitos / r.total) * 100) : 0;
              return (
                <div key={e.id} className="grid items-center border-t border-gray-100" style={{ gridTemplateColumns: `200px repeat(${grade.semanas}, minmax(40px, 1fr))` }}>
                  <button onClick={() => document.getElementById(`impl-${e.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" })} className="py-2 pr-2 text-left text-xs font-semibold leading-snug text-gray-700 hover:underline" style={{ gridRow: 1, gridColumn: 1 }}>{e.titulo}</button>
                  {grade.cabecalho.map((_, i) => <span key={i} className={cn("h-9 border-l border-gray-100", i === grade.th && "bg-amber-50")} style={{ gridRow: 1, gridColumn: i + 2 }} />)}
                  <div className={cn("relative z-10 my-1 flex h-6 items-center overflow-hidden rounded-md", c.suave)} style={{ gridRow: 1, gridColumn: `${grade.idx(e.inicio) + 2} / ${Math.min(grade.idx(e.fim), grade.semanas - 1) + 3}` }} title={`${curto(e.inicio)} a ${curto(e.fim)} · ${p}%`}>
                    <div className={cn("absolute inset-y-0 left-0", c.barra)} style={{ width: `${p}%`, opacity: 0.85 }} />
                    <span className="relative px-2 text-[10px] font-bold text-gray-800">{p}%</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="grid gap-3 xl:grid-cols-2">
        {etapas.map(e => {
          const c = corDe(e.cor);
          const lista = porEtapa[e.id] ?? [];
          const r = resumo[e.id] ?? { total: 0, feitos: 0, liberada: false, concluida: false };
          const p = r.total ? Math.round((r.feitos / r.total) * 100) : 0;
          const espera = bloqueadaPor(e);
          const fechada = fechadas[e.id] ?? r.concluida;
          return (
            <section id={`impl-${e.id}`} key={e.id} className={cn("scroll-mt-4 rounded-2xl border bg-white shadow-sm", c.borda)}>
              <button onClick={() => setFechadas(f => ({ ...f, [e.id]: !fechada }))} className={cn("flex w-full items-start gap-2 rounded-t-2xl p-3 text-left", c.suave)}>
                <div className="flex-1">
                  <h3 className={cn("text-sm font-bold", c.texto)}>{e.titulo}</h3>
                  <p className="mt-0.5 text-xs text-gray-600">{e.resumo}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {r.concluida
                      ? <span className="flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-600"><CheckCircle2 className="h-3 w-3" />Concluída</span>
                      : espera.length > 0
                        ? <span className="flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-700"><Lock className="h-3 w-3" />Aguardando: {espera.join(", ")}</span>
                        : <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-600">Liberada para executar</span>}
                    <span className="text-[10px] text-gray-500">{r.feitos}/{r.total} itens</span>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/70"><div className={cn("h-full rounded-full", c.barra)} style={{ width: `${p}%` }} /></div>
                </div>
                <ChevronDown className={cn("mt-1 h-4 w-4 flex-shrink-0 text-gray-400 transition-transform", !fechada && "rotate-180")} />
              </button>
              {!fechada && (
                <div className="space-y-2 p-3">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-gray-500">
                    <label className="flex items-center gap-1">Início <input type="date" className="input-field !py-0.5 text-xs" value={e.inicio} onChange={ev => mudarEtapa(e, "inicio", ev.target.value)} /></label>
                    <label className="flex items-center gap-1">Fim <input type="date" className="input-field !py-0.5 text-xs" value={e.fim} onChange={ev => mudarEtapa(e, "fim", ev.target.value)} /></label>
                  </div>
                  <ul className="space-y-1.5">
                    {lista.map(it => (
                      <li key={it.id} className={cn("rounded-lg border p-2", it.tipo === "porta" ? "border-amber-300 bg-amber-50/70" : "border-gray-100 bg-gray-50/60")}>
                        <div className="flex items-start gap-2">
                          <input type="checkbox" checked={it.feito} onChange={() => alternar(it)} className="mt-0.5 h-4 w-4 flex-shrink-0 cursor-pointer accent-emerald-600" />
                          <div className="min-w-0 flex-1">
                            <p className={cn("text-[13px] leading-snug", it.feito ? "text-gray-400 line-through" : "text-gray-800")}>
                              {it.tipo === "porta" && <KeyRound className="mr-1 inline h-3.5 w-3.5 text-amber-600" />}
                              {it.tipo === "porta" && <b className="mr-1 text-amber-700">Para liberar a próxima etapa:</b>}
                              {it.titulo}
                            </p>
                            {it.caminho && <p className="mt-0.5 text-[11px] text-gray-500">Onde: {it.caminho}</p>}
                            {it.feito && it.feito_em && <p className="mt-0.5 text-[10px] text-emerald-600">Feito em {curto(it.feito_em)}</p>}
                          </div>
                          <span className={cn("flex-shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold", QUEM[it.quem] ?? QUEM.Externo)}>{it.quem}</span>
                          <input type="date" className="input-field !w-[7.2rem] flex-shrink-0 !py-0.5 text-[11px]" value={it.prazo ?? ""} onChange={ev => mudarPrazo(it, ev.target.value)} aria-label="Prazo" />
                          <button onClick={() => excluir(it)} className="flex-shrink-0 text-gray-300 hover:text-red-500" aria-label="Excluir"><Trash2 className="h-3.5 w-3.5" /></button>
                        </div>
                      </li>
                    ))}
                  </ul>
                  <div className="flex gap-1.5">
                    <input className="input-field flex-1 text-xs" placeholder="Adicionar tarefa nesta etapa" value={novos[e.id] ?? ""} onChange={ev => setNovos(n => ({ ...n, [e.id]: ev.target.value }))} onKeyDown={ev => { if (ev.key === "Enter") void adicionar(e); }} />
                    <button onClick={() => adicionar(e)} disabled={!(novos[e.id] ?? "").trim()} className="flex items-center gap-1 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"><Plus className="h-3.5 w-3.5" />Adicionar</button>
                  </div>
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
