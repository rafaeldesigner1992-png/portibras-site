import { useEffect, useMemo, useState } from "react";
import { Camera, Loader2, MapPin, PackageCheck, Search, Truck, Wrench } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { hojeISO } from "@/lib/planoEntrega";
import { COLUNAS_ENTREGA, dataBR, horaBR, type Entrega } from "@/lib/entregas";
import { ComprovanteEntrega } from "./EntregasUI";

// Catálogo de tudo que a PORTIBRAS entrega: Serviço (ordens de serviço) e Fornecimento (materiais entregues).
type Tipo = "servico" | "fornecimento";
type Situacao = "entregue" | "aberto";
interface Linha {
  chave: string; tipo: Tipo; situacao: Situacao; rotuloSituacao: string;
  data: string;            // AAAA-MM-DD usado para filtrar/agrupar
  hora: string | null;
  cliente: string; descricao: string; endereco: string | null; detalhe: string | null;
  entrega?: Entrega;       // só Fornecimento
}
interface Atend { id: string; titulo: string; classificacao: string; status: string; data_agendada: string | null; hora_inicio: string | null; responsaveis: string[] | null; endereco: string | null; cliente_nome: string | null; atualizado_em: string }

const dia = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const PERIODOS: { k: string; r: string; faixa: () => [string, string] | null }[] = [
  { k: "tudo", r: "Todo o período", faixa: () => null },
  { k: "mes", r: "Este mês", faixa: () => { const n = new Date(); return [dia(new Date(n.getFullYear(), n.getMonth(), 1)), dia(new Date(n.getFullYear(), n.getMonth() + 1, 0))]; } },
  { k: "mesant", r: "Mês passado", faixa: () => { const n = new Date(); return [dia(new Date(n.getFullYear(), n.getMonth() - 1, 1)), dia(new Date(n.getFullYear(), n.getMonth(), 0))]; } },
  { k: "tri", r: "Trimestre", faixa: () => { const n = new Date(); const q = Math.floor(n.getMonth() / 3) * 3; return [dia(new Date(n.getFullYear(), q, 1)), dia(new Date(n.getFullYear(), q + 3, 0))]; } },
  { k: "ano", r: "Este ano", faixa: () => { const y = new Date().getFullYear(); return [`${y}-01-01`, `${y}-12-31`]; } },
  { k: "livre", r: "Escolher datas", faixa: () => null },
];
const mesExtenso = (ym: string) => { const [y, m] = ym.split("-"); return `${["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"][Number(m) - 1]} de ${y}`; };

