import { AlertTriangle, Check, Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import { hojeISO } from "@/lib/planoEntrega";
import { atrasoDU, br, limiteDoPedido, passosLogistica, previsaoEntrega, type PedidoEntrega } from "@/lib/logisticaEntrega";

type Patch = { etapas_dispensadas?: string[] } & Partial<Record<"prazo_comercial" | "data_entrega" | "prazo_cobranca" | "cobranca_feita_em" | "nf_emitida_em" | "prazo_compra" | "compra_feita_em" | "material_separado_em" | "agendado_em" | "entregue_em", string | null>>;

const campoData = "h-9 rounded-lg border border-gray-300 bg-white px-2 text-xs text-gray-800";

function Data({ rotulo, valor, onChange, auto }: { rotulo: string; valor?: string | null; onChange: (v: string | null) => void; auto?: boolean }) {
  return (
    <label className="block min-w-[8.5rem] flex-1">
      <span className="block text-[10px] font-semibold uppercase tracking-wide text-gray-400">{rotulo}</span>
      <span className="flex items-center gap-1">
        <input type="date" value={valor?.slice(0, 10) ?? ""} onChange={e => onChange(e.target.value || null)} className={cn(campoData, "w-full")} />
        {auto && <span className="text-[9px] font-bold text-sky-600" title="Veio do agendamento">auto</span>}
        {valor && !auto && <button type="button" onClick={e => { e.preventDefault(); onChange(null); }} className="text-[10px] text-gray-400 hover:text-red-500" title="Limpar">×</button>}
      </span>
    </label>
  );
}

// Card "Prazos + lógica de entrega" do pedido: 3 datas (prazo, previsão, data de entrega) e as 5 etapas com prazo e data em que foram feitas.
export function LogicaEntregaCard({ pedido, agendadoAuto, onSalvar }: { pedido: PedidoEntrega; agendadoAuto?: string | null; onSalvar: (patch: Patch) => void }) {
  const hoje = hojeISO();
  const ps = passosLogistica(pedido, agendadoAuto);
  const previsao = previsaoEntrega(ps, hoje);
  const limite = limiteDoPedido(pedido);
  const duPrev = atrasoDU(limite, previsao);     // >=0 ok, <0 previsão passa do limite
  const entregue = pedido.etapa === "concluido";
  const vez = ps.find(x => !x.feito)?.fase;
  return (
    <div className="space-y-3">
      <div className="rounded-3xl border border-gray-100 bg-gray-50 p-4">
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-gray-400">Prazos do pedido</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <span className="block text-[10px] font-semibold uppercase tracking-wide text-gray-400">Prazo · comercial</span>
            {pedido.prazo_comercial
              ? <p className="mt-1 text-base font-bold text-gray-900">{br(pedido.prazo_comercial)}<span className="ml-1 text-[10px] font-medium text-gray-400">estipulado no orçamento</span></p>
              : <Data rotulo="" valor={null} onChange={v => onSalvar({ prazo_comercial: v })} />}
            {!pedido.prazo_comercial && <p className="text-[10px] text-gray-400">Sem prazo do comercial: informe aqui.</p>}
          </div>
          <div>
            <span className="block text-[10px] font-semibold uppercase tracking-wide text-gray-400">Previsão de entrega · automática</span>
            <p className={cn("mt-1 text-base font-bold", entregue ? "text-gray-400" : duPrev !== null && duPrev < 0 ? "text-red-600" : "text-emerald-700")}>{entregue ? "Entregue" : br(previsao)}</p>
            <p className="text-[10px] text-gray-400">{entregue ? `em ${br(pedido.entregue_em)}` : duPrev !== null && duPrev < 0 ? `passa ${-duPrev} dia(s) útil(eis) do limite (${br(limite)})` : "hoje + tempo médio das etapas que faltam"}</p>
          </div>
          <Data rotulo="Data de entrega · você define" valor={pedido.data_entrega} onChange={v => onSalvar({ data_entrega: v })} />
        </div>
      </div>

      <div className="rounded-3xl border border-gray-100 bg-gray-50 p-4">
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-gray-400">Lógica de entrega · cada etapa libera a seguinte</p>
        <ol className="space-y-2.5">
          {ps.map((p, i) => {
            const atraso = !p.feito && p.prazo ? atrasoDU(p.prazo, hoje) : null;
            const bloqueado = !p.feito && p.faltaAntes.length > 0;
            return (
              <li key={p.fase} className={cn("rounded-2xl border bg-white p-3", p.feito ? "border-emerald-200" : vez === p.fase ? "border-amber-300" : "border-gray-200")}>
                <div className="flex items-start gap-2.5">
                  <span className={cn("mt-0.5 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full text-xs font-bold text-white", p.feito ? "bg-emerald-600" : vez === p.fase ? "bg-amber-500" : "bg-gray-300")}>
                    {p.feito ? <Check className="h-3.5 w-3.5" /> : bloqueado ? <Lock className="h-3 w-3" /> : i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-gray-900">{p.titulo}{p.dispensado && <span className="ml-2 rounded-full bg-gray-100 px-1.5 py-0.5 text-[9px] font-bold text-gray-500">NÃO HÁ NECESSIDADE</span>}
                      {p.feito && !p.dispensado && p.feitoEm && <span className="ml-2 text-[11px] font-medium text-emerald-700">feito em {br(p.feitoEm)}</span>}
                      {vez === p.fase && <span className="ml-2 rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-800">PRÓXIMA</span>}</p>
                    <p className="text-[11px] text-gray-500">{p.legenda}</p>
                    {p.parcial && <p className="text-[11px] font-semibold text-amber-700">{p.parcial}</p>}
                    {bloqueado && <p className="mt-0.5 flex items-center gap-1 text-[11px] font-semibold text-red-600"><AlertTriangle className="h-3 w-3" />Antes falta: {p.faltaAntes.join(", ")}</p>}
                    {atraso !== null && atraso < 0 && <p className="text-[11px] font-semibold text-red-600">Prazo vencido há {-atraso} dia(s) útil(eis)</p>}
                  </div>
                </div>
                {p.dispensado && !(p.fase === "cobranca" && pedido.tipo_cobranca === "sem_cobranca") && (
                  <div className="mt-2 pl-8"><button type="button" onClick={() => onSalvar({ etapas_dispensadas: (pedido.etapas_dispensadas ?? []).filter(x => x !== p.fase) })} className="h-8 rounded-lg border border-gray-300 bg-white px-3 text-xs font-semibold text-gray-600">Reativar etapa</button></div>
                )}
                {!p.dispensado && (
                  <div className="mt-2 flex flex-wrap gap-2 pl-8">
                    {p.fase === "cobranca" && <>
                      <Data rotulo="Prazo" valor={pedido.prazo_cobranca} onChange={v => onSalvar({ prazo_cobranca: v })} />
                      <Data rotulo="Cobrado em" valor={pedido.cobranca_feita_em} onChange={v => onSalvar({ cobranca_feita_em: v })} />
                      <Data rotulo="Nota emitida em" valor={pedido.nf_emitida_em} onChange={v => onSalvar({ nf_emitida_em: v })} />
                    </>}
                    {p.fase === "compra" && <>
                      <Data rotulo="Prazo" valor={pedido.prazo_compra} onChange={v => onSalvar({ prazo_compra: v })} />
                      <Data rotulo="Comprado em" valor={pedido.compra_feita_em} onChange={v => onSalvar({ compra_feita_em: v })} />
                    </>}
                    {p.fase === "separar" && <Data rotulo="Separado em" valor={pedido.material_separado_em} onChange={v => onSalvar({ material_separado_em: v })} />}
                    {p.fase === "agendar" && <Data rotulo="Agendado em" valor={pedido.agendado_em ?? agendadoAuto} auto={!pedido.agendado_em && !!agendadoAuto} onChange={v => onSalvar({ agendado_em: v })} />}
                    {p.fase === "entregar" && <Data rotulo="Entregue em" valor={pedido.entregue_em} onChange={v => onSalvar({ entregue_em: v })} />}
                    {!p.feito && p.fase !== "cobranca" && (
                      <button type="button" onClick={() => onSalvar(p.fase === "compra" ? { compra_feita_em: hoje } : p.fase === "separar" ? { material_separado_em: hoje } : p.fase === "agendar" ? { agendado_em: hoje } : { entregue_em: hoje })}
                        className="mt-3 h-9 self-end rounded-lg bg-[#1a6b2f] px-3 text-xs font-bold text-white">Feito hoje</button>
                    )}
                    {!p.feito && p.fase !== "entregar" && (
                      <button type="button" onClick={() => onSalvar({ etapas_dispensadas: [...(pedido.etapas_dispensadas ?? []), p.fase] })}
                        className="mt-3 h-9 self-end rounded-lg border border-gray-300 bg-white px-3 text-xs font-semibold text-gray-600">Não há necessidade</button>
                    )}
                    {p.fase === "cobranca" && !p.feito && (
                      <button type="button" onClick={() => onSalvar({ cobranca_feita_em: pedido.cobranca_feita_em ?? hoje, nf_emitida_em: pedido.nf_emitida_em ?? hoje })}
                        className="mt-3 h-9 self-end rounded-lg bg-[#1a6b2f] px-3 text-xs font-bold text-white">Cobrado e nota hoje</button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
