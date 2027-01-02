import { useMemo, useState } from "react";
import { AlertTriangle, Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { hojeISO } from "@/lib/planoEntrega";
import { atrasoDU, br, limiteDoPedido, passosLogistica, previsaoEntrega, proximoPasso, ROTULO_FASE, type Fase, type PedidoEntrega } from "@/lib/logisticaEntrega";

interface P extends PedidoEntrega { id: string; cliente_nome: string | null; cliente_empresa: string | null; responsavel: string | null; valor_venda: number | null; }
type Filtro = "todos" | Fase | "atrasados" | "travados";
const FILTROS: { key: Filtro; label: string }[] = [
  { key: "todos", label: "Tudo" }, { key: "cobranca", label: "Cobrar / nota" }, { key: "compra", label: "Comprar" }, { key: "separar", label: "Separar" },
  { key: "agendar", label: "Agendar" }, { key: "entregar", label: "Entregar" }, { key: "atrasados", label: "Atrasados" },
];

// Aba "A fazer": cada pedido aberto mostra a PRÓXIMA etapa pendente e o que trava. Filtra pelo que precisa ser feito.
export function AFazerAba({ pedidos, agendadoDe, onAbrir }: { pedidos: P[]; agendadoDe: (atendimentoId?: string | null) => string | null; onAbrir: (id: string) => void }) {
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const hoje = hojeISO();
  const linhas = useMemo(() => pedidos
    .filter(p => !p.is_ticket && p.etapa !== "concluido" && p.etapa !== "cancelado")
    .map(p => {
      const ps = passosLogistica(p, agendadoDe(p.atendimento_id));
      const prox = proximoPasso(ps);
      const limite = limiteDoPedido(p);
      const prev = previsaoEntrega(ps, hoje);
      const atrasoEtapa = prox?.prazo ? atrasoDU(prox.prazo, hoje) : null;
      const atrasoLimite = limite ? atrasoDU(limite, hoje) : null;
      const atrasado = (atrasoEtapa !== null && atrasoEtapa < 0) || (atrasoLimite !== null && atrasoLimite < 0);
      const passaLimite = limite ? (atrasoDU(limite, prev) ?? 0) < 0 : false;
      return { p, ps, prox, limite, prev, atrasado, passaLimite, atrasoEtapa };
    })
    .sort((a, b) => Number(b.atrasado) - Number(a.atrasado) || (a.limite ?? "9999").localeCompare(b.limite ?? "9999")), [pedidos, hoje, agendadoDe]);
  const lista = linhas.filter(l => filtro === "todos" ? true : filtro === "atrasados" ? l.atrasado || l.passaLimite : l.prox?.fase === filtro);
  const cont = (k: Filtro) => linhas.filter(l => k === "todos" ? true : k === "atrasados" ? l.atrasado || l.passaLimite : l.prox?.fase === k).length;
  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-gray-200 bg-white p-3 text-[11px] leading-relaxed text-gray-500">
        <b className="text-gray-700">Como funciona:</b> Cobrar + nota fiscal → Comprar material → Separar → Agendar → Entregar. Cada etapa só deve começar quando a anterior está feita.
        O sistema <b>avisa</b>, não trava. Cada pedido aparece no filtro da <b>próxima etapa pendente</b>.
      </div>
      <div className="flex flex-wrap gap-1.5">
        {FILTROS.map(f => (
          <button key={f.key} type="button" onClick={() => setFiltro(f.key)}
            className={cn("rounded-full border px-3 py-1.5 text-xs font-semibold", filtro === f.key ? "border-[#1a6b2f] bg-[#1a6b2f] text-white" : "border-gray-200 bg-white text-gray-600")}>
            {f.label} <span className="opacity-70">{cont(f.key)}</span>
          </button>
        ))}
      </div>
      {lista.length === 0 && <p className="rounded-2xl border border-dashed border-gray-300 p-6 text-center text-sm text-gray-400">Nada pendente neste filtro.</p>}
      <ul className="space-y-2">
        {lista.map(({ p, ps, prox, limite, prev, atrasado, passaLimite, atrasoEtapa }) => (
          <li key={p.id}>
            <button type="button" onClick={() => onAbrir(p.id)} className={cn("w-full rounded-2xl border bg-white p-3 text-left", atrasado ? "border-red-300" : "border-gray-200")}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-gray-900">{p.cliente_empresa || p.cliente_nome || "Sem nome"}</p>
                  <p className="text-[11px] text-gray-500">{p.responsavel ? `Responsável: ${p.responsavel}` : "Sem responsável"}</p>
                </div>
                {prox && <span className="flex-shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">{ROTULO_FASE[prox.fase]}</span>}
              </div>
              <div className="mt-2 flex gap-1">
                {ps.map(s => <span key={s.fase} title={s.titulo} className={cn("h-1.5 flex-1 rounded-full", s.feito ? "bg-emerald-500" : s.fase === prox?.fase ? "bg-amber-400" : "bg-gray-200")} />)}
              </div>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-0.5 text-[11px] text-gray-600">
                <span>Prazo: <b>{br(p.prazo_comercial || p.prazo_entrega)}</b></span>
                <span>Previsão: <b className={passaLimite ? "text-red-600" : ""}>{br(prev)}</b></span>
                <span>Entrega: <b>{br(p.data_entrega)}</b></span>
              </div>
              {prox && prox.faltaAntes.length > 0 && <p className="mt-1 flex items-center gap-1 text-[11px] font-semibold text-red-600"><AlertTriangle className="h-3 w-3" />{prox.titulo} está sem: {prox.faltaAntes.join(", ")}</p>}
              {atrasoEtapa !== null && atrasoEtapa < 0 && <p className="mt-1 text-[11px] font-semibold text-red-600">Prazo de "{prox?.titulo}" venceu há {-atrasoEtapa} dia(s) útil(eis)</p>}
              {passaLimite && <p className="mt-1 text-[11px] font-semibold text-red-600">A previsão passa do limite ({br(limite)})</p>}
              {!prox && <p className="mt-1 flex items-center gap-1 text-[11px] font-semibold text-emerald-700"><Check className="h-3 w-3" />Tudo cumprido: pode entregar</p>}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
