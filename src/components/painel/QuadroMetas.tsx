import { useEffect, useMemo, useState } from "react";
import { Loader2, ArrowRight } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { crescimentoNecessario, planoMarketing, projecao, recorrenteMensal, vendaAvulsaNecessaria, type ModeloCres, type ModeloMkt } from "@/lib/planejamentoCalculos";
import { cn } from "@/lib/utils";

type Area = "marketing" | "comercial" | "logistica" | "financeiro";
type ItemManual = { id: string; area: Area; tipo: string; titulo: string; alvo: number | null; unidade: "brl" | "numero" | "pct" | null; trimestre: number | null; status: string };
type Meta = { area: Area; titulo: string; valor: string; detalhe?: string };

const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const num = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
const soma = (v: number[]) => v.reduce((a, b) => a + b, 0);
const AREAS: { id: Area; nome: string; cor: string }[] = [
  { id: "financeiro", nome: "Financeiro", cor: "#10b981" }, { id: "comercial", nome: "Comercial", cor: "#8b5cf6" },
  { id: "marketing", nome: "Marketing", cor: "#f97316" }, { id: "logistica", nome: "Logística", cor: "#0ea5e9" },
];
const fmtAlvo = (v: number | null, u: ItemManual["unidade"]) => (v === null ? "—" : u === "brl" ? brl(v) : u === "pct" ? `${num(v)}%` : num(v));

export type Linha = { area: Area; nome: string; valores: (string | null)[] };
export type { Meta, Area };

