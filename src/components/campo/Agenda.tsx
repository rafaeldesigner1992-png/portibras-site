import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, ClipboardCheck, MapPin, Phone, Play, Wrench } from "lucide-react";
import { cn } from "@/lib/utils";
import { agendaLocal, listarServicosLocais, vistoriasLocais, type AtendimentoCache, type Servico, type VistoriaCache } from "@/lib/campoOffline";
import { ehVistoria, hojeISO, iniciarAtendimento, iniciarVistoria } from "@/lib/campoIniciar";

// Um compromisso (atendimento da agenda ou vistoria) no formato comum
export interface Compromisso {
  chave: string; origem: "atendimento" | "vistoria"; id: string; cliente: string; endereco: string | null; telefone: string | null;
  data: string | null; hora: string | null; titulo: string; tipo: "Serviço" | "Vistoria" | "Outro"; status: string; responsaveis: string[];
  atend?: AtendimentoCache; vist?: VistoriaCache;
}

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
          <p className="text-xs text-gray-500">{c.titulo}</p>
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

const segunda = (d: Date) => { const x = new Date(d); const w = (x.getDay() + 6) % 7; x.setDate(x.getDate() - w); x.setHours(0, 0, 0, 0); return x; };
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const DIAS = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];

export function Agenda({ meuNome, lista, servicos, onIniciar }: { meuNome: string | null; lista: Compromisso[]; servicos: Servico[]; onIniciar: (id: string) => void }) {
  const [ini, setIni] = useState(() => segunda(new Date()));
  const [soMeus, setSoMeus] = useState(true);
  const hoje = hojeISO();

  const dias = useMemo(() => Array.from({ length: 7 }, (_, i) => { const d = new Date(ini); d.setDate(d.getDate() + i); return d; }), [ini]);
  const visiveis = lista.filter(c => c.status !== "Cancelado" && (!soMeus || ehMeu(c, meuNome)));
  const porDia = (d: Date) => visiveis.filter(c => c.data === iso(d)).sort((a, b) => (a.hora ?? "99").localeCompare(b.hora ?? "99"));
  const semana = dias.flatMap(porDia);
  const clientes = new Set(semana.map(c => c.cliente.toLowerCase())).size;
  const [sel, setSel] = useState<string>(() => (iso(new Date())));
  useEffect(() => { const h = iso(segunda(new Date())); if (iso(ini) === h) setSel(hoje); else setSel(iso(ini)); }, [ini, hoje]);

  const fim = new Date(ini); fim.setDate(fim.getDate() + 6);
  const rotulo = `${ini.getDate()}/${ini.getMonth() + 1} a ${fim.getDate()}/${fim.getMonth() + 1}`;
  const doDia = visiveis.filter(c => c.data === sel).sort((a, b) => (a.hora ?? "99").localeCompare(b.hora ?? "99"));

  return (
    <div className="mx-auto max-w-3xl p-4">
      <div className="mb-3 flex items-center gap-2">
        <button onClick={() => { const d = new Date(ini); d.setDate(d.getDate() - 7); setIni(d); }} className="rounded-lg bg-gray-100 p-2"><ChevronLeft className="h-4 w-4" /></button>
        <div className="flex-1 text-center">
          <p className="text-sm font-bold text-gray-900">Semana {rotulo}</p>
          <p className="text-[11px] text-gray-500">{semana.length} compromisso{semana.length !== 1 ? "s" : ""} · {clientes} cliente{clientes !== 1 ? "s" : ""}</p>
        </div>
        <button onClick={() => { const d = new Date(ini); d.setDate(d.getDate() + 7); setIni(d); }} className="rounded-lg bg-gray-100 p-2"><ChevronRight className="h-4 w-4" /></button>
      </div>

      <div className="mb-3 grid grid-cols-7 gap-1">
        {dias.map((d, i) => {
          const n = porDia(d).length; const k = iso(d);
          return (
            <button key={k} onClick={() => setSel(k)} className={cn("flex flex-col items-center rounded-xl py-2 text-center", sel === k ? "bg-[#1a6b2f] text-white" : k === hoje ? "bg-emerald-50 text-[#1a6b2f]" : "bg-white text-gray-600 ring-1 ring-gray-100")}>
              <span className="text-[10px] font-semibold uppercase">{DIAS[i].slice(0, 3)}</span>
              <span className="text-base font-bold leading-tight">{d.getDate()}</span>
              <span className={cn("mt-0.5 h-1.5 w-1.5 rounded-full", n ? (sel === k ? "bg-white" : "bg-[#1a6b2f]") : "bg-transparent")} />
            </button>
          );
        })}
      </div>

      <label className="mb-3 flex items-center gap-2 text-xs text-gray-500"><input type="checkbox" checked={soMeus} onChange={e => setSoMeus(e.target.checked)} />Só os meus compromissos</label>

      <p className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-400">{DIAS[(new Date(sel + "T00:00:00").getDay() + 6) % 7]}, {sel.split("-").reverse().slice(0, 2).join("/")}{sel === hoje ? " · hoje" : ""}</p>
      <div className="space-y-2">
        {doDia.length === 0 && <p className="rounded-xl border border-dashed border-gray-200 p-8 text-center text-sm text-gray-400">Nada agendado neste dia.</p>}
        {doDia.map(c => <Cartao key={c.chave} c={c} servicos={servicos} meuNome={meuNome} onIniciar={onIniciar} />)}
      </div>
    </div>
  );
}
