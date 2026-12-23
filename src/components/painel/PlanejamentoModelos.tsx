import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, Save, Plus, Trash2, Megaphone, TrendingUp, Timer } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { nfseValida, vendaFaturada, pedidoValido, type Pedido } from "@/lib/financeiroMetricas";
import { contratosParaCobrir, planoMarketing, crescimentoNecessario, diasUteis, funilReverso, mediana, projecao, recorrenteMensal, vendaAvulsaNecessaria } from "@/lib/planejamentoCalculos";
import { cn } from "@/lib/utils";

const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const num = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
const lerNum = (s: string) => Number(String(s).replace(/\./g, "").replace(",", ".")) || 0;
const soma = (v: number[]) => v.reduce((a, b) => a + b, 0);
const campo = "w-28 rounded-md border border-gray-200 px-2 py-1.5 text-right text-sm tabular-nums outline-none focus:border-orange-400";

/** Premissas salvas por ano e chave (tabela planejamento_modelos). Sem a tabela, funciona na tela mas não salva. */
function useModelo<T extends object>(ano: number, chave: string, padrao: T) {
  const [dados, setDados] = useState<T>(padrao);
  const [tabelaOk, setTabelaOk] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    (async () => {
      const { data, error } = await supabase.from("planejamento_modelos").select("dados").eq("ano", ano).eq("chave", chave).maybeSingle();
      if (!vivo) return;
      if (error) { setTabelaOk(false); return; }
      setTabelaOk(true);
      if (data?.dados) setDados({ ...padrao, ...(data.dados as Partial<T>) });
    })();
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ano, chave]);
  /** `extra` leva o plano já calculado (valores mês a mês) para a varredura automática comparar com o realizado. */
  const salvar = async (extra?: object) => {
    const { error } = await supabase.from("planejamento_modelos").upsert({ ano, chave, dados: { ...dados, ...extra }, atualizado_em: new Date().toISOString() });
    setMsg(error ? `Não consegui salvar: ${error.message}` : "Salvo.");
  };
  return { dados, setDados, salvar, tabelaOk, msg };
}

async function receitaPlanejada(ano: number): Promise<number[] | null> {
  const { data, error } = await supabase.from("financeiro_budget").select("valores").eq("ano", ano).eq("tipo", "receita").order("ordem").limit(1);
  if (error || !data?.length) return null;
  const v = (data[0].valores as number[]).map(Number);
  return v.some((x) => x > 0) ? v : null;
}

/** Faturamento por mês (AAAA-MM): notas fiscais emitidas; se não houver notas, vendas faturadas. */
async function faturamentoPorMes(desde: string): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  const nf = await supabase.from("ca_nfse").select("valor_servicos, situacao, data_emissao").gte("data_emissao", desde).limit(10000);
  if (!nf.error) for (const n of nf.data ?? []) if (nfseValida(n.situacao) && n.data_emissao) { const k = String(n.data_emissao).slice(0, 7); out[k] = (out[k] ?? 0) + (Number(n.valor_servicos) || 0); }
  if (Object.keys(out).length) return out;
  const vd = await supabase.from("ca_vendas").select("valor_total, status, data_emissao").gte("data_emissao", desde).limit(10000);
  if (!vd.error) for (const v of vd.data ?? []) if (vendaFaturada(v.status) && v.data_emissao) { const k = String(v.data_emissao).slice(0, 7); out[k] = (out[k] ?? 0) + (Number(v.valor_total) || 0); }
  return out;
}