export function EntregaveisAba() {
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [aviso, setAviso] = useState<string | null>(null);
  const [tipo, setTipo] = useState<"todos" | Tipo>("todos");
  const [sit, setSit] = useState<"todas" | Situacao>("todas");
  const [periodo, setPeriodo] = useState("tudo");
  const [de, setDe] = useState(""); const [ate, setAte] = useState("");
  const [busca, setBusca] = useState("");
  const [comprovante, setComprovante] = useState<Entrega | null>(null);

  useEffect(() => {
    let vivo = true;
    (async () => {
      setCarregando(true);
      const [ent, at] = await Promise.all([
        supabase.from("entregas").select(COLUNAS_ENTREGA).neq("status", "cancelada"),
        supabase.from("atendimentos").select("id, titulo, classificacao, status, data_agendada, hora_inicio, responsaveis, endereco, cliente_nome, atualizado_em").eq("classificacao", "Serviço").neq("status", "Cancelado"),
      ]);
      if (!vivo) return;
      const out: Linha[] = [];
      if (ent.error) setAviso("As entregas de fornecimento ainda não aparecem: falta rodar o SQL 20270101_entregas.sql."); else setAviso(null);
      ((ent.data ?? []) as Entrega[]).forEach(e => {
        const feita = e.status === "entregue";
        out.push({ chave: "f" + e.id, tipo: "fornecimento", situacao: feita ? "entregue" : "aberto", rotuloSituacao: feita ? "Entregue" : "Agendada",
          data: feita && e.entregue_em ? dia(new Date(e.entregue_em)) : e.data_agendada, hora: feita && e.entregue_em ? new Date(e.entregue_em).toTimeString().slice(0, 5) : e.hora_agendada,
          cliente: e.cliente_nome, descricao: e.itens?.split("\n")[0] || "Entrega de materiais", endereco: e.endereco, detalhe: feita && e.recebido_por ? `Recebido por ${e.recebido_por}` : e.recomendacao, entrega: e });
      });
      ((at.data ?? []) as Atend[]).forEach(a => {
        const feita = a.status === "Concluído";
        out.push({ chave: "s" + a.id, tipo: "servico", situacao: feita ? "entregue" : "aberto", rotuloSituacao: a.status === "Programado" ? "Programado" : a.status,
          data: a.data_agendada ?? a.atualizado_em.slice(0, 10), hora: a.hora_inicio, cliente: a.cliente_nome || a.titulo, descricao: a.titulo, endereco: a.endereco,
          detalhe: a.responsaveis?.length ? `Equipe: ${a.responsaveis.join(", ")}` : null });
      });
      setLinhas(out); setCarregando(false);
    })();
    return () => { vivo = false; };
  }, []);

  const faixa = periodo === "livre" ? (de || ate ? [de || "0000-01-01", ate || "9999-12-31"] as [string, string] : null) : PERIODOS.find(p => p.k === periodo)!.faixa();
  const filtradas = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return linhas
      .filter(l => (tipo === "todos" || l.tipo === tipo) && (sit === "todas" || l.situacao === sit))
      .filter(l => !faixa || (l.data >= faixa[0] && l.data <= faixa[1]))
      .filter(l => !q || `${l.cliente} ${l.descricao} ${l.endereco ?? ""}`.toLowerCase().includes(q))
      .sort((a, b) => b.data.localeCompare(a.data) || (b.hora ?? "").localeCompare(a.hora ?? ""));
  }, [linhas, tipo, sit, faixa, busca]);
  const porMes = useMemo(() => {
    const m = new Map<string, Linha[]>();
    filtradas.forEach(l => m.set(l.data.slice(0, 7), [...(m.get(l.data.slice(0, 7)) ?? []), l]));
    return [...m.entries()];
  }, [filtradas]);

  const base = linhas.filter(l => (sit === "todas" || l.situacao === sit) && (!faixa || (l.data >= faixa[0] && l.data <= faixa[1])));
  const nServ = base.filter(l => l.tipo === "servico").length, nForn = base.filter(l => l.tipo === "fornecimento").length;
  const hoje = hojeISO();

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2.5">
        {([["todos", "Total", base.length, "text-gray-900"], ["servico", "Serviços", nServ, "text-orange-600"], ["fornecimento", "Fornecimentos", nForn, "text-purple-600"]] as const).map(([k, r, n, cor]) => (
          <button key={k} onClick={() => setTipo(k)} className={cn("rounded-xl border bg-white p-3 text-left transition", tipo === k ? "border-[#1a6b2f] ring-1 ring-[#1a6b2f]/30" : "border-gray-200 hover:border-gray-300")}>
            <p className={cn("text-2xl font-black", cor)}>{n}</p><p className="text-[11px] font-semibold text-gray-500">{r}</p>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex gap-1 rounded-full bg-gray-100 p-1">
          {([["todas", "Todas"], ["entregue", "Entregues"], ["aberto", "Em aberto"]] as const).map(([k, r]) => (
            <button key={k} onClick={() => setSit(k)} className={cn("rounded-full px-3 py-1.5 text-xs font-semibold", sit === k ? "bg-white text-gray-900 shadow" : "text-gray-500")}>{r}</button>
          ))}
        </div>
        <select value={periodo} onChange={e => setPeriodo(e.target.value)} className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-700">
          {PERIODOS.map(p => <option key={p.k} value={p.k}>{p.r}</option>)}
        </select>
        {periodo === "livre" && (<>
          <input type="date" value={de} onChange={e => setDe(e.target.value)} className="rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs" aria-label="De" />
          <span className="text-xs text-gray-400">até</span>
          <input type="date" value={ate} onChange={e => setAte(e.target.value)} className="rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs" aria-label="Até" />
        </>)}
        <div className="relative ml-auto min-w-[10rem] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" />
          <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar cliente ou endereço" className="w-full rounded-lg border border-gray-200 bg-white py-2 pl-9 pr-3 text-xs text-gray-900" />
        </div>
      </div>

      {aviso && <p className="rounded-lg bg-amber-50 p-2.5 text-xs font-medium text-amber-700">{aviso}</p>}
      {carregando && <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-gray-300" /></div>}
      {!carregando && porMes.length === 0 && <p className="rounded-xl border border-dashed border-gray-300 p-10 text-center text-sm text-gray-500">Nenhum entregável neste filtro.</p>}

      {porMes.map(([ym, itens]) => (
        <section key={ym}>
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-500">{mesExtenso(ym)} <span className="font-medium text-gray-400">· {itens.length}</span></h3>
          <div className="divide-y divide-gray-100 overflow-hidden rounded-xl border border-gray-200 bg-white">
            {itens.map(l => (
              <div key={l.chave} className="flex items-start gap-3 px-3.5 py-3">
                <div className="w-14 shrink-0 pt-0.5 text-center">
                  <p className="text-base font-black leading-none text-gray-900">{l.data.slice(8, 10)}</p>
                  <p className="text-[10px] font-semibold uppercase text-gray-400">{["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"][Number(l.data.slice(5, 7)) - 1]}</p>
                  {l.hora && <p className="mt-0.5 text-[10px] text-gray-400">{horaBR(l.hora)}</p>}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold", l.tipo === "servico" ? "bg-orange-100 text-orange-700" : "bg-purple-100 text-purple-700")}>
                      {l.tipo === "servico" ? <Wrench className="h-3 w-3" /> : <Truck className="h-3 w-3" />}{l.tipo === "servico" ? "Serviço" : "Fornecimento"}
                    </span>
                    <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold", l.situacao === "entregue" ? "bg-emerald-100 text-emerald-700" : l.data < hoje ? "bg-red-100 text-red-600" : "bg-amber-100 text-amber-700")}>{l.rotuloSituacao}</span>
                  </div>
                  <p className="mt-1 truncate text-sm font-bold text-gray-900">{l.cliente}</p>
                  {l.descricao && l.descricao !== l.cliente && <p className="truncate text-xs text-gray-600">{l.descricao}</p>}
                  {l.endereco && <p className="mt-0.5 flex items-start gap-1 text-[11px] text-gray-400"><MapPin className="mt-0.5 h-3 w-3 shrink-0" />{l.endereco}</p>}
                  {l.detalhe && <p className="mt-0.5 flex items-center gap-1 text-[11px] text-gray-500">{l.tipo === "fornecimento" && l.situacao === "entregue" && <PackageCheck className="h-3 w-3 text-emerald-600" />}{l.detalhe}</p>}
                </div>
                {l.entrega && l.situacao === "entregue" && (
                  <button onClick={() => setComprovante(l.entrega!)} className="flex shrink-0 items-center gap-1 rounded-md bg-[#1a6b2f]/10 px-2.5 py-1.5 text-[11px] font-semibold text-[#1a6b2f]"><Camera className="h-3 w-3" />Comprovante</button>
                )}
              </div>
            ))}
          </div>
        </section>
      ))}
      {comprovante && <ComprovanteEntrega e={comprovante} onFechar={() => setComprovante(null)} />}
    </div>
  );
}
