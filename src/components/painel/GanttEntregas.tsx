import { useMemo } from "react";
import { Loader2, Truck } from "lucide-react";
import { cn } from "@/lib/utils";
import { diasUteisEntre, ehDiaUtil, hojeISO, parseISO, proximoDiaUtil } from "@/lib/planoEntrega";

// Gantt de ENTREGAS: uma barra por pedido, do sinal (ou da criação) até o prazo de entrega.
// A escala só tem dias úteis (sem sábado, domingo e feriado).

type Ped = {
  id: string; cliente_nome: string | null; cliente_empresa: string | null; etapa: string; valor_venda: number | null;
  criado_em: string; data_sinal?: string | null; prazo_entrega?: string | null; is_ticket?: boolean | null;
};
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const SEM = ["D", "S", "T", "Q", "Q", "S", "S"];
const ETAPA: Record<string, string> = { tratamento: "Tratamento", aguard_material: "Aguard. material", aguard_cobranca: "Aguard. cobrança", em_execucao: "Em execução" };
const COL = 30; const NOME_W = 210;

export function GanttEntregas({ pedidos, carregando, onAbrir }: { pedidos: Ped[]; carregando: boolean; onAbrir: (p: Ped) => void }) {
  const hoje = hojeISO();
  const { dias, linhas, semPrazo, resumo } = useMemo(() => {
    const abertos = pedidos.filter((p) => !p.is_ticket && p.etapa !== "concluido" && p.etapa !== "cancelado");
    const com = abertos.filter((p) => p.prazo_entrega).map((p) => {
      const ini = proximoDiaUtil((p.data_sinal || p.criado_em).slice(0, 10));
      const fim = p.prazo_entrega!.slice(0, 10);
      return { p, ini: ini <= fim ? ini : fim, fim, du: diasUteisEntre(hoje, fim) };
    }).sort((a, b) => a.fim.localeCompare(b.fim));
    const sem = abertos.filter((p) => !p.prazo_entrega);
    // colunas: só dias úteis, do início mais antigo (ou 3 dias úteis antes de hoje) até o último prazo
    let ini = hoje, fim = hoje;
    for (const l of com) { if (l.ini < ini) ini = l.ini; if (l.fim > fim) fim = l.fim; }
    const d0 = parseISO(ini); d0.setDate(d0.getDate() - 2);
    const d1 = parseISO(fim); d1.setDate(d1.getDate() + 3);
    const cols: string[] = [];
    for (const d = new Date(d0); d <= d1 && cols.length < 400; d.setDate(d.getDate() + 1)) if (ehDiaUtil(d)) cols.push(iso(d));
    return {
      dias: cols, linhas: com, semPrazo: sem,
      resumo: { atrasados: com.filter((l) => l.du < 0).length, atencao: com.filter((l) => l.du >= 0 && l.du <= 3).length, ok: com.filter((l) => l.du > 3).length },
    };
  }, [pedidos, hoje]);

  if (carregando) return <div className="flex items-center gap-2 py-10 text-gray-400"><Loader2 className="h-4 w-4 animate-spin" />Carregando entregas…</div>;

  const idx = (data: string) => { const i = dias.findIndex((d) => d >= data); return i < 0 ? dias.length - 1 : i; };
  const idxHoje = idx(hoje);
  // faixas de mês no cabeçalho
  const meses: { label: string; n: number }[] = [];
  for (const d of dias) { const dt = parseISO(d); const label = `${MES[dt.getMonth()]}/${String(dt.getFullYear()).slice(2)}`; const u = meses[meses.length - 1]; if (u && u.label === label) u.n++; else meses.push({ label, n: 1 }); }
  const largura = NOME_W + dias.length * COL;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-400">
        <span className="flex items-center gap-1.5 font-semibold text-gray-600"><Truck className="h-3.5 w-3.5" />Entregas por prazo (dias úteis)</span>
        <span>No prazo <b className="text-sm text-emerald-600">{resumo.ok}</b></span>
        <span>Atenção, até 3 DU <b className="text-sm text-amber-600">{resumo.atencao}</b></span>
        <span>Atrasados <b className="text-sm text-red-600">{resumo.atrasados}</b></span>
        {semPrazo.length > 0 && <span>Sem prazo <b className="text-sm text-gray-600">{semPrazo.length}</b></span>}
      </div>

      {linhas.length === 0 ? (
        <p className="rounded-xl border border-dashed border-gray-200 px-4 py-10 text-center text-sm text-gray-400">Nenhum pedido com prazo de entrega. O prazo é calculado pelo Agente de Logística dentro do pedido (aba Plano).</p>
      ) : (
        <div className="overflow-auto rounded-xl border border-gray-200" style={{ maxHeight: "calc(100vh - 260px)" }}>
          <div style={{ width: largura, minWidth: "100%" }}>
            {/* cabeçalho */}
            <div className="painel-solido sticky top-0 z-20 border-b border-gray-200">
              <div className="flex">
                <div className="painel-solido sticky left-0 z-30 shrink-0 border-r border-gray-200" style={{ width: NOME_W }} />
                {meses.map((m, i) => <div key={i} className="border-r border-gray-100 px-1 py-1 text-[10px] font-semibold uppercase tracking-wide text-gray-500" style={{ width: m.n * COL }}>{m.n >= 2 ? m.label : ""}</div>)}
              </div>
              <div className="flex">
                <div className="painel-solido sticky left-0 z-30 flex shrink-0 items-center border-r border-gray-200 px-3 text-[10px] font-semibold uppercase tracking-wide text-gray-400" style={{ width: NOME_W }}>Pedido</div>
                {dias.map((d) => {
                  const dt = parseISO(d); const eHoje = d === hoje;
                  return (
                    <div key={d} className={cn("shrink-0 py-1 text-center leading-tight", eHoje && "rounded-md bg-[#1a6b2f]/10")} style={{ width: COL }}>
                      <div className="text-[8px] text-gray-400">{SEM[dt.getDay()]}</div>
                      <div className={cn("text-[10px] font-semibold tabular-nums", eHoje ? "text-[#1a6b2f]" : "text-gray-600")}>{dt.getDate()}</div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* linhas */}
            {linhas.map(({ p, ini, fim, du }) => {
              const i0 = idx(ini), i1 = Math.max(i0, idx(fim));
              const cor = du < 0 ? "bg-red-500" : du <= 3 ? "bg-amber-500" : "bg-emerald-500";
              const nome = p.cliente_empresa || p.cliente_nome || "—";
              return (
                <div key={p.id} className="group flex border-b border-gray-100 hover:bg-black/[.02]">
                  <button type="button" onClick={() => onAbrir(p)} className="painel-solido sticky left-0 z-10 shrink-0 border-r border-gray-200 px-3 py-2 text-left" style={{ width: NOME_W }} title={nome}>
                    <span className="line-clamp-2 break-words text-xs font-semibold leading-snug text-gray-800">{nome}</span>
                    <span className="text-[10px] text-gray-400">{ETAPA[p.etapa] ?? p.etapa}</span>
                  </button>
                  <div className="relative" style={{ width: dias.length * COL }}>
                    {idxHoje >= 0 && <div className="absolute bottom-0 top-0 w-px bg-[#1a6b2f]/60" style={{ left: idxHoje * COL + COL / 2 }} />}
                    <button type="button" onClick={() => onAbrir(p)}
                      className={cn("absolute top-1/2 flex h-6 -translate-y-1/2 items-center rounded-full px-2 text-[10px] font-bold text-white shadow-sm", cor)}
                      style={{ left: i0 * COL + 2, width: Math.max(COL * 1.6, (i1 - i0 + 1) * COL - 4) }}
                      title={`${nome}\nPrazo: ${fim.split("-").reverse().join("/")} · ${du < 0 ? `${-du} DU atrasado` : du === 0 ? "entrega hoje" : `${du} dias úteis`}`}>
                      <span className="truncate">{du < 0 ? `${-du} DU atrasado` : du === 0 ? "hoje" : `${du} DU`} · {fim.split("-").reverse().slice(0, 2).join("/")}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {semPrazo.length > 0 && (
        <div className="mt-4">
          <p className="mb-1.5 text-xs font-semibold text-gray-500">Sem prazo definido ({semPrazo.length})</p>
          <div className="flex flex-wrap gap-1.5">
            {semPrazo.map((p) => (
              <button key={p.id} type="button" onClick={() => onAbrir(p)} className="rounded-full border border-gray-200 px-3 py-1 text-xs text-gray-600 hover:border-[#1a6b2f]/50">{p.cliente_empresa || p.cliente_nome || "—"}</button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