/** Lê o que foi salvo no planejamento (orçamento e premissas) e monta as metas e as atividades mês a mês. Sem `ano`, usa o ano mais recente com plano salvo. */
export function useQuadroPlanejamento(anoPedido?: number) {
  const [carregando, setCarregando] = useState(true);
  const [ano, setAno] = useState<number>(anoPedido ?? new Date().getFullYear());
  const [bud, setBud] = useState<{ tipo: string; nome: string; valores: number[] }[]>([]);
  const [mod, setMod] = useState<Record<string, any>>({});

  useEffect(() => {
    let vivo = true;
    (async () => {
      let a = anoPedido;
      if (!a) {
        const [r1, r2] = await Promise.all([
          supabase.from("financeiro_budget").select("ano").order("ano", { ascending: false }).limit(1),
          supabase.from("planejamento_modelos").select("ano").order("ano", { ascending: false }).limit(1),
        ]);
        a = Math.max(r1.data?.[0]?.ano ?? 0, r2.data?.[0]?.ano ?? 0) || new Date().getFullYear();
      }
      const [b, m] = await Promise.all([
        supabase.from("financeiro_budget").select("tipo, nome, valores, ordem").eq("ano", a).order("ordem"),
        supabase.from("planejamento_modelos").select("chave, dados").eq("ano", a),
      ]);
      if (!vivo) return;
      setAno(a);
      setBud(((b.data ?? []) as any[]).map((l) => ({ tipo: l.tipo, nome: l.nome, valores: (l.valores ?? []).map(Number) })));
      setMod(Object.fromEntries(((m.data ?? []) as any[]).map((r) => [r.chave, r.dados])));
      setCarregando(false);
    })();
    return () => { vivo = false; };
  }, [anoPedido]);

  const q = useMemo(() => {
    const receita = bud.find((l) => l.tipo === "receita")?.valores ?? null;
    const custos = bud.filter((l) => l.tipo === "custo");
    const custoMes = MESES.map((_, k) => custos.reduce((s, l) => s + (l.valores[k] ?? 0), 0));
    const mkt = mod.marketing as ModeloMkt | undefined;
    const cres = mod.crescimento as Partial<ModeloCres> | undefined;
    const sla = mod.sla as { etapas: { nome: string; prazo: number }[] } | undefined;
    const metas: Meta[] = [];
    const plano = receita && mkt ? planoMarketing(receita, mkt, cres) : null;
    const rec = cres ? recorrenteMensal(cres.recorrenteHoje ?? 0, cres.valorContrato ?? 0, cres.contratosNovos ?? Array(12).fill(0)) : null;

    if (receita) {
      const total = soma(receita), custoAno = soma(custoMes);
      metas.push({ area: "financeiro", titulo: `Faturamento ${ano}`, valor: brl(total), detalhe: `${brl(total / 12)} por mês em média` });
      if (custoAno) metas.push({ area: "financeiro", titulo: "Custos do ano", valor: brl(custoAno), detalhe: `${brl(custoAno / 12)} por mês · resultado planejado ${brl(total - custoAno)}` });
    }
    if (cres?.base && cres.crescimento !== undefined) {
      const proj = projecao(cres.base, cres.crescimento);
      metas.push({ area: "comercial", titulo: "Crescimento mensal", valor: `${num(cres.crescimento)}% ao mês`, detalhe: `Estimativa ${ano}: ${brl(soma(proj))} · dezembro ${brl(proj[11])}` });
      if (receita) { const n = crescimentoNecessario(cres.base, soma(receita)); if (n !== null) metas.push({ area: "comercial", titulo: "Crescimento necessário", valor: `${num(n)}% ao mês`, detalhe: "para fechar o ano no faturamento planejado" }); }
    }
    if (cres && rec) {
      const novos = cres.contratosNovos ?? Array(12).fill(0);
      if (soma(novos) > 0 || (cres.recorrenteHoje ?? 0) > 0) {
        metas.push({ area: "comercial", titulo: "Contratos novos no ano", valor: String(soma(novos)), detalhe: `Recorrente em dezembro: ${brl(rec[11])}/mês` });
        if (receita) metas.push({ area: "comercial", titulo: "Venda avulsa necessária", valor: brl(soma(vendaAvulsaNecessaria(receita, rec))), detalhe: `${brl(Math.min(soma(rec), soma(receita)))} do ano já garantido por contratos` });
      }
    }
    if (plano && receita) {
      const inv = soma(plano.investimento);
      metas.push({ area: "marketing", titulo: "Investimento no ano", valor: brl(inv), detalhe: `${brl(inv / 12)} por mês · ${num((inv / soma(receita)) * 100)}% do faturamento` });
      metas.push({ area: "marketing", titulo: "Contatos a gerar", valor: num(soma(plano.funil.map((f) => f.leads))), detalhe: `${num(soma(plano.funil.map((f) => f.orcamentos)))} orçamentos · ${num(soma(plano.funil.map((f) => f.vendas)))} vendas` });
    }
    if (sla?.etapas?.length) metas.push({ area: "logistica", titulo: "SLA de entrega", valor: `${num(soma(sla.etapas.map((e) => e.prazo)))} dias úteis`, detalhe: `${sla.etapas.length} etapas com entregável e responsável` });

    // atividades mês a mês, vindas dos mesmos planos
    const linhas: { area: Area; nome: string; valores: (string | null)[] }[] = [];
    if (receita) linhas.push({ area: "financeiro", nome: "Faturar", valores: receita.map(brl) });
    if (custoMes.some((v) => v > 0)) linhas.push({ area: "financeiro", nome: "Custos do mês", valores: custoMes.map(brl) });
    if (plano?.temContratos) {
      linhas.push({ area: "comercial", nome: "Fechar contratos novos", valores: plano.novos.map((n) => (n ? String(n) : "·")) });
      linhas.push({ area: "comercial", nome: "Venda avulsa a conquistar", valores: plano.avulsa.map(brl) });
    } else if (receita && cres?.base) linhas.push({ area: "comercial", nome: "Faturamento estimado", valores: projecao(cres.base, cres.crescimento ?? 0).map(brl) });
    if (plano) {
      linhas.push({ area: "marketing", nome: "Investir em marketing", valores: plano.investimento.map(brl) });
      linhas.push({ area: "marketing", nome: "Gerar contatos", valores: plano.funil.map((f) => num(f.leads)) });
    }
    return { metas, linhas };
  }, [bud, mod, ano]);
  return { ano, carregando, metas: q.metas, linhas: q.linhas };
}


