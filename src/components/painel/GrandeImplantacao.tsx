import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarClock, CheckCircle2, ChevronDown, KeyRound, Loader2, Lock, Plus, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

interface Projeto { id: string; titulo: string; status: "ativo" | "concluido"; concluido_em: string | null; horas_dia: number[] }
interface Dia { projeto_id: string; data: string; horas: number }
interface Etapa { projeto_id?: string | null; id: string; ordem: number; titulo: string; resumo: string | null; inicio: string; fim: string; depende_ids: string[]; cor: string }
interface Item { id: string; etapa_id: string; ordem: number; tipo: "tarefa" | "porta"; titulo: string; quem: string; caminho: string | null; prazo: string | null; feito: boolean; feito_em: string | null; horas?: number }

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
const isoDe = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const hojeISO = () => isoDe(new Date());
const SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const longo = (s: string) => parse(s).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });

export function GrandeImplantacao() {
  const [todasEtapas, setTodasEtapas] = useState<Etapa[]>([]);
  const [todosItens, setTodosItens] = useState<Item[]>([]);
  const [projetos, setProjetos] = useState<Projeto[]>([]);
  const [dias, setDias] = useState<Dia[]>([]);
  const [projetoId, setProjetoId] = useState<string>("grande-1");
  const [v2, setV2] = useState(true);
  const [novoDia, setNovoDia] = useState({ data: "", horas: "4" });
  const [carregando, setCarregando] = useState(true);
  const [semTabela, setSemTabela] = useState(false);
  const [fechadas, setFechadas] = useState<Record<string, boolean>>({});
  const [novos, setNovos] = useState<Record<string, string>>({});

  const carregar = useCallback(async () => {
    const [e, i, pj, dd] = await Promise.all([
      supabase.from("implantacao_etapas").select("*").order("ordem"),
      supabase.from("implantacao_itens").select("*").order("ordem").order("criado_em"),
      supabase.from("implantacao_projetos").select("*").order("criado_em"),
      supabase.from("implantacao_dias").select("*"),
    ]);
    if (e.error || i.error) setSemTabela(true);
    else {
      setSemTabela(false);
      setTodasEtapas((e.data ?? []) as Etapa[]);
      setTodosItens((i.data ?? []) as Item[]);
      if (pj.error || dd.error) setV2(false);
      else { setV2(true); setProjetos((pj.data ?? []) as Projeto[]); setDias((dd.data ?? []) as Dia[]); }
    }
    setCarregando(false);
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  const projeto = projetos.find(p => p.id === projetoId) ?? projetos[0] ?? null;
  const etapas = useMemo(() => (v2 && projeto ? todasEtapas.filter(x => x.projeto_id === projeto.id) : todasEtapas), [todasEtapas, projeto, v2]);
  const itens = useMemo(() => { const ids = new Set(etapas.map(x => x.id)); return todosItens.filter(x => ids.has(x.etapa_id)); }, [todosItens, etapas]);
  const setEtapas = (fn: (l: Etapa[]) => Etapa[]) => setTodasEtapas(l => { const ids = new Set(etapas.map(x => x.id)); const mine = fn(l.filter(x => ids.has(x.id))); return [...l.filter(x => !ids.has(x.id)), ...mine]; });
  const setItens = (fn: (l: Item[]) => Item[]) => setTodosItens(l => { const ids = new Set(etapas.map(x => x.id)); const mine = fn(l.filter(x => ids.has(x.etapa_id))); return [...l.filter(x => !ids.has(x.etapa_id)), ...mine]; });

  async function salvarHorasDia(idx: number, valor: string) {
    if (!projeto) return;
    const n = Math.max(0, Math.min(16, Number(valor.replace(",", ".")) || 0));
    const horas_dia = projeto.horas_dia.map((h, i) => (i === idx ? n : h));
    setProjetos(l => l.map(p => (p.id === projeto.id ? { ...p, horas_dia } : p)));
    await supabase.from("implantacao_projetos").update({ horas_dia }).eq("id", projeto.id);
  }
  async function addDia() {
    if (!projeto || !novoDia.data) return;
    const horas = Math.max(0, Number(novoDia.horas.replace(",", ".")) || 0);
    setDias(l => [...l.filter(d => !(d.projeto_id === projeto.id && d.data === novoDia.data)), { projeto_id: projeto.id, data: novoDia.data, horas }]);
    await supabase.from("implantacao_dias").upsert({ projeto_id: projeto.id, data: novoDia.data, horas });
    setNovoDia({ data: "", horas: "4" });
  }
  async function delDia(d: Dia) {
    setDias(l => l.filter(x => !(x.projeto_id === d.projeto_id && x.data === d.data)));
    await supabase.from("implantacao_dias").delete().eq("projeto_id", d.projeto_id).eq("data", d.data);
  }
  async function mudarHoras(it: Item, v: string) {
    const horas = Math.max(0, Number(v.replace(",", ".")) || 0);
    setItens(l => l.map(x => (x.id === it.id ? { ...x, horas } : x)));
    await supabase.from("implantacao_itens").update({ horas }).eq("id", it.id);
  }
  async function novaImplantacao() {
    const titulo = window.prompt("Nome da nova grande implantação:");
    if (!titulo?.trim()) return;
    const id = `grande-${Date.now()}`;
    const { data } = await supabase.from("implantacao_projetos").insert({ id, titulo: titulo.trim() }).select().single();
    if (data) { setProjetos(l => [...l, data as Projeto]); setProjetoId(id); }
  }
  async function concluirImplantacao() {
    if (!projeto) return;
    const volta = projeto.status === "concluido";
    if (!window.confirm(volta ? "Reabrir esta implantação?" : "Marcar esta grande implantação como concluída? Ela fica guardada como aba.")) return;
    const patch = { status: volta ? "ativo" : "concluido", concluido_em: volta ? null : hojeISO() };
    setProjetos(l => l.map(p => (p.id === projeto.id ? { ...p, ...patch } as Projeto : p)));
    await supabase.from("implantacao_projetos").update(patch).eq("id", projeto.id);
  }
  async function novaEtapa() {
    if (!projeto) return;
    const titulo = window.prompt("Nome da nova etapa:");
    if (!titulo?.trim()) return;
    const hoje0 = hojeISO();
    const row = { id: `${projeto.id}-${Date.now()}`, ordem: etapas.length + 1, titulo: titulo.trim(), resumo: "", inicio: hoje0, fim: isoDe(new Date(Date.now() + 14 * DIA)), depende_ids: [] as string[], cor: "violet", projeto_id: projeto.id };
    const { data } = await supabase.from("implantacao_etapas").insert(row).select().single();
    if (data) setTodasEtapas(l => [...l, data as Etapa]);
  }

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
    const { data } = await supabase.from("implantacao_itens").insert({ etapa_id: e.id, ordem, tipo: "tarefa", titulo, quem: "Rafael", prazo: e.fim, horas: 1 }).select().single();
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

  const previsao = useMemo(() => {
    if (!projeto || !v2) return null;
    const restante = itens.filter(i => !i.feito && i.tipo === "tarefa" && i.quem === "Rafael").reduce((a, i) => a + (i.horas ?? 0), 0);
    const extras = new Map(dias.filter(d => d.projeto_id === projeto.id).map(d => [d.data, d.horas]));
    const horasDe = (d: Date) => extras.get(isoDe(d)) ?? projeto.horas_dia[d.getDay()] ?? 0;
    const semana = projeto.horas_dia.reduce((a, b) => a + b, 0);
    let falta = restante; let diasUsados = 0; let ultimo: Date | null = null;
    const d = new Date(`${hoje}T12:00:00`);
    for (let n = 0; n < 800 && falta > 0; n++) {
      const h = horasDe(d);
      if (h > 0) { falta -= h; diasUsados++; ultimo = new Date(d); }
      d.setDate(d.getDate() + 1);
    }
    const piso = etapas.length ? etapas.map(e => e.fim).sort().at(-1)! : null;
    const porHoras = ultimo ? isoDe(ultimo) : hoje;
    const entrega = piso && piso > porHoras ? piso : porHoras;
    return { restante, semana, diasUsados, porHoras, piso, entrega, limitaPor: piso && piso > porHoras ? "espera" : "horas" };
  }, [projeto, v2, itens, dias, etapas, hoje]);

  if (carregando) return <Loader2 className="mx-auto my-10 h-5 w-5 animate-spin text-gray-300" />;
  if (semTabela) return <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">Para ativar este quadro, rode uma vez o arquivo <code>supabase/migrations/20270139_grande_implantacao.sql</code> no Supabase (SQL Editor → New query → colar → Run).</p>;

  return (
    <div className="space-y-4">
      {!v2 && <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">Para ligar abas de implantações, horas e cálculo de prazo, rode também <code>supabase/migrations/20270140_implantacao_agenda_projetos.sql</code> (SQL Editor → New query → colar → Run).</p>}
      {v2 && (
        <div className="flex flex-wrap items-center gap-2">
          {projetos.map(p => (
            <button key={p.id} onClick={() => setProjetoId(p.id)} className={cn("rounded-full border px-3 py-1 text-xs font-semibold", projeto?.id === p.id ? "border-violet-600 bg-violet-600 text-white" : "border-gray-200 bg-white text-gray-600")}>
              {p.status === "concluido" ? "✅ " : "🏗️ "}{p.titulo}
            </button>
          ))}
          <button onClick={novaImplantacao} className="flex items-center gap-1 rounded-full border border-dashed border-gray-300 px-3 py-1 text-xs text-gray-500 hover:border-violet-400"><Plus className="h-3 w-3" />Nova grande implantação</button>
          {projeto && <button onClick={concluirImplantacao} className="ml-auto rounded-full border border-emerald-300 px-3 py-1 text-xs font-semibold text-emerald-700">{projeto.status === "concluido" ? "Reabrir" : "Concluir esta implantação"}</button>}
        </div>
      )}
      {previsao && projeto && (
        <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
          <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-gray-500"><CalendarClock className="h-4 w-4" />Meus dias de trabalho e previsão de entrega</p>
          <div className="mt-2 grid grid-cols-7 gap-1.5">
            {SEMANA.map((n, i) => (
              <label key={n} className="text-center text-[11px] text-gray-500">{n}
                <input className="input-field mt-0.5 !px-1 !py-1 text-center text-xs" inputMode="decimal" value={String(projeto.horas_dia[i] ?? 0)} onChange={ev => salvarHorasDia(i, ev.target.value)} />
              </label>
            ))}
          </div>
          <p className="mt-1 text-[11px] text-gray-400">Horas que você consegue trabalhar em cada dia da semana (0 = não trabalha). Total: {previsao.semana} h por semana.</p>
          <div className="mt-2 flex flex-wrap items-end gap-2 text-[11px] text-gray-500">
            <label>Dia específico <input type="date" className="input-field !py-0.5 text-xs" value={novoDia.data} onChange={ev => setNovoDia(n => ({ ...n, data: ev.target.value }))} /></label>
            <label>Horas <input className="input-field !w-16 !py-0.5 text-center text-xs" value={novoDia.horas} onChange={ev => setNovoDia(n => ({ ...n, horas: ev.target.value }))} /></label>
            <button onClick={addDia} disabled={!novoDia.data} className="rounded-lg bg-violet-600 px-3 py-1 text-xs font-semibold text-white disabled:opacity-40">Marcar dia</button>
            {dias.filter(d => d.projeto_id === projeto.id).sort((a, b) => a.data.localeCompare(b.data)).map(d => (
              <span key={d.data} className="flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5">{curto(d.data)} · {d.horas} h<button onClick={() => delDia(d)} className="text-gray-400 hover:text-red-500" aria-label="Remover">×</button></span>
            ))}
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            <div className="rounded-xl bg-violet-500/10 p-2.5"><p className="text-[10px] uppercase text-gray-500">Suas horas que faltam</p><p className="text-xl font-bold text-violet-700">{previsao.restante} h</p><p className="text-[11px] text-gray-500">≈ {previsao.diasUsados} dias de trabalho</p></div>
            <div className="rounded-xl bg-sky-500/10 p-2.5"><p className="text-[10px] uppercase text-gray-500">Pelas suas horas</p><p className="text-xl font-bold text-sky-700">{longo(previsao.porHoras)}</p></div>
            <div className="rounded-xl bg-emerald-500/10 p-2.5"><p className="text-[10px] uppercase text-gray-500">Entrega estimada</p><p className="text-xl font-bold text-emerald-700">{longo(previsao.entrega)}</p><p className="text-[11px] text-gray-500">{previsao.limitaPor === "espera" ? "limitada por aprovações e janelas de espera" : "limitada pelas suas horas"}</p></div>
          </div>
          <p className="mt-2 text-[11px] text-gray-400">Conta só as horas de tarefas "Rafael" ainda não feitas (edite as horas de cada item abaixo). A data mínima vem do fim da última etapa, que reflete aprovações externas (Google, Meta) e observação das portas.</p>
        </div>
      )}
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
                          {v2 && it.tipo === "tarefa" && it.quem === "Rafael" && <input className="input-field !w-12 flex-shrink-0 !px-1 !py-0.5 text-center text-[11px]" value={String(it.horas ?? 0)} onChange={ev => mudarHoras(it, ev.target.value)} aria-label="Horas estimadas" title="Horas estimadas" />}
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
      {v2 && projeto && <button onClick={novaEtapa} className="flex items-center gap-1 rounded-lg border border-dashed border-gray-300 px-3 py-2 text-xs text-gray-500 hover:border-violet-400"><Plus className="h-3.5 w-3.5" />Adicionar etapa</button>}
    </div>
  );
}