function Caixa({ titulo, icon: Icon, cor, sub, children, rodape }: { titulo: string; icon: typeof Megaphone; cor: string; sub: string; children: React.ReactNode; rodape: React.ReactNode }) {
  return (
    <section className="space-y-4 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
      <div><h2 className="flex items-center gap-2 text-sm font-bold text-gray-900"><Icon className="h-4 w-4" style={{ color: cor }} /> {titulo}</h2><p className="text-xs text-gray-500">{sub}</p></div>
      {children}
      {rodape}
    </section>
  );
}
function Salvar({ onClick, ok, msg }: { onClick: () => void; ok: boolean; msg: string | null }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className={cn("text-xs", msg?.startsWith("Não") ? "text-red-600" : !ok && !msg ? "text-amber-700" : "text-emerald-700")}>{msg ?? (ok ? "" : "Para salvar, rode uma vez supabase/migrations/20261225_planejamento_modelos.sql no SQL Editor do Supabase.")}</p>
      <button onClick={onClick} disabled={!ok} className="flex items-center gap-1.5 rounded-lg bg-orange-500 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-400 disabled:opacity-40"><Save className="h-4 w-4" /> Salvar premissas</button>
    </div>
  );
}
const Card = ({ t, v, s }: { t: string; v: string; s?: string }) => <div className="rounded-xl border border-gray-200 p-3"><p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">{t}</p><p className="mt-1 text-xl font-bold tabular-nums text-gray-900">{v}</p>{s && <p className="mt-0.5 text-[11px] text-gray-500">{s}</p>}</div>;
const Campo = ({ l, v, on, suf, dica }: { l: string; v: number; on: (n: number) => void; suf?: string; dica?: string }) => (
  <label className="text-xs text-gray-600">{l}<div className="mt-1 flex items-center gap-1"><input value={String(v).replace(".", ",")} onChange={(e) => on(lerNum(e.target.value))} inputMode="decimal" className={campo} />{suf && <span className="text-gray-400">{suf}</span>}</div>{dica && <span className="mt-0.5 block text-[10px] text-gray-400">{dica}</span>}</label>
);

