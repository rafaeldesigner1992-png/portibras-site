import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, RefreshCw, Save, Calculator } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { nfseValida, vendaFaturada } from "@/lib/financeiroMetricas";
import { cn } from "@/lib/utils";

type Linha = { tipo: "receita" | "custo"; nome: string; valores: number[] };
const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const r2 = (n: number) => Math.round(n * 100) / 100;
const soma = (v: number[]) => v.reduce((a, b) => a + b, 0);
const pct = (x: number) => `${x >= 0.05 ? "+" : x <= -0.05 ? "−" : ""}${Math.abs(x).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
const lerNum = (s: string) => Number(s.replace(/\./g, "").replace(",", ".")) || 0;
const RECEITA = "Faturamento planejado";

/** Custos mensais já lançados no sistema (a mesma base da meta mensal): custos fixos ativos e parcelas de dívidas ativas, um por linha. */
async function custosLancados(): Promise<{ nome: string; valor: number }[]> {
  const [cf, dv] = await Promise.all([
    supabase.from("financeiro_custos_fixos").select("nome, valor_mensal, ativo").limit(500),
    supabase.from("financeiro_dividas").select("credor, descricao, parcela_mensal, valor_total, valor_pago, ativo").limit(500),
  ]);
  if (cf.error) throw new Error(cf.error.message);
  if (dv.error) throw new Error(dv.error.message);
  const fixos = (cf.data ?? []).filter((c: any) => c.ativo && Number(c.valor_mensal) > 0).map((c: any) => ({ nome: String(c.nome || "Custo fixo"), valor: Number(c.valor_mensal) }));
  const parcelas = (dv.data ?? []).filter((d: any) => d.ativo && (Number(d.valor_pago) || 0) < (Number(d.valor_total) || 0) && Number(d.parcela_mensal) > 0)
    .map((d: any) => ({ nome: `Parcela: ${d.credor || d.descricao || "dívida"}`, valor: Number(d.parcela_mensal) }));
  return [...fixos, ...parcelas];
}

export function OrcamentoPlanejamento({ ano }: { ano: number }) {
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [base, setBase] = useState<{ nome: string; valor: number }[]>([]);
  const [fatAnterior, setFatAnterior] = useState<number | null>(null);
  const [margem, setMargem] = useState("20");
  const [reajuste, setReajuste] = useState("0");
  const [carregando, setCarregando] = useState(true);
  const [tabelaOk, setTabelaOk] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [origem, setOrigem] = useState<"salvo" | "lancados">("lancados");

  const montar = useCallback((b: { nome: string; valor: number }[], pct: number): Linha[] => {
    const f = 1 + pct / 100;
    return b.map((c) => ({ tipo: "custo" as const, nome: c.nome, valores: Array(12).fill(r2(c.valor * f)) }));
  }, []);

  const carregar = useCallback(async () => {
    setCarregando(true); setErro(null); setMsg(null);
    try {
      const [b, bd, nf] = await Promise.all([
        custosLancados(),
        supabase.from("financeiro_budget").select("tipo, nome, valores, ordem").eq("ano", ano).order("ordem"),
        supabase.from("ca_nfse").select("valor_servicos, situacao, data_emissao").gte("data_emissao", `${ano - 1}-01-01`).lte("data_emissao", `${ano - 1}-12-31`).limit(10000),
      ]);
      setBase(b);
      let fa: number | null = nf.error ? null : (nf.data ?? []).filter((n: any) => nfseValida(n.situacao)).reduce((s: number, n: any) => s + (Number(n.valor_servicos) || 0), 0);
      if (!fa) { // sem notas: usa as vendas faturadas, a mesma regra do Dashboard
        const vd = await supabase.from("ca_vendas").select("valor_total, status, data_emissao").gte("data_emissao", `${ano - 1}-01-01`).lte("data_emissao", `${ano - 1}-12-31`).limit(10000);
        if (!vd.error) fa = (vd.data ?? []).filter((v: any) => vendaFaturada(v.status)).reduce((s: number, v: any) => s + (Number(v.valor_total) || 0), 0);
      }
      setFatAnterior(fa);
      if (bd.error) { setTabelaOk(false); setLinhas(montar(b, 0)); setOrigem("lancados"); }
      else {
        setTabelaOk(true);
        const salvo = (bd.data ?? []).map((l: any) => ({ tipo: l.tipo, nome: l.nome, valores: (l.valores ?? []).map(Number) })) as Linha[];
        if (salvo.some((l) => l.tipo === "custo")) { setLinhas(salvo); setOrigem("salvo"); }
        else { setLinhas(montar(b, 0)); setOrigem("lancados"); }
      }
    } catch (e) { setErro((e as Error).message); }
    setCarregando(false);
  }, [ano, montar]);
  useEffect(() => { carregar(); }, [carregar]);

  const custos = linhas.filter((l) => l.tipo === "custo");
  const receita = linhas.find((l) => l.tipo === "receita");
  const custoMes = useMemo(() => MESES.map((_, m) => custos.reduce((s, l) => s + (l.valores[m] ?? 0), 0)), [linhas]);
  const m = Math.min(Math.max(lerNum(margem), 0), 90) / 100;
  const necessarioMes = custoMes.map((c) => r2(c / (1 - m)));
  const baseMensal = soma(base.map((b) => b.valor));
  const custoAno = soma(custoMes);
  const recAno = receita ? soma(receita.valores) : 0;

  function mudar(nome: string, mes: number, v: string) {
    const n = lerNum(v);
    setLinhas((ls) => ls.map((l) => (l.nome === nome && (l.tipo === "custo" || nome === RECEITA) ? { ...l, valores: l.valores.map((x, j) => (j === mes ? n : x)) } : l)));
  }
  function aplicarReajuste() { const rec = linhas.filter((l) => l.tipo === "receita"); setLinhas([...rec, ...montar(base, lerNum(reajuste))]); setOrigem("lancados"); setMsg(`Custos de hoje reajustados em ${lerNum(reajuste)}% para ${ano}. Ajuste mês a mês se precisar e salve.`); }
  function calcularFaturamento() {
    setLinhas((ls) => [...ls.filter((l) => l.tipo !== "receita"), { tipo: "receita", nome: RECEITA, valores: necessarioMes }]);
    setMsg(`Faturamento planejado = custo do mês ÷ (1 − ${Math.round(m * 100)}%). Edite os meses para refletir a sazonalidade.`);
  }
  async function salvar() {
    setMsg(null);
    const d = await supabase.from("financeiro_budget").delete().eq("ano", ano);
    if (d.error) { setErro(d.error.message); return; }
    const ordenadas = [...linhas.filter((l) => l.tipo === "receita"), ...custos];
    const i = await supabase.from("financeiro_budget").insert(ordenadas.map((l, k) => ({ ano, tipo: l.tipo, nome: l.nome, valores: l.valores, ordem: k })));
    if (i.error) setErro(i.error.message); else { setOrigem("salvo"); setMsg(`Orçamento de ${ano} salvo. Ele também aparece em Financeiro → Dashboard.`); }
  }

  if (carregando) return <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-gray-400" /></div>;
  const campo = "w-24 rounded-md border border-gray-200 px-2 py-1 text-right text-xs tabular-nums outline-none focus:border-orange-400";
  return (
    <section className="space-y-4 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-bold text-gray-900"><Calculator className="h-4 w-4 text-emerald-600" /> Custos e orçamento mensal de {ano}</h2>
          <p className="text-xs text-gray-500">Parte dos custos já lançados no sistema. Reajuste, altere mês a mês e veja quanto a empresa precisa faturar.</p>
        </div>
        <button onClick={carregar} className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50"><RefreshCw className="h-3.5 w-3.5" /> Recarregar dos lançamentos</button>
      </div>
      {erro && <p className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{erro}</p>}
      {!tabelaOk && <p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-800">Para salvar, rode uma vez <code>supabase/migrations/20261223_financeiro_budget.sql</code> no SQL Editor.</p>}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card t="Custo mensal hoje (lançado)" v={brl(baseMensal)} s={`${base.length} lançamento(s): fixos e parcelas`} />
        <Card t={`Custo médio mensal ${ano}`} v={brl(custoAno / 12)} s={baseMensal ? `${pct(((custoAno / 12) / baseMensal - 1) * 100)} sobre hoje` : undefined} />
        <Card t={`Faturamento necessário ${ano}`} v={brl(soma(necessarioMes))} s={`com margem de ${Math.round(m * 100)}% · ${brl(soma(necessarioMes) / 12)}/mês`} destaque />
        <Card t={fatAnterior === null ? "Faturado no ano anterior" : `Faturado em ${ano - 1} (notas)`} v={fatAnterior === null ? "—" : brl(fatAnterior)} s={fatAnterior ? `necessário é ${pct((soma(necessarioMes) / fatAnterior - 1) * 100)} frente ao ano anterior` : undefined} />
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-xl bg-gray-50 p-3 text-xs text-gray-600">
        <label>Reajuste dos custos (%)<input value={reajuste} onChange={(e) => setReajuste(e.target.value)} inputMode="decimal" className={cn(campo, "mt-1 block")} /></label>
        <button onClick={aplicarReajuste} className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 font-semibold hover:bg-gray-100">Partir dos custos de hoje</button>
        <label className="ml-2">Margem de lucro desejada (%)<input value={margem} onChange={(e) => setMargem(e.target.value)} inputMode="decimal" className={cn(campo, "mt-1 block")} /></label>
        <button onClick={calcularFaturamento} className="rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-500">Calcular faturamento necessário</button>
        <p className="basis-full text-[11px] text-gray-500">{origem === "salvo" ? `Mostrando o orçamento de ${ano} já salvo.` : `Mostrando os custos lançados hoje, ainda não salvos para ${ano}.`} Margem sobre o faturamento: custo ÷ (1 − margem).</p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[1180px] text-xs">
          <thead><tr className="text-gray-400"><th className="py-1.5 text-left font-semibold">Linha</th>{MESES.map((x) => <th key={x} className="px-1 text-right font-semibold">{x}</th>)}<th className="pl-2 text-right font-semibold">Ano</th></tr></thead>
          <tbody>
            {receita && <Linha nome={RECEITA} valores={receita.valores} editavel onMudar={mudar} cls="font-semibold text-emerald-700" campo={campo} />}
            {custos.map((l) => <Linha key={l.nome} nome={l.nome} valores={l.valores} editavel onMudar={mudar} campo={campo} />)}
            <tr className="border-t-2 border-gray-200 font-bold text-gray-900"><td className="py-2">Custo total do mês</td>{custoMes.map((v, k) => <td key={k} className="px-1 text-right tabular-nums">{brl(v)}</td>)}<td className="pl-2 text-right tabular-nums">{brl(custoAno)}</td></tr>
            <tr className="font-semibold text-emerald-700"><td className="py-1.5">Faturamento necessário</td>{necessarioMes.map((v, k) => <td key={k} className="px-1 text-right tabular-nums">{brl(v)}</td>)}<td className="pl-2 text-right tabular-nums">{brl(soma(necessarioMes))}</td></tr>
            {receita && <tr className={cn("font-semibold", recAno - custoAno >= 0 ? "text-gray-800" : "text-red-600")}><td className="py-1.5">Resultado planejado</td>{MESES.map((_, k) => <td key={k} className="px-1 text-right tabular-nums">{brl((receita.valores[k] ?? 0) - custoMes[k])}</td>)}<td className="pl-2 text-right tabular-nums">{brl(recAno - custoAno)}</td></tr>}
          </tbody>
        </table>
      </div>
      {custos.length === 0 && <p className="text-sm text-gray-500">Não encontrei custos fixos ou parcelas ativos lançados no Financeiro.</p>}
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-emerald-700">{msg}</p>
        <button onClick={salvar} disabled={!tabelaOk} className="flex items-center gap-1.5 rounded-lg bg-orange-500 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-400 disabled:opacity-40"><Save className="h-4 w-4" /> Salvar orçamento {ano}</button>
      </div>
    </section>
  );
}

function Card({ t, v, s, destaque }: { t: string; v: string; s?: string; destaque?: boolean }) {
  return <div className={cn("rounded-xl border p-3", destaque ? "border-emerald-200 bg-emerald-50" : "border-gray-200 bg-white")}><p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">{t}</p><p className="mt-1 text-xl font-bold tabular-nums text-gray-900">{v}</p>{s && <p className="mt-0.5 text-[11px] text-gray-500">{s}</p>}</div>;
}
function Linha({ nome, valores, editavel, onMudar, cls, campo }: { nome: string; valores: number[]; editavel: boolean; onMudar: (n: string, m: number, v: string) => void; cls?: string; campo: string }) {
  return (
    <tr className={cn("border-t border-gray-100", cls)}>
      <td className="max-w-[200px] truncate py-1.5 pr-2" title={nome}>{nome}</td>
      {MESES.map((_, k) => <td key={k} className="px-0.5 text-right">{editavel ? <input value={String(valores[k] ?? 0).replace(".", ",")} onChange={(e) => onMudar(nome, k, e.target.value)} inputMode="decimal" className={cn(campo, "w-[5.6rem]")} /> : brl(valores[k] ?? 0)}</td>)}
      <td className="pl-2 text-right font-semibold tabular-nums">{brl(soma(valores))}</td>
    </tr>
  );
}
