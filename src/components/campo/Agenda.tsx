import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, ClipboardCheck, MapPin, Phone, Play, Wrench } from "lucide-react";
import { ViabilidadeDia } from "@/components/painel/ViabilidadeDia";
import { estimarMin, fmtMin } from "@/lib/viabilidade";
import { cn } from "@/lib/utils";
import { agendaLocal, listarServicosLocais, vistoriasLocais, type AtendimentoCache, type Servico, type VistoriaCache } from "@/lib/campoOffline";
import { ehVistoria, hojeISO, iniciarAtendimento, iniciarVistoria } from "@/lib/campoIniciar";

// Um compromisso (atendimento da agenda ou vistoria) no formato comum
export interface Compromisso {
  chave: string; origem: "atendimento" | "vistoria"; id: string; cliente: string; endereco: string | null; telefone: string | null;
  data: string | null; hora: string | null; titulo: string; tipo: "Serviço" | "Vistoria" | "Outro"; status: string; responsaveis: string[];
  atend?: AtendimentoCache; vist?: VistoriaCache;
}
const portasDe = (c: Compromisso) => (c.tipo === "Vistoria" && c.status !== "Cancelado" ? c.atend?.qtd_portas ?? null : null);

const dataLocal = (iso: string | null) => { // vistorias guardam timestamptz: converte para o dia local
  if (!iso) return null;
  if (iso.length <= 10) return iso;
  const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export function juntar(at: AtendimentoCache[], vs: VistoriaCache[]): Compromisso[] {
  const a: Compromisso[] = at.map(x => ({
    chave: `a:${x.id}`, origem: "atendimento", id: x.id, cliente: x.cliente_nome || x.titulo, endereco: x.endereco, telefone: null, data: dataLocal(x.data_agendada),
    hora: x.hora_inicio?.slice(0, 5) ?? null, titulo: x.atividade || x.titulo, tipo: ehVistoria(x) ? "Vistoria" : /servi/i.test(x.classificacao ?? "") || /retorno/i.test(x.classificacao ?? "") ? "Serviço" : "Outro",
    status: x.status, responsaveis: x.responsaveis ?? [], atend: x,
  }));
  const v: Compromisso[] = vs.map(x => ({
    chave: `v:${x.id}`, origem: "vistoria", id: x.id, cliente: x.cliente_nome, endereco: x.cliente_endereco, telefone: x.cliente_telefone, data: dataLocal(x.data_agendada),
    hora: x.data_agendada && x.data_agendada.length > 10 ? new Date(x.data_agendada).toTimeString().slice(0, 5) : null, titulo: "Vistoria técnica", tipo: "Vistoria",
    status: x.status === "em_andamento" ? "Em andamento" : x.status === "agendada" ? "Programado" : "Pendente", responsaveis: x.tecnico_nome ? [x.tecnico_nome] : [], vist: x,
  }));
  return [...a, ...v];
}

export function useCompromissos() {
  const [lista, setLista] = useState<Compromisso[]>([]);
  const [servicos, setServicos] = useState<Servico[]>([]);
  const recarregar = useCallback(async () => {
    const [a, v, s] = await Promise.all([agendaLocal(), vistoriasLocais(), listarServicosLocais()]);
    setLista(juntar(a, v)); setServicos(s);
  }, []);
  useEffect(() => { recarregar(); }, [recarregar]);
  return { lista, servicos, recarregar };
}

export const ehMeu = (c: Compromisso, nome: string | null) => {
  if (!nome) return true;
  const p = nome.trim().toLowerCase().split(/\s+/)[0];
  return c.responsaveis.length === 0 || c.responsaveis.some(r => r.toLowerCase().includes(p));
};

export function Cartao({ c, servicos, meuNome, onIniciar }: { c: Compromisso; servicos: Servico[]; meuNome: string | null; onIniciar: (id: string) => void }) {
  const local = servicos.find(s => (c.origem === "atendimento" ? s.atendimento_id === c.id : s.vistoria_id === c.id));
  const concluido = c.status === "Concluído" || local?.status === "finalizado";
  const hoje = hojeISO();
  const atrasado = !concluido && c.data !== null && c.data < hoje;
  const mapa = c.endereco ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(c.endereco)}` : null;

  async function iniciar() {
    const id = c.origem === "atendimento" ? await iniciarAtendimento(c.atend!, meuNome) : await iniciarVistoria(c.vist!, meuNome);
    onIniciar(id);
  }

  return (
    <div className={cn("rounded-xl border bg-white p-3 shadow-sm", atrasado ? "border-red-200" : "border-gray-200")}>
      <div className="flex items-start gap-2">
        <span className={cn("mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg", c.tipo === "Vistoria" ? "bg-blue-100 text-blue-700" : "bg-emerald-100 text-emerald-700")}>
          {c.tipo === "Vistoria" ? <ClipboardCheck className="h-4 w-4" /> : <Wrench className="h-4 w-4" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold leading-tight text-gray-900">{c.cliente}</p>
          <p className="text-xs font-semibold text-gray-700">{c.titulo}</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-gray-400">
            {c.hora && <span>{c.hora}</span>}
            {c.data && <span>{c.data.split("-").reverse().slice(0, 2).join("/")}</span>}
            {atrasado && <span className="font-bold text-red-500">atrasada</span>}
            {!c.data && <span>sem data</span>}
            {c.responsaveis.length > 0 && <span>{c.responsaveis.join(", ")}</span>}
          </p>
          {c.endereco && <p className="mt-1 text-[11px] text-gray-500">{c.endereco}</p>}
        </div>
      </div>
      <div className="mt-2 flex items-center gap-2">
        {mapa && <a href={mapa} target="_blank" rel="noreferrer" className="flex items-center gap-1 rounded-lg bg-gray-100 px-2.5 py-1.5 text-xs font-semibold text-gray-600"><MapPin className="h-3.5 w-3.5" />Mapa</a>}
        {c.telefone && <a href={`tel:${c.telefone}`} className="flex items-center gap-1 rounded-lg bg-gray-100 px-2.5 py-1.5 text-xs font-semibold text-gray-600"><Phone className="h-3.5 w-3.5" />Ligar</a>}
        {concluido
          ? <span className="ml-auto rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700">Concluído</span>
          : <button onClick={iniciar} className="ml-auto flex items-center gap-1.5 rounded-lg bg-[#1a6b2f] px-3.5 py-2 text-xs font-bold text-white"><Play className="h-3.5 w-3.5" />{local ? "Continuar" : c.tipo === "Vistoria" ? "Iniciar vistoria" : "Iniciar serviço"}</button>}
      </div>
    </div>
  );
}

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const DIAS_LONGOS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const DIAS_CURTOS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const daData = (k: string) => new Date(k + "T00:00:00");
const somaDias = (k: string, n: number) => { const d = daData(k); d.setDate(d.getDate() + n); return iso(d); };

// Linha do tempo de um compromisso: horário à esquerda, "pílula" colorida com ícone, detalhes e ações à direita.
function LinhaTempo({ c, servicos, meuNome, onIniciar, ultimo }: { c: Compromisso; servicos: Servico[]; meuNome: string | null; onIniciar: (id: string) => void; ultimo: boolean }) {
  const local = servicos.find(s => (c.origem === "atendimento" ? s.atendimento_id === c.id : s.vistoria_id === c.id));
  const concluido = c.status === "Concluído" || local?.status === "finalizado";
  const atrasado = !concluido && c.data !== null && c.data < hojeISO();
  const vist = c.tipo === "Vistoria";
  const cor = concluido ? "bg-[#3a3d3c] text-white/50" : atrasado ? "bg-[#e0786c] text-white" : vist ? "bg-[#5b8fd6] text-white" : "bg-[#4fae6c] text-white";
  const mapa = c.endereco ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(c.endereco)}` : null;
  const fim = c.atend?.hora_fim?.slice(0, 5);

  async function iniciar() {
    const id = c.origem === "atendimento" ? await iniciarAtendimento(c.atend!, meuNome) : await iniciarVistoria(c.vist!, meuNome);
    onIniciar(id);
  }

  return (
    <div className="flex gap-3">
      <span className="w-11 shrink-0 pt-1 text-right text-xs tabular-nums text-white/40">{c.hora ?? "—"}</span>
      <div className="flex shrink-0 flex-col items-center">
        <span className={cn("flex h-14 w-12 items-center justify-center rounded-full", cor)}>{vist ? <ClipboardCheck className="h-5 w-5" /> : <Wrench className="h-5 w-5" />}</span>
        {!ultimo && <span className="my-1 w-0.5 flex-1 bg-white/15" />}
      </div>
      <div className={cn("min-w-0 flex-1 pb-5", ultimo && "pb-2")}>
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-xs text-white/50">{c.hora ?? "sem hora"}{fim ? ` – ${fim}` : ""}{atrasado ? " · atrasada" : ""}</p>
            {portasDe(c) ? <span className="mb-0.5 inline-block rounded-full bg-indigo-500/20 px-2 py-0.5 text-[10px] font-semibold text-indigo-200">{portasDe(c)} portas · ≈ {fmtMin(estimarMin(portasDe(c)))}</span> : null}
            <p className={cn("text-base font-semibold leading-snug", concluido ? "text-white/40 line-through" : "text-white")}>{c.cliente}</p>
            <p className="text-sm font-medium text-white/80">{c.titulo}{c.responsaveis.length ? ` · ${c.responsaveis.join(", ")}` : ""}</p>
          </div>
          <span className={cn("mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2", concluido ? "border-[#4fae6c] bg-[#4fae6c] text-white" : vist ? "border-[#5b8fd6]" : "border-[#4fae6c]")}>{concluido && <Check className="h-3.5 w-3.5" />}</span>
        </div>
        {c.endereco && <p className="mt-1 text-[11px] text-white/40">{c.endereco}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {mapa && <a href={mapa} target="_blank" rel="noreferrer" className="flex h-10 items-center gap-1.5 rounded-full bg-white/10 px-4 text-xs font-semibold text-white/80 active:bg-white/20"><MapPin className="h-3.5 w-3.5" />Mapa</a>}
          {c.telefone && <a href={`tel:${c.telefone}`} className="flex h-10 items-center gap-1.5 rounded-full bg-white/10 px-4 text-xs font-semibold text-white/80 active:bg-white/20"><Phone className="h-3.5 w-3.5" />Ligar</a>}
          {!concluido && <button onClick={iniciar} className="ml-auto flex h-10 items-center gap-1.5 rounded-full bg-[#4fae6c] px-5 text-xs font-bold text-white active:opacity-80"><Play className="h-3.5 w-3.5" />{local ? "Continuar" : vist ? "Iniciar vistoria" : "Iniciar serviço"}</button>}
        </div>
      </div>
    </div>
  );
}

// Agenda: faixa da semana no topo e linha do tempo do dia escolhido (visual de agenda de celular).
// Só entra o que tem data na agenda da Logística (sem data = não aparece para o técnico).
export function Agenda({ meuNome, lista, servicos, onIniciar }: { meuNome: string | null; lista: Compromisso[]; servicos: Servico[]; onIniciar: (id: string) => void }) {
  const hoje = hojeISO();
  const [sel, setSel] = useState(hoje);
  const [soMeus, setSoMeus] = useState(true);
  const [mesAberto, setMesAberto] = useState(false);
  const toque = useRef<number | null>(null);

  const visiveis = useMemo(() => lista.filter(c => c.data && c.status !== "Cancelado" && (!soMeus || ehMeu(c, meuNome))), [lista, soMeus, meuNome]);
  const porData = useMemo(() => {
    const m = new Map<string, Compromisso[]>();
    visiveis.forEach(c => { const k = c.data!; m.set(k, [...(m.get(k) ?? []), c]); });
    m.forEach(v => v.sort((a, b) => (a.hora ?? "99").localeCompare(b.hora ?? "99")));
    return m;
  }, [visiveis]);

  const dSel = daData(sel);
  const semana = useMemo(() => { const ini = somaDias(sel, -dSel.getDay()); return Array.from({ length: 7 }, (_, i) => somaDias(ini, i)); }, [sel, dSel]);
  const doDia = porData.get(sel) ?? [];

  // próximos dias com compromisso (para quando o dia escolhido está vazio)
  const proximos = useMemo(() => [...porData.keys()].filter(k => k > sel).sort().slice(0, 3), [porData, sel]);

  const pontos = (k: string) => { const it = porData.get(k) ?? []; return { serv: it.some(c => c.tipo !== "Vistoria"), vist: it.some(c => c.tipo === "Vistoria") }; };

  // calendário do mês (aparece ao tocar no mês)
  const celulas = useMemo(() => {
    const ini = new Date(dSel.getFullYear(), dSel.getMonth(), 1);
    const total = new Date(dSel.getFullYear(), dSel.getMonth() + 1, 0).getDate();
    return [...Array(ini.getDay()).fill(null), ...Array.from({ length: total }, (_, i) => new Date(dSel.getFullYear(), dSel.getMonth(), i + 1))] as (Date | null)[];
  }, [dSel]);

  return (
    <div className="min-h-full bg-[#171918] pb-8 text-white" onTouchStart={e => { toque.current = e.touches[0].clientX; }}
      onTouchEnd={e => { if (toque.current == null) return; const dx = e.changedTouches[0].clientX - toque.current; toque.current = null; if (Math.abs(dx) > 70) setSel(somaDias(sel, dx < 0 ? 7 : -7)); }}>
      <div className="mx-auto max-w-3xl px-4 pt-4">
        <div className="flex items-center gap-2">
          <button onClick={() => setMesAberto(v => !v)} className="mr-auto text-left">
            <span className="text-3xl font-bold leading-tight">{MESES[dSel.getMonth()]} <span className="text-[#4fae6c]">{dSel.getFullYear()}</span></span>
          </button>
          {sel !== hoje && <button onClick={() => setSel(hoje)} className="h-9 rounded-full bg-white/10 px-4 text-xs font-bold active:bg-white/20">Hoje</button>}
          <button onClick={() => setSel(somaDias(sel, -7))} aria-label="Semana anterior" className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 active:bg-white/20"><ChevronLeft className="h-4 w-4" /></button>
          <button onClick={() => setSel(somaDias(sel, 7))} aria-label="Próxima semana" className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 active:bg-white/20"><ChevronRight className="h-4 w-4" /></button>
        </div>

        {mesAberto ? (
          <div className="mt-3 grid grid-cols-7 text-center">
            {DIAS_CURTOS.map(d => <span key={d} className="pb-1 text-[11px] text-white/40">{d}</span>)}
            {celulas.map((d, i) => {
              if (!d) return <span key={`v${i}`} />;
              const k = iso(d); const p = pontos(k);
              return (
                <button key={k} onClick={() => { setSel(k); setMesAberto(false); }} className="flex flex-col items-center py-1">
                  <span className={cn("flex h-10 w-10 items-center justify-center rounded-full text-sm font-semibold", k === sel ? "bg-[#e0786c] text-white" : k === hoje ? "ring-2 ring-[#4fae6c]" : "text-white/85")}>{d.getDate()}</span>
                  <span className="mt-0.5 flex h-1.5 gap-0.5">{p.serv && <span className="h-1.5 w-1.5 rounded-full bg-[#4fae6c]" />}{p.vist && <span className="h-1.5 w-1.5 rounded-full bg-[#5b8fd6]" />}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="mt-3 grid grid-cols-7 text-center">
            {semana.map(k => {
              const d = daData(k); const p = pontos(k);
              return (
                <button key={k} onClick={() => setSel(k)} className="flex flex-col items-center gap-1 py-1">
                  <span className="text-[11px] text-white/45">{DIAS_CURTOS[d.getDay()]}</span>
                  <span className={cn("flex h-11 w-11 items-center justify-center rounded-full text-base font-semibold", k === sel ? "bg-[#e0786c] text-white" : k === hoje ? "ring-2 ring-[#4fae6c]" : "text-white/85")}>{d.getDate()}</span>
                  <span className="flex h-1.5 gap-0.5">{p.serv && <span className="h-1.5 w-1.5 rounded-full bg-[#4fae6c]" />}{p.vist && <span className="h-1.5 w-1.5 rounded-full bg-[#5b8fd6]" />}</span>
                </button>
              );
            })}
          </div>
        )}

        <div className="mt-3 flex items-center gap-3 text-[11px] text-white/45">
          <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-[#4fae6c]" />Serviço</span>
          <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-[#5b8fd6]" />Vistoria</span>
          <label className="ml-auto flex items-center gap-1.5"><input type="checkbox" checked={soMeus} onChange={e => setSoMeus(e.target.checked)} className="h-4 w-4" />Só os meus</label>
        </div>
      </div>

      <div className="mx-auto mt-5 max-w-3xl rounded-t-[28px] bg-[#222524] px-4 pb-4 pt-5">
        <div className="mb-4 flex items-baseline gap-2">
          <h2 className="text-sm font-bold uppercase tracking-wide">{DIAS_LONGOS[dSel.getDay()]}, {dSel.getDate()}/{String(dSel.getMonth() + 1).padStart(2, "0")}</h2>
          {sel === hoje && <span className="rounded-full bg-[#4fae6c] px-2 py-0.5 text-[10px] font-bold">hoje</span>}
          <span className="ml-auto text-xs text-white/45">{doDia.length} compromisso{doDia.length !== 1 ? "s" : ""}</span>
        </div>
        <ViabilidadeDia className="mb-4" portas={doDia.map(portasDe)} />
        {doDia.length === 0 ? (
          <div className="py-8 text-center">
            <p className="text-sm text-white/50">Nada agendado neste dia.</p>
            {proximos.length > 0 && (
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {proximos.map(k => { const d = daData(k); return <button key={k} onClick={() => setSel(k)} className="rounded-full bg-white/10 px-4 py-2 text-xs font-semibold active:bg-white/20">{DIAS_CURTOS[d.getDay()]} {d.getDate()}/{String(d.getMonth() + 1).padStart(2, "0")} · {(porData.get(k) ?? []).length}</button>; })}
              </div>
            )}
          </div>
        ) : doDia.map((c, i) => <LinhaTempo key={c.chave} c={c} servicos={servicos} meuNome={meuNome} onIniciar={onIniciar} ultimo={i === doDia.length - 1} />)}
      </div>
    </div>
  );
}