export function QuadroMetas({ ano: anoPedido, itens, abrir }: { ano: number; itens: ItemManual[]; abrir: (a: Area) => void }) {
  const { ano, carregando, metas, linhas } = useQuadroPlanejamento(anoPedido);
  const q = { metas, linhas };
  const mesAtual = new Date().getFullYear() === ano ? new Date().getMonth() : -1;
  const manuais = itens.filter((i) => i.tipo === "meta");
  const iniciativas = itens.filter((i) => i.tipo === "iniciativa");
  if (carregando) return <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-gray-400" /></div>;
  const vazio = q.metas.length === 0 && manuais.length === 0;

  return (
    <section className="space-y-4 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
      <div>
        <h2 className="text-sm font-bold text-gray-900">Quadro de metas e atividades {ano}</h2>
        <p className="text-xs text-gray-500">Tudo que foi definido e salvo nas abas, com os valores. Muda sozinho quando você altera e salva uma premissa.</p>
      </div>
      {vazio && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Ainda não há metas salvas. Comece pela aba Financeiro (orçamento), depois Comercial, Marketing e Logística, e clique em salvar em cada uma.</p>}
      <div className="grid gap-3 lg:grid-cols-4">
        {AREAS.map((a) => {
          const dela = q.metas.filter((m) => m.area === a.id), minhas = manuais.filter((m) => m.area === a.id);
          return (
            <div key={a.id} className="rounded-xl border border-gray-200 p-3">
              <div className="flex items-center justify-between"><p className="text-sm font-bold" style={{ color: a.cor }}>{a.nome}</p><button onClick={() => abrir(a.id)} className="flex items-center gap-1 text-[11px] text-gray-400 hover:text-gray-700">editar <ArrowRight className="h-3 w-3" /></button></div>
              {dela.length + minhas.length === 0 && <p className="mt-2 text-xs text-gray-400">Nada definido ainda.</p>}
              <ul className="mt-2 space-y-2.5">
                {dela.map((m) => <li key={m.titulo}><p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">{m.titulo}</p><p className="text-lg font-bold tabular-nums text-gray-900">{m.valor}</p>{m.detalhe && <p className="text-[11px] leading-snug text-gray-500">{m.detalhe}</p>}</li>)}
                {minhas.map((m) => <li key={m.id}><p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">{m.titulo}</p><p className="text-lg font-bold tabular-nums text-gray-900">{fmtAlvo(m.alvo, m.unidade)}</p><p className="text-[11px] text-gray-500">meta manual{m.trimestre ? ` · ${m.trimestre}º trimestre` : ""}</p></li>)}
              </ul>
            </div>
          );
        })}
      </div>
      {q.linhas.length > 0 && (
        <div className="overflow-x-auto">
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-400">Atividades mês a mês</p>
          <table className="w-full min-w-[1000px] text-xs">
            <thead><tr className="text-gray-400"><th className="py-1.5 text-left font-semibold">Atividade</th>{MESES.map((m, k) => <th key={m} className={cn("px-1 text-right font-semibold", k === mesAtual && "text-orange-600")}>{m}</th>)}</tr></thead>
            <tbody>
              {q.linhas.map((l) => {
                const a = AREAS.find((x) => x.id === l.area)!;
                return <tr key={l.area + l.nome} className="border-t border-gray-100"><td className="py-1.5 pr-2"><span className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ background: a.cor }} />{l.nome}</td>{l.valores.map((v, k) => <td key={k} className={cn("px-1 text-right tabular-nums", k === mesAtual && "bg-orange-50 font-semibold")}>{v}</td>)}</tr>;
              })}
            </tbody>
          </table>
        </div>
      )}
      {iniciativas.length > 0 && <p className="text-xs text-gray-500">{iniciativas.length} iniciativa(s) manual(is) estão na linha do tempo por trimestre, logo abaixo.</p>}
    </section>
  );
}
