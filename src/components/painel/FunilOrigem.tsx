import { useEffect, useMemo, useState } from "react";
import { Loader2, Megaphone } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { ORIGENS } from "@/lib/origemLead";

interface L { origem: string | null; etapa: string; valor_estimado: number | null; criado_em: string }
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

// Leads por canal de origem no período + custo por lead / por contrato do Google Ads (campanhas da Buskas ficam de fora).
export function FunilOrigem({ dias, gastoAds }: { dias: number; gastoAds: number }) {
  const [leads, setLeads] = useState<L[] | null>(null);
  const [semColuna, setSemColuna] = useState(false);
  useEffect(() => {
    let vivo = true;
    const desde = new Date(Date.now() - dias * 86400000).toISOString();
    supabase.from("crm_leads").select("origem, etapa, valor_estimado, criado_em").gte("criado_em", desde).then(({ data, error }) => {
      if (!vivo) return;
      if (error) { setSemColuna(true); setLeads([]); } else { setSemColuna(false); setLeads((data ?? []) as L[]); }
    });
    return () => { vivo = false; };
  }, [dias]);

  const linhas = useMemo(() => {
    const m = new Map<string, { n: number; fechados: number; valor: number }>();
    for (const l of leads ?? []) {
      const k = l.origem || "sem";
      const x = m.get(k) ?? { n: 0, fechados: 0, valor: 0 };
      x.n++; if (l.etapa === "fechado") { x.fechados++; x.valor += Number(l.valor_estimado) || 0; }
      m.set(k, x);
    }
    return Array.from(m, ([id, x]) => ({ id, label: id === "sem" ? "Sem origem informada" : ORIGENS.find(o => o.id === id)?.label ?? id, ...x })).sort((a, b) => b.n - a.n);
  }, [leads]);

  const total = linhas.reduce((t, l) => t + l.n, 0);
  const max = Math.max(1, ...linhas.map(l => l.n));
  const ads = linhas.find(l => l.id === "google_ads");
  const semOrigem = linhas.find(l => l.id === "sem")?.n ?? 0;

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-bold text-gray-900"><Megaphone className="h-4 w-4 text-blue-600" /> Funil de entrada por origem <span className="font-normal text-gray-400">· últimos {dias} dias</span></h2>
        {leads && <span className="text-xs text-gray-500">{total} lead{total !== 1 ? "s" : ""} no CRM</span>}
      </div>
      {leads === null ? <Loader2 className="mx-auto my-4 h-5 w-5 animate-spin text-gray-300" /> : semColuna ? (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Para ativar, rode uma vez <code>supabase/migrations/20270118_origem_lead.sql</code> no Supabase (SQL Editor → New query → colar → Run).</p>
      ) : total === 0 ? <p className="py-3 text-center text-sm text-gray-400">Nenhum lead criado no período.</p> : (
        <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
          <div className="space-y-2">
            {linhas.map(l => (
              <div key={l.id}>
                <div className="flex justify-between gap-2 text-xs text-gray-600"><span className="truncate">{l.label}</span><span><b className="text-gray-900">{l.n}</b>{l.fechados > 0 && <span className="text-emerald-600"> · {l.fechados} fechado{l.fechados > 1 ? "s" : ""}{l.valor > 0 ? ` (${brl(l.valor)})` : ""}</span>}</span></div>
                <div className="h-1.5 rounded-full bg-gray-100"><div className={`h-1.5 rounded-full ${l.id === "sem" ? "bg-gray-300" : "bg-blue-500"}`} style={{ width: `${(l.n / max) * 100}%` }} /></div>
              </div>
            ))}
          </div>
          <div className="space-y-2 rounded-lg bg-gray-50 p-3 text-xs text-gray-600">
            <p className="font-semibold text-gray-800">Google Ads (só Portibras)</p>
            <p>Investido: <b className="text-gray-900">{brl(gastoAds)}</b></p>
            <p>Leads do Google Ads: <b className="text-gray-900">{ads?.n ?? 0}</b>{ads && ads.n > 0 && <> · custo por lead: <b className="text-gray-900">{brl(gastoAds / ads.n)}</b></>}</p>
            <p>Contratos fechados: <b className="text-gray-900">{ads?.fechados ?? 0}</b>{ads && ads.fechados > 0 && <> · custo por fechamento: <b className="text-gray-900">{brl(gastoAds / ads.fechados)}</b></>}</p>
            {semOrigem > 0 && <p className="border-t border-gray-200 pt-2 text-amber-700">{semOrigem} lead{semOrigem > 1 ? "s" : ""} sem origem. Preencha o campo "Origem do lead" no card para o custo por canal ficar correto.</p>}
          </div>
        </div>
      )}
    </section>
  );
}