// ───────────────────────── Marketing: quanto investir por mês ─────────────────────────
type DadosMkt = { ticket: number; conversao: number; leadParaOrc: number; cpl: number; investimento: (number | null)[] };
export function MarketingInvestimento({ ano }: { ano: number }) {
  const { dados, setDados, salvar, tabelaOk, msg } = useModelo<DadosMkt>(ano, "marketing", { ticket: 0, conversao: 25, leadParaOrc: 30, cpl: 40, investimento: Array(12).fill(null) });
  const [receita, setReceita] = useState<number[] | null>(null);
  const [real, setReal] = useState<{ ticket: number | null; conversao: number | null }>({ ticket: null, conversao: null });
  const [carregando, setCarregando] = useState(true);
  const [contr, setContr] = useState<{ rec: number[]; novos: number[]; existente: number; valor: number } | null>(null);

  useEffect(() => {
    (async () => {
      const desde = new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10);
      const [rec, ped, orc] = await Promise.all([
        receitaPlanejada(ano),
        supabase.from("logistica_pedidos").select("id, valor_venda, tipo_cobranca, etapa, criado_em").gte("criado_em", desde).limit(5000),
        supabase.from("crm_orcamentos_enviados").select("id", { count: "exact", head: true }).gte("criado_em", desde),
      ]);
      setReceita(rec);
      // contratos planejados na aba Comercial: reduzem a venda avulsa e entram como vendas a conquistar
      const cm = await supabase.from("planejamento_modelos").select("dados").eq("ano", ano).eq("chave", "crescimento").maybeSingle();
      const c = cm.data?.dados as Partial<DadosCres> | undefined;
      if (c?.contratosNovos?.some((n) => n > 0) || (c?.recorrenteHoje ?? 0) > 0) setContr({ rec: recorrenteMensal(c?.recorrenteHoje ?? 0, c?.valorContrato ?? 0, c?.contratosNovos ?? Array(12).fill(0)), novos: c?.contratosNovos ?? Array(12).fill(0), existente: c?.recorrenteHoje ?? 0, valor: c?.valorContrato ?? 0 });
      const validos = ((ped.data ?? []) as Pedido[]).filter(pedidoValido);
      const ticket = validos.length ? soma(validos.map((p) => Number(p.valor_venda) || 0)) / validos.length : null;
      const conv = !orc.error && orc.count ? Math.min((validos.length / orc.count) * 100, 100) : null;
      setReal({ ticket, conversao: conv });
      setDados((d) => ({ ...d, ticket: d.ticket || Math.round(ticket ?? 0), conversao: d.conversao }));
      setCarregando(false);
    })();
  }, [ano, setDados]);

  const plano = useMemo(() => planoMarketing(receita ?? Array(12).fill(0), dados, contr ? { recorrenteHoje: contr.existente, valorContrato: contr.valor, contratosNovos: contr.novos } : null), [receita, dados, contr]);
  const { avulsa, funil, sugerido, investimento: planejado } = plano;
  const totalInv = soma(planejado), totalFat = soma(receita ?? []);
  const mudar = (k: number, v: string) => setDados((d) => ({ ...d, investimento: d.investimento.map((x, j) => (j === k ? (v.trim() === "" ? null : lerNum(v)) : x)) }));

  if (carregando) return <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-gray-400" /></div>;
  return (
    <Caixa titulo={`Investimento em marketing por mês · ${ano}`} icon={Megaphone} cor="#f97316" sub="Parte do faturamento planejado, desconta o que os contratos já garantem e volta pelo funil: vendas → orçamentos → contatos → investimento."
      rodape={<Salvar onClick={() => salvar({ plano: { investimento: planejado, contatos: funil.map((f) => f.leads), vendas: funil.map((f) => f.vendas) } })} ok={tabelaOk} msg={msg} />}>
      {!receita ? (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Ainda não há faturamento planejado para {ano}. Vá na aba <b>Financeiro</b>, clique em "Calcular faturamento necessário" e salve o orçamento. Depois volte aqui.</p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Card t="Faturamento planejado" v={brl(totalFat)} s={contr ? `${brl(soma(avulsa))} a vender avulso; o resto vem de contratos` : "do orçamento salvo no Financeiro"} />
            <Card t="Investimento no ano" v={brl(totalInv)} s={totalFat ? `${num((totalInv / totalFat) * 100)}% do faturamento` : undefined} />
            <Card t="Investimento médio/mês" v={brl(totalInv / 12)} />
            <Card t="Contatos necessários/ano" v={num(soma(funil.map((f) => f.leads)))} s={`${num(soma(funil.map((f) => f.vendas)))} vendas · ${num(soma(funil.map((f) => f.orcamentos)))} orçamentos`} />
          </div>
          <div className="flex flex-wrap items-end gap-4 rounded-xl bg-gray-50 p-3">
            <Campo l="Ticket médio por venda" v={dados.ticket} on={(n) => setDados({ ...dados, ticket: n })} suf="R$" dica={real.ticket ? `pedidos dos últimos 12 meses: ${brl(real.ticket)}` : "sem pedidos para calcular"} />
            <Campo l="Orçamento → venda" v={dados.conversao} on={(n) => setDados({ ...dados, conversao: n })} suf="%" dica={real.conversao ? `últimos 12 meses: ${num(real.conversao)}% (pedidos ÷ orçamentos enviados)` : "informe a taxa"} />
            <Campo l="Contato → orçamento" v={dados.leadParaOrc} on={(n) => setDados({ ...dados, leadParaOrc: n })} suf="%" dica="suposição inicial: ajuste" />
            <Campo l="Custo por contato (CPL)" v={dados.cpl} on={(n) => setDados({ ...dados, cpl: n })} suf="R$" dica="suposição inicial: veja nos Ads" />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px] text-xs">
              <thead><tr className="text-gray-400"><th className="py-1.5 text-left font-semibold">Linha</th>{MESES.map((m) => <th key={m} className="px-1 text-right font-semibold">{m}</th>)}<th className="pl-2 text-right font-semibold">Ano</th></tr></thead>
              <tbody>
                <Linha n="Faturamento planejado" v={receita} />
                {contr && <Linha n="Garantido por contratos" v={contr.rec.map((x, k) => Math.min(x, receita[k]))} cls="text-violet-700" />}
                {contr && <Linha n="Venda avulsa a conquistar" v={avulsa} cls="font-semibold" />}
                {contr && <Linha n="Contratos novos (aba Comercial)" v={contr.novos} fmt={num} cls="text-violet-700" />}
                <Linha n="Vendas necessárias" v={funil.map((f) => f.vendas)} fmt={num} />
                <Linha n="Orçamentos necessários" v={funil.map((f) => f.orcamentos)} fmt={num} />
                <Linha n="Contatos necessários" v={funil.map((f) => f.leads)} fmt={num} />
                <Linha n="Investimento sugerido" v={sugerido} cls="text-gray-500" />
                <tr className="border-t-2 border-gray-200 font-bold text-orange-700">
                  <td className="py-2">Investimento planejado</td>
                  {planejado.map((v, k) => <td key={k} className="px-0.5 text-right"><input value={dados.investimento[k] === null ? "" : String(dados.investimento[k]).replace(".", ",")} placeholder={String(Math.round(sugerido[k]))} onChange={(e) => mudar(k, e.target.value)} inputMode="decimal" className={cn(campo, "w-[5.2rem] text-xs font-bold")} title={`Usando: ${brl(v)}`} /></td>)}
                  <td className="pl-2 text-right tabular-nums">{brl(totalInv)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="text-[11px] text-gray-500">Deixe o campo vazio para usar o valor sugerido; digite para fixar um valor no mês. Contato → orçamento e CPL começam como suposição: troque pelos números reais dos Ads e do CRM.</p>
        </>
      )}
    </Caixa>
  );
}
function Linha({ n, v, fmt = brl, cls }: { n: string; v: number[]; fmt?: (x: number) => string; cls?: string }) {
  return <tr className={cn("border-t border-gray-100", cls)}><td className="py-1.5 pr-2">{n}</td>{v.map((x, k) => <td key={k} className="px-1 text-right tabular-nums">{fmt(x)}</td>)}<td className="pl-2 text-right font-semibold tabular-nums">{fmt(soma(v))}</td></tr>;
}

