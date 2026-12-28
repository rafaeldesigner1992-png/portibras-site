import { useEffect, useState } from "react";

/** Dados usados nos indicadores (subconjunto do painel inicial) */
export interface DadosClientes {
  totalClientes: number; clientesProspects?: number; clientesAtivos: number; clientesInativos: number;
  clientesNaLogistica: number; clientesAtivosSemServico: number; clientesParaRenovar: number; fechados6m?: number;
}

// ─── Clientes: indicadores em rosca (gráfico de pizza) ───────────────────
type Fatia = { v: number; cor: string; nome: string };
const TRILHO = "rgba(148,163,184,.22)";

/** Rosca em SVG: cada fatia vira um arco; anima do zero até o valor */
function Rosca({ fatias, total, tam, esp, aberto, children }: { fatias: Fatia[]; total: number; tam: number; esp: number; aberto: boolean; children?: React.ReactNode }) {
  const r = 50 - esp / 2, C = 2 * Math.PI * r, folga = fatias.filter(f => f.v > 0).length > 1 ? 1.1 : 0;
  let acum = 0;
  return (
    <div className="relative shrink-0" style={{ width: tam, height: tam }}>
      <svg viewBox="0 0 100 100" width={tam} height={tam} className="-rotate-90" role="img">
        <circle cx="50" cy="50" r={r} fill="none" stroke={TRILHO} strokeWidth={esp} />
        {total > 0 && fatias.filter(f => f.v > 0).map(f => {
          const frac = f.v / total, len = Math.max(0, frac * C - folga), ini = acum * C; acum += frac;
          return (
            <circle key={f.nome} cx="50" cy="50" r={r} fill="none" stroke={f.cor} strokeWidth={esp}
              strokeDasharray={`${aberto ? len : 0} ${C}`} strokeDashoffset={-ini}
              style={{ transition: "stroke-dasharray 900ms cubic-bezier(.22,1,.36,1)" }}>
              <title>{`${f.nome}: ${f.v} (${Math.round(frac * 100)}%)`}</title>
            </circle>
          );
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}

export function ClientesIndicadores({ loading, d }: { loading: boolean; d: DadosClientes | null }) {
  const [aberto, setAberto] = useState(false);
  useEffect(() => { if (!loading) { const t = setTimeout(() => setAberto(true), 60); return () => clearTimeout(t); } }, [loading]);
  const total = d?.totalClientes ?? 0;
  const ativos = d?.clientesAtivos ?? 0, inativos = d?.clientesInativos ?? 0;
  const outros = Math.max(0, total - ativos - inativos); // prospects e demais
  const pct = (v: number) => total > 0 ? Math.round((v / total) * 100) : 0;
  const principais: Fatia[] = [
    { v: ativos, cor: "var(--ac-2)", nome: "Clientes ativos" },
    { v: inativos, cor: "#94a3b8", nome: "Clientes inativos" },
    ...(outros > 0 ? [{ v: outros, cor: "#f59e0b", nome: (d?.clientesProspects ?? 0) > 0 ? "Prospects" : "Outros" }] : []),
  ];
  const menores: { v: number; label: string; ajuda: string; cor: string }[] = [
    { v: d?.clientesNaLogistica ?? 0, label: "Na logística", ajuda: "Com serviço em aberto", cor: "#3b82f6" },
    { v: d?.clientesAtivosSemServico ?? 0, label: "Ativos sem serviço em aberto", ajuda: "Oportunidade de novo serviço", cor: "#f59e0b" },
    { v: d?.clientesParaRenovar ?? 0, label: "Para renovação", ajuda: "Renovação em aberto (inclui vencidas)", cor: "#8b5cf6" },
  ];
  return (
    <div className="rounded-3xl border border-gray-200 bg-white p-4 shadow-sm sm:p-6">
      <h2 className="mb-4 text-base font-semibold text-gray-900 sm:mb-5 sm:text-lg">Indicadores de clientes</h2>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1.3fr)] lg:gap-8">
        {/* Rosca principal: base de clientes */}
        <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center sm:gap-7">
          <Rosca fatias={principais} total={total} tam={168} esp={12} aberto={aberto}>
            <span className="text-4xl font-semibold tabular-nums leading-none text-gray-900">{loading ? "—" : total}</span>
            <span className="mt-1 text-xs text-gray-500">clientes</span>
          </Rosca>
          <ul className="w-full min-w-0 space-y-2.5 sm:w-auto sm:flex-1">
            {principais.map(f => (
              <li key={f.nome} className="flex items-center gap-2.5 text-sm">
                <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: f.cor }} />
                <span className="min-w-0 flex-1 whitespace-nowrap text-gray-600">{f.nome}</span>
                <span className="font-semibold tabular-nums text-gray-900">{loading ? "—" : f.v}</span>
                <span className="w-10 text-right text-xs tabular-nums text-gray-400">{loading ? "" : `${pct(f.v)}%`}</span>
              </li>
            ))}
            <li className="border-t border-gray-200 pt-2 text-[11px] leading-snug text-gray-400">
              Mesmo número do Banco de Clientes{(d?.clientesProspects ?? 0) > 0 ? ` (inclui ${d?.clientesProspects} prospect${d?.clientesProspects !== 1 ? "s" : ""})` : ""}.
            </li>
          </ul>
        </div>
        {/* Anéis menores */}
        <div className="grid gap-3 sm:grid-cols-3">
          {menores.map(m => (
            <div key={m.label} className="flex items-center gap-3 rounded-2xl bg-gray-50 p-3 sm:flex-col sm:items-start sm:gap-2.5">
              <Rosca fatias={[{ v: m.v, cor: m.cor, nome: m.label }]} total={total} tam={78} esp={12} aberto={aberto}>
                <span className="text-sm font-semibold tabular-nums text-gray-900">{loading ? "—" : `${pct(m.v)}%`}</span>
              </Rosca>
              <div className="min-w-0">
                <p className="text-2xl font-semibold tabular-nums leading-none text-gray-900">{loading ? "—" : m.v}</p>
                <p className="mt-1 text-xs font-medium leading-tight text-gray-700">{m.label}</p>
                <p className="mt-0.5 text-[11px] leading-snug text-gray-400">{m.ajuda}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
      {!loading && (
        <p className="mt-4 text-[10px] leading-relaxed text-gray-400 sm:mt-5 sm:text-xs">
          Ativo = venda FATURADA no Conta Azul nos últimos 6 meses (ou marcado com "Manter este status"). Orçamento não conta. Os números são os mesmos do Banco de Clientes. Fechados no CRM em 6 meses: {d?.fechados6m}.
        </p>
      )}
    </div>
  );
}

