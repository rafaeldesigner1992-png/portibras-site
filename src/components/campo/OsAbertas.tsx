import { useState } from "react";
import { cn } from "@/lib/utils";
import { hojeISO } from "@/lib/campoIniciar";
import type { Servico } from "@/lib/campoOffline";
import { Cartao, ehMeu, type Compromisso } from "@/components/campo/Agenda";

// OS (serviços e vistorias) ainda não concluídas, atrasadas primeiro.
export function OsAbertas({ meuNome, lista, servicos, onIniciar }: { meuNome: string | null; lista: Compromisso[]; servicos: Servico[]; onIniciar: (id: string) => void }) {
  const [tipo, setTipo] = useState<"todas" | "Serviço" | "Vistoria">("todas");
  const [soMeus, setSoMeus] = useState(false);
  const hoje = hojeISO();

  const abertas = lista
    .filter(c => !!c.data && ["Programado", "Em andamento", "Pendente"].includes(c.status))
    .filter(c => !servicos.some(s => s.status === "finalizado" && (c.origem === "atendimento" ? s.atendimento_id === c.id : s.vistoria_id === c.id)))
    .filter(c => (tipo === "todas" ? true : c.tipo === tipo))
    .filter(c => !soMeus || ehMeu(c, meuNome))
    .sort((a, b) => {
      const da = a.data ?? "9999-99-99", db = b.data ?? "9999-99-99";
      return da === db ? (a.hora ?? "99").localeCompare(b.hora ?? "99") : da.localeCompare(db);
    });

  const atrasadas = abertas.filter(c => c.data && c.data < hoje).length;
  const nServ = lista.filter(c => !!c.data && ["Programado", "Em andamento", "Pendente"].includes(c.status) && c.tipo !== "Vistoria").length;
  const nVist = lista.filter(c => !!c.data && ["Programado", "Em andamento", "Pendente"].includes(c.status) && c.tipo === "Vistoria").length;

  return (
    <div className="mx-auto max-w-3xl p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {([["todas", `Todas (${nServ + nVist})`], ["Serviço", `Serviços (${nServ})`], ["Vistoria", `Vistorias (${nVist})`]] as const).map(([k, r]) => (
          <button key={k} onClick={() => setTipo(k)} className={cn("rounded-full px-3 py-1.5 text-xs font-semibold", tipo === k ? "bg-[#1a6b2f] text-white" : "bg-gray-100 text-gray-600")}>{r}</button>
        ))}
      </div>
      <label className="mb-3 flex items-center gap-2 text-xs text-gray-500"><input type="checkbox" checked={soMeus} onChange={e => setSoMeus(e.target.checked)} />Só as minhas{atrasadas > 0 && <span className="ml-auto font-bold text-red-500">{atrasadas} atrasada{atrasadas !== 1 ? "s" : ""}</span>}</label>
      <div className="space-y-2">
        {abertas.length === 0 && <p className="rounded-xl border border-dashed border-gray-200 p-8 text-center text-sm text-gray-400">Nenhuma OS agendada em aberto.</p>}
        {abertas.map(c => <Cartao key={c.chave} c={c} servicos={servicos} meuNome={meuNome} onIniciar={onIniciar} />)}
      </div>
    </div>
  );
}