// ───────────────────────── Comercial: crescimento mensal e contratos ─────────────────────────
type DadosCres = { base: number; crescimento: number; coberturaRecorrente: number; valorContrato: number; recorrenteHoje: number; contratosNovos: number[] };
export function CrescimentoContratos({ ano }: { ano: number }) {
  const { dados, setDados, salvar, tabelaOk, msg } = useModelo<DadosCres>(ano, "crescimento", { base: 0, crescimento: 3, coberturaRecorrente: 30, valorContrato: 0, recorrenteHoje: 0, contratosNovos: Array(12).fill(0) });
  const [receita, setReceita] = useState<number[] | null>(null);
  const [baseReal, setBaseReal] = useState<number | null>(null);
  const [contratos, setContratos] = useState<{ n: number; total: number } | null>(null);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    (async () => {
      const desde = new Date(Date.now() - 500 * 86400000).toISOString().slice(0, 10);
      const [rec, fat, ct] = await Promise.all([receitaPlanejada(ano), faturamentoPorMes(desde), supabase.from("ca_contratos").select("valor, status").limit(2000)]);
      setReceita(rec);
      const hoje = new Date(); const atual = hoje.toISOString().slice(0, 7);
      const meses = Object.keys(fat).filter((m) => m < atual).sort().slice(-3);
      const base = meses.length ? soma(meses.map((m) => fat[m])) / meses.length : null;
      setBaseReal(base);
      let c: { n: number; total: number } | null = null;
      if (!ct.error) { const at = (ct.data ?? []).filter((x: any) => /active|ativo/i.test(String(x.status))); c = { n: at.length, total: soma(at.map((x: any) => Number(x.valor) || 0)) }; }
      setContratos(c);
      setDados((d) => ({ ...d, base: d.base || Math.round(base ?? 0), valorContrato: d.valorContrato || (c && c.n ? Math.round(c.total / c.n) : 0), recorrenteHoje: d.recorrenteHoje || Math.round(c?.total ?? 0) }));
      setCarregando(false);
    })();
  }, [ano, setDados]);

  const proj = useMemo(() => projecao(dados.base, dados.crescimento), [dados.base, dados.crescimento]);
  const alvoAno = receita ? soma(receita) : 0;
  const necessario = alvoAno ? crescimentoNecessario(dados.base, alvoAno) : null;
  const total = soma(proj);
  const necessarioMes = alvoAno / 12;
  const mesAtinge = proj.findIndex((v) => necessarioMes > 0 && v >= necessarioMes);
  const alvoRecorrente = necessarioMes * (dados.coberturaRecorrente / 100);
  const plano = receita ?? Array(12).fill(0);
  const novos = dados.contratosNovos ?? Array(12).fill(0);
  const recMes = recorrenteMensal(dados.recorrenteHoje, dados.valorContrato, novos);
  const avulsa = vendaAvulsaNecessaria(plano, recMes);
  const garantido = alvoAno ? Math.min(soma(recMes), alvoAno) : 0;
  const sugestao = contratosParaCobrir(dados.recorrenteHoje, dados.valorContrato, alvoRecorrente);
  const totalNovos = soma(novos);
  const mudarNovos = (k: number, v: string) => setDados({ ...dados, contratosNovos: novos.map((x, j) => (j === k ? Math.max(Math.round(lerNum(v)), 0) : x)) });

  if (carregando) return <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-gray-400" /></div>;
  return (
    <Caixa titulo={`Crescimento mensal e contratos · ${ano}`} icon={TrendingUp} cor="#8b5cf6" sub="Define a meta de crescimento mês a mês e estima o faturamento até dezembro."
      rodape={<Salvar onClick={() => salvar({ plano: { novos, recorrente: recMes, avulsa } })} ok={tabelaOk} msg={msg} />}>
      <div className="flex flex-wrap items-end gap-4 rounded-xl bg-gray-50 p-3">
        <Campo l="Faturamento mensal de partida" v={dados.base} on={(n) => setDados({ ...dados, base: n })} suf="R$" dica={baseReal ? `média dos últimos 3 meses fechados: ${brl(baseReal)}` : "sem histórico: informe"} />
        <Campo l="Meta de crescimento mensal" v={dados.crescimento} on={(n) => setDados({ ...dados, crescimento: n })} suf="% ao mês" />
        {necessario !== null && <button onClick={() => setDados({ ...dados, crescimento: necessario })} className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-semibold hover:bg-gray-100">Usar o necessário ({num(necessario)}% ao mês)</button>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card t={`Estimativa de faturamento ${ano}`} v={brl(total)} s={`dezembro: ${brl(proj[11])}`} />
        <Card t="Faturamento necessário" v={alvoAno ? brl(alvoAno) : "—"} s={alvoAno ? `${total >= alvoAno ? "meta atingida" : `faltam ${brl(alvoAno - total)}`}` : "defina no Financeiro"} />
        <Card t="Crescimento mensal necessário" v={necessario === null ? "—" : `${num(necessario)}%`} s="para fechar o ano no faturamento necessário" />
        <Card t="Mês que cobre os custos" v={mesAtinge >= 0 ? MESES[mesAtinge] : alvoAno ? "Não chega" : "—"} s="primeiro mês acima do faturamento mensal necessário" />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1100px] text-xs">
          <thead><tr className="text-gray-400"><th className="py-1.5 text-left font-semibold">Linha</th>{MESES.map((m) => <th key={m} className="px-1 text-right font-semibold">{m}</th>)}<th className="pl-2 text-right font-semibold">Ano</th></tr></thead>
          <tbody>
            <Linha n="Faturamento estimado" v={proj} cls="font-semibold text-violet-700" />
            {receita && <Linha n="Faturamento planejado" v={receita} />}
            {receita && <tr className="border-t border-gray-100"><td className="py-1.5">Diferença</td>{proj.map((v, k) => <td key={k} className={cn("px-1 text-right tabular-nums", v - receita[k] < 0 ? "text-red-600" : "text-emerald-600")}>{brl(v - receita[k])}</td>)}<td className="pl-2 text-right font-semibold tabular-nums">{brl(total - alvoAno)}</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="space-y-3 rounded-xl border border-gray-200 p-3">
        <div>
          <p className="text-sm font-bold text-gray-900">Contratos recorrentes: quanto do faturamento já fica garantido</p>
          <p className="text-xs text-gray-500">{contratos ? `No Conta Azul há ${contratos.n} contrato(s) ativo(s), somando ${brl(contratos.total)}.` : "Não consegui ler os contratos do Conta Azul."} Um contrato fatura todo mês durante 12 meses: ao entrar, ele passa a cobrir uma fatia do faturamento mensal e reduz o que precisa ser vendido avulso.</p>
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <Campo l="Receita recorrente mensal hoje" v={dados.recorrenteHoje} on={(n) => setDados({ ...dados, recorrenteHoje: n })} suf="R$" dica="confira se o valor dos contratos é mensal" />
          <Campo l="Valor mensal médio por contrato novo" v={dados.valorContrato} on={(n) => setDados({ ...dados, valorContrato: n })} suf="R$" />
          <Campo l="Meta de cobertura por contratos" v={dados.coberturaRecorrente} on={(n) => setDados({ ...dados, coberturaRecorrente: n })} suf="% do necessário" dica="até dezembro" />
          {sugestao && sugestao.total > 0 && <button onClick={() => setDados({ ...dados, contratosNovos: sugestao.porMes })} className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-semibold hover:bg-gray-100">Distribuir {sugestao.total} contrato(s) novo(s) no ano</button>}
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Card t="Contratos novos planejados" v={String(totalNovos)} s={`≈ ${num(totalNovos / 12)} por mês`} />
          <Card t="Recorrente em dezembro" v={brl(recMes[11])} s={alvoRecorrente ? `${num((recMes[11] / alvoRecorrente) * 100)}% da meta de ${brl(alvoRecorrente)}` : undefined} />
          <Card t="Faturamento garantido por contratos" v={brl(soma(recMes))} s={alvoAno ? `${num((garantido / alvoAno) * 100)}% do necessário do ano` : "defina o faturamento no Financeiro"} />
          <Card t="Venda avulsa ainda necessária" v={brl(soma(avulsa))} s={alvoAno ? `${num((soma(avulsa) / alvoAno) * 100)}% do necessário` : undefined} />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1100px] text-xs">
            <thead><tr className="text-gray-400"><th className="py-1.5 text-left font-semibold">Linha</th>{MESES.map((m) => <th key={m} className="px-1 text-right font-semibold">{m}</th>)}<th className="pl-2 text-right font-semibold">Ano</th></tr></thead>
            <tbody>
              <tr className="border-t border-gray-100 font-semibold text-violet-700"><td className="py-1.5">Contratos novos no mês</td>{novos.map((n, k) => <td key={k} className="px-0.5 text-right"><input value={String(n)} onChange={(e) => mudarNovos(k, e.target.value)} inputMode="numeric" className={cn(campo, "w-[4.2rem] text-xs font-bold")} /></td>)}<td className="pl-2 text-right tabular-nums">{totalNovos}</td></tr>
              <Linha n="Receita recorrente do mês" v={recMes} cls="text-violet-700" />
              <Linha n="Faturamento planejado" v={plano} />
              <Linha n="Venda avulsa necessária" v={avulsa} cls="font-bold text-gray-900" />
            </tbody>
          </table>
        </div>
        <p className="text-[11px] text-gray-500">Cada contrato novo conta a partir do mês em que entra, até dezembro. Contratos que já existem seguem o ano todo. A venda avulsa necessária (faturamento planejado − recorrente) é a que alimenta o investimento de marketing.</p>
      </div>
    </Caixa>
  );
}

