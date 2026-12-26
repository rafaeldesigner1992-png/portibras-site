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

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const DIAS_LONGOS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

// Agenda: calendário do mês inteiro + serviços agendados agrupados por data.
// Só entra o que tem data na agenda da Logística (sem data = não aparece para o técnico).
export function Agenda({ meuNome, lista, servicos, onIniciar }: { meuNome: string | null; lista: Compromisso[]; servicos: Servico[]; onIniciar: (id: string) => void }) {
  const hoje = hojeISO();
  const [mes, setMes] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [sel, setSel] = useState(hoje);
  const [soMeus, setSoMeus] = useState(true);

  const visiveis = useMemo(() => lista.filter(c => c.data && c.status !== "Cancelado" && (!soMeus || ehMeu(c, meuNome))), [lista, soMeus, meuNome]);
  const porData = useMemo(() => {
    const m = new Map<string, Compromisso[]>();
    visiveis.forEach(c => { const k = c.data!; m.set(k, [...(m.get(k) ?? []), c]); });
    m.forEach(v => v.sort((a, b) => (a.hora ?? "99").localeCompare(b.hora ?? "99")));
    return m;
  }, [visiveis]);

  // células do mês (semana começa no domingo, como no modelo)
  const celulas = useMemo(() => {
    const primeiro = mes.getDay();
    const total = new Date(mes.getFullYear(), mes.getMonth() + 1, 0).getDate();
    return [...Array(primeiro).fill(null), ...Array.from({ length: total }, (_, i) => new Date(mes.getFullYear(), mes.getMonth(), i + 1))] as (Date | null)[];
  }, [mes]);

  const prefixo = `${mes.getFullYear()}-${String(mes.getMonth() + 1).padStart(2, "0")}`;
  const doMes = visiveis.filter(c => c.data!.startsWith(prefixo));
  const nClientes = new Set(doMes.map(c => c.cliente.toLowerCase())).size;
  // Lista: do dia escolhido até o fim do mês exibido
  const inicioLista = sel.startsWith(prefixo) ? sel : `${prefixo}-01`;
  const grupos = [...porData.entries()].filter(([d]) => d.startsWith(prefixo) && d >= inicioLista).sort(([a], [b]) => a.localeCompare(b));

  const trocarMes = (delta: number) => {
    const novo = new Date(mes.getFullYear(), mes.getMonth() + delta, 1);
    setMes(novo);
    const ehAtual = novo.getFullYear() === new Date().getFullYear() && novo.getMonth() === new Date().getMonth();
    setSel(ehAtual ? hoje : iso(novo));
  };

  return (
    <div className="mx-auto max-w-3xl p-4">
      <div className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-gray-100">
        <div className="mb-3 flex items-center gap-2">
          <div className="mr-auto">
            <p className="text-lg font-bold leading-tight text-gray-900">{MESES[mes.getMonth()]} {mes.getFullYear()}</p>
            <p className="text-[11px] text-gray-500">{doMes.length} compromisso{doMes.length !== 1 ? "s" : ""} · {nClientes} cliente{nClientes !== 1 ? "s" : ""}</p>
          </div>
          <button onClick={() => trocarMes(-1)} className="rounded-full bg-gray-100 p-2 active:bg-gray-200"><ChevronLeft className="h-4 w-4" /></button>
          <button onClick={() => trocarMes(1)} className="rounded-full bg-gray-100 p-2 active:bg-gray-200"><ChevronRight className="h-4 w-4" /></button>
        </div>
        <div className="grid grid-cols-7 text-center">
          {["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SÁB"].map(d => <span key={d} className="pb-1 text-[10px] font-bold tracking-wide text-gray-400">{d}</span>)}
          {celulas.map((d, i) => {
            if (!d) return <span key={`v${i}`} />;
            const k = iso(d); const itens = porData.get(k) ?? [];
            const temServ = itens.some(c => c.tipo !== "Vistoria"); const temVist = itens.some(c => c.tipo === "Vistoria");
            const escolhido = k === sel;
            return (
              <button key={k} onClick={() => setSel(k)} className="flex flex-col items-center py-1">
                <span className={cn("flex h-9 w-9 items-center justify-center rounded-full text-sm font-semibold", escolhido ? "bg-[#1a6b2f] text-white shadow" : k === hoje ? "text-[#1a6b2f] ring-2 ring-[#1a6b2f]/40" : "text-gray-700")}>{d.getDate()}</span>
                <span className="mt-0.5 flex h-1.5 gap-0.5">
                  {temServ && <span className="h-1.5 w-1.5 rounded-full bg-[#1a6b2f]" />}
                  {temVist && <span className="h-1.5 w-1.5 rounded-full bg-blue-500" />}
                </span>
              </button>
            );
          })}
        </div>
        <div className="mt-2 flex items-center gap-3 text-[11px] text-gray-400">
          <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-[#1a6b2f]" />Serviço</span>
          <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-blue-500" />Vistoria</span>
          <label className="ml-auto flex items-center gap-1.5"><input type="checkbox" checked={soMeus} onChange={e => setSoMeus(e.target.checked)} />Só os meus</label>
        </div>
      </div>

      <div className="mt-5 space-y-5">
        {grupos.length === 0 && <p className="rounded-2xl border border-dashed border-gray-200 p-8 text-center text-sm text-gray-400">Nenhum serviço agendado a partir deste dia.</p>}
        {grupos.map(([data, itens]) => {
          const d = new Date(data + "T00:00:00");
          return (
            <section key={data}>
              <div className="mb-2 flex items-baseline gap-2">
                <h2 className={cn("text-sm font-bold uppercase tracking-wide", data === hoje ? "text-[#1a6b2f]" : "text-gray-800")}>{DIAS_LONGOS[d.getDay()]}, {d.getDate()}/{String(d.getMonth() + 1).padStart(2, "0")}</h2>
                {data === hoje && <span className="rounded-full bg-[#1a6b2f] px-2 py-0.5 text-[10px] font-bold text-white">hoje</span>}
                <span className="ml-auto text-[11px] text-gray-400">{itens.length} serviço{itens.length !== 1 ? "s" : ""}</span>
              </div>
              <div className="space-y-2 border-l-2 border-gray-200 pl-3">
                {itens.map(c => <Cartao key={c.chave} c={c} servicos={servicos} meuNome={meuNome} onIniciar={onIniciar} />)}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