// ───────────────────────── Logística: SLA de entrega ─────────────────────────
type EtapaSla = { nome: string; entregavel: string; prazo: number; responsavel: string };
const ETAPAS_PADRAO: EtapaSla[] = [
  { nome: "Tratamento do pedido", entregavel: "Dados conferidos, aprovação do cliente e visita agendada", prazo: 2, responsavel: "" },
  { nome: "Material", entregavel: "Material comprado e separado para a equipe", prazo: 5, responsavel: "" },
  { nome: "Execução em campo", entregavel: "Serviço executado e fotos do antes e depois", prazo: 3, responsavel: "" },
  { nome: "Relatório e entrega", entregavel: "Relatório/laudo enviado e aceite do cliente", prazo: 2, responsavel: "" },
  { nome: "Cobrança e pós-venda", entregavel: "Cobrança emitida e contato de satisfação", prazo: 1, responsavel: "" },
];
export function SlaEntrega({ ano, membros }: { ano: number; membros: string[] }) {
  const { dados, setDados, salvar, tabelaOk, msg } = useModelo<{ etapas: EtapaSla[]; metaCumprimento: number }>(ano, "sla", { etapas: ETAPAS_PADRAO, metaCumprimento: 90 });
  type Real = { tipo: string; n: number; mediana: number }[];
  const [real, setReal] = useState<Real | null>(null);
  const [exata, setExata] = useState(false); // true = usa a data de conclusão registrada
  const [pedidos, setPedidos] = useState<{ concl: { dias: number }[]; abertos: { cliente: string; dias: number; etapa: string }[] }>({ concl: [], abertos: [] });
  const carregar = useCallback(async () => {
    const desde = new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10);
    let q = await supabase.from("logistica_pedidos").select("tipo_servico, etapa, criado_em, atualizado_em, concluido_em, cliente_empresa, cliente_nome").gte("criado_em", desde).neq("arquivado", true).limit(5000);
    let comData = true;
    if (q.error) { // a coluna de conclusão ainda não existe: usa a última alteração como aproximação
      comData = false;
      q = await supabase.from("logistica_pedidos").select("tipo_servico, etapa, criado_em, atualizado_em, cliente_empresa, cliente_nome").gte("criado_em", desde).neq("arquivado", true).limit(5000) as typeof q;
    }
    if (q.error) { setReal([]); return; }
    setExata(comData);
    const g: Record<string, number[]> = {};
    const concl: { dias: number }[] = [];
    const abertos: { cliente: string; dias: number; etapa: string }[] = [];
    const agora = new Date();
    for (const p of (q.data ?? []) as any[]) {
      if (p.etapa === "concluido") {
        const fim = comData && p.concluido_em ? p.concluido_em : p.atualizado_em;
        const d = diasUteis(p.criado_em, fim);
        (g[p.tipo_servico || "sem tipo"] ??= []).push(d); concl.push({ dias: d });
      } else if (p.etapa !== "cancelado") abertos.push({ cliente: p.cliente_empresa || p.cliente_nome || "Sem nome", dias: diasUteis(p.criado_em, agora), etapa: p.etapa });
    }
    setReal(Object.entries(g).map(([tipo, v]) => ({ tipo, n: v.length, mediana: mediana(v)! })).sort((a, b) => b.n - a.n));
    setPedidos({ concl, abertos });
  }, []);
  useEffect(() => { carregar(); }, [carregar]);
  const total = soma(dados.etapas.map((e) => e.prazo));
  const dentro = pedidos.concl.length ? Math.round((pedidos.concl.filter((c) => c.dias <= total).length / pedidos.concl.length) * 100) : null;
  const atrasados = pedidos.abertos.filter((a) => a.dias > total).sort((a, b) => b.dias - a.dias);
  const mud = (i: number, p: Partial<EtapaSla>) => setDados({ ...dados, etapas: dados.etapas.map((e, k) => (k === i ? { ...e, ...p } : e)) });
  const campoT = "mt-0.5 w-full rounded-md border border-gray-200 px-2 py-1.5 text-sm outline-none focus:border-orange-400";
  return (
    <Caixa titulo={`SLA de entrega dos serviços · ${ano}`} icon={Timer} cor="#0ea5e9" sub="Prazo máximo por etapa, entregável de cada uma e quem responde. A soma é o prazo prometido ao cliente."
      rodape={<Salvar onClick={() => salvar()} ok={tabelaOk} msg={msg} />}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Card t="Prazo total do SLA" v={`${total} dias úteis`} s="soma das etapas abaixo" />
        {(real ?? []).slice(0, 2).map((r) => <Card key={r.tipo} t={`Hoje · ${r.tipo}`} v={`${num(r.mediana)} dias úteis`} s={`mediana de ${r.n} pedido(s) concluído(s) em 12 meses`} />)}
        {real && real.length === 0 && <Card t="Hoje" v="—" s="sem pedidos concluídos para medir" />}
        {dentro !== null && <Card t="Concluídos dentro do SLA" v={`${dentro}%`} s={`${pedidos.concl.length} pedido(s) em 12 meses, contando da criação do pedido`} />}
        <Card t="Em andamento além do SLA" v={String(atrasados.length)} s={`de ${pedidos.abertos.length} pedido(s) abertos`} />
      </div>
      {atrasados.length > 0 && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-red-700">Pedidos abertos acima de {total} dias úteis</p>
          <ul className="mt-2 divide-y divide-red-100 text-sm">{atrasados.slice(0, 8).map((a, k) => <li key={k} className="flex justify-between gap-3 py-1"><span className="truncate text-gray-800">{a.cliente} <span className="text-xs text-gray-500">· {a.etapa.replace("_", " ")}</span></span><b className="shrink-0 text-red-700">{a.dias} dias úteis</b></li>)}</ul>
          {atrasados.length > 8 && <p className="mt-1 text-xs text-red-700">e mais {atrasados.length - 8}.</p>}
        </div>
      )}
      <Campo l="Meta de cumprimento do SLA" v={dados.metaCumprimento ?? 90} on={(n) => setDados({ ...dados, metaCumprimento: n })} suf="% dos serviços no prazo" dica="usada na varredura quinzenal" />
      <div className="space-y-2">
        {dados.etapas.map((e, i) => (
          <div key={i} className="grid gap-2 rounded-xl border border-gray-200 p-3 md:grid-cols-[1.1fr_2fr_6rem_1fr_2rem]">
            <label className="text-xs text-gray-500">Etapa<input value={e.nome} onChange={(ev) => mud(i, { nome: ev.target.value })} className={campoT} /></label>
            <label className="text-xs text-gray-500">Entregável (o que precisa estar pronto)<input value={e.entregavel} onChange={(ev) => mud(i, { entregavel: ev.target.value })} className={campoT} /></label>
            <label className="text-xs text-gray-500">Prazo (dias)<input value={String(e.prazo).replace(".", ",")} onChange={(ev) => mud(i, { prazo: lerNum(ev.target.value) })} inputMode="decimal" className={cn(campoT, "text-right")} /></label>
            <label className="text-xs text-gray-500">Responsável<select value={e.responsavel} onChange={(ev) => mud(i, { responsavel: ev.target.value })} className={campoT}><option value="">Sem responsável</option>{e.responsavel && !membros.includes(e.responsavel) && <option value={e.responsavel}>{e.responsavel}</option>}{membros.map((m) => <option key={m} value={m}>{m}</option>)}</select></label>
            <button onClick={() => setDados({ ...dados, etapas: dados.etapas.filter((_, k) => k !== i) })} className="self-end rounded-md p-2 text-gray-400 hover:bg-red-50 hover:text-red-600" aria-label="Remover etapa"><Trash2 className="h-4 w-4" /></button>
          </div>
        ))}
        <button onClick={() => setDados({ ...dados, etapas: [...dados.etapas, { nome: "", entregavel: "", prazo: 1, responsavel: "" }] })} className="flex items-center gap-1.5 rounded-lg border border-dashed border-gray-300 px-3 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50"><Plus className="h-3.5 w-3.5" /> Adicionar etapa</button>
      </div>
      <p className="text-[11px] text-gray-500">As etapas e os prazos começam como sugestão: ajuste ao que a equipe consegue cumprir com excelência. {exata ? "O prazo real conta da criação do pedido até a data de conclusão registrada pelo sistema (dias úteis, sem feriados)." : "O prazo real ainda é aproximado (criação até a última alteração). Rode supabase/migrations/20261226_pedido_conclusao.sql para o sistema passar a registrar a data de conclusão."}</p>
    </Caixa>
  );
}
