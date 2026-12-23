import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, RefreshCw, Save, Sparkles, Info } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { calcular, sugerirBudget, ymd, type Entrada, type Resultado } from "@/lib/financeiroMetricas";
import { EstrategiaCaixa } from "@/components/painel/EstrategiaCaixa";
import { carregarMetaMensal } from "@/lib/metaMensal";
import { SaldoCard, FluxoFaturamento, MetasAneis, Indicador } from "@/components/painel/IndicadoresVisuais";
import { Eye, EyeOff } from "lucide-react";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const pct = (n: number | null, d = 1) => (n === null ? "—" : `${n.toLocaleString("pt-BR", { maximumFractionDigits: d })}%`);
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

function Cartao({ titulo, valor, sub, tom, ajuda }: { titulo: string; valor: string; sub?: string; tom?: "bom" | "atencao" | "ruim"; ajuda?: string }) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">{titulo}</p>
        {ajuda && <span title={ajuda} className="text-gray-300"><Info className="h-3.5 w-3.5" /></span>}
      </div>
      <p className={cn("mt-1 text-2xl font-bold tabular-nums", tom === "ruim" ? "text-red-600" : tom === "atencao" ? "text-amber-600" : tom === "bom" ? "text-emerald-700" : "text-gray-900")}>{valor}</p>
      {sub && <p className="mt-1 text-xs text-gray-500">{sub}</p>}
    </div>
  );
}

function Barras({ dados, cor = "bg-emerald-500", valores = false }: { dados: { rotulo: string; valor: number }[]; cor?: string; valores?: boolean }) {
  const max = Math.max(...dados.map((d) => d.valor), 1);
  return (
    <div className="flex h-28 items-stretch gap-1.5">
      {dados.map((d) => (
        <div key={d.rotulo} className="flex min-w-0 flex-1 flex-col items-center" title={`${d.rotulo}: ${brl(d.valor)}`}>
          <span className="h-3 truncate text-[9px] tabular-nums text-gray-400">{valores && d.valor > 0 ? (d.valor >= 1000 ? `${Math.round(d.valor / 1000)}k` : Math.round(d.valor)) : ""}</span>
          <div className="flex w-full flex-1 items-end"><div className={cn("w-full rounded-t", cor)} style={{ height: `${d.valor > 0 ? Math.max((d.valor / max) * 100, 4) : 0}%` }} /></div>
          <span className="mt-1 text-[10px] text-gray-400">{d.rotulo}</span>
        </div>
      ))}
    </div>
  );
}

type LinhaBudget = { id?: string; tipo: "receita" | "custo"; nome: string; valores: number[] };

export function FinanceiroDashboard() {
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [entrada, setEntrada] = useState<Entrada | null>(null);
  // "hoje" no horário de Brasília: o cálculo usa a data em UTC, então desloca o relógio antes
  const hoje = useMemo(() => new Date(Date.now() - new Date().getTimezoneOffset() * 60000), []);
  const [oculto, setOcultoEstado] = useState(() => { try { return localStorage.getItem("fin_oculto") === "1"; } catch { return false; } });
  const setOculto = (v: boolean) => { setOcultoEstado(v); try { localStorage.setItem("fin_oculto", v ? "1" : "0"); } catch { /* sem armazenamento */ } };
  const anoBudget = hoje.getUTCFullYear() + 1;
  const anoAtual = hoje.getUTCFullYear();
  const [budget, setBudget] = useState<LinhaBudget[]>([]);
  const [budgetOk, setBudgetOk] = useState(true); // false = tabela ainda não criada no Supabase
  const [crescimento, setCrescimento] = useState("20");
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setCarregando(true); setErro(null);
    const desde12 = ymd(new Date(Date.UTC(hoje.getUTCFullYear() - 1, hoje.getUTCMonth(), 1)));
    const desdeAno = `${hoje.getUTCFullYear() - 1}-01-01`;
    const desde90 = ymd(new Date(hoje.getTime() - 120 * 86400000));
    const [saldos, cob, pag, vend, nf, cf, dv, ped, pc, cd, bd, meta, bdAtual] = await Promise.all([
      supabase.from("ca_saldos").select("saldo, ativo").limit(100),
      supabase.from("ca_cobrancas").select("valor, valor_pago, vencimento, pago_em, status, tipo").gte("vencimento", desde12).limit(5000),
      supabase.from("ca_contas_pagar").select("valor, valor_pago, vencimento, pago_em, status, categoria").gte("vencimento", desde12).limit(5000),
      supabase.from("ca_vendas").select("valor_total, status, data_emissao").gte("data_emissao", desdeAno).limit(5000),
      supabase.from("ca_nfse").select("valor_servicos, situacao, data_emissao").gte("data_emissao", desdeAno).limit(10000),
      supabase.from("financeiro_custos_fixos").select("valor_mensal, ativo").limit(500),
      supabase.from("financeiro_dividas").select("parcela_mensal, valor_total, valor_pago, ativo").limit(500),
      supabase.from("logistica_pedidos").select("id, cliente_nome, cliente_empresa, valor_venda, tipo_cobranca, etapa, status_cobranca, criado_em").gte("criado_em", desde12).limit(5000),
      supabase.from("pedido_custos").select("pedido_id, categoria, valor, quantidade").limit(20000),
      supabase.from("custo_atendimento_dia").select("dia, cliente_nome, valor, total_dia").gte("dia", desde90).limit(5000),
      supabase.from("financeiro_budget").select("id, tipo, nome, valores, ordem").eq("ano", anoBudget).order("ordem"),
      carregarMetaMensal().catch(() => null),
      supabase.from("financeiro_budget").select("tipo, valores").eq("ano", anoAtual).eq("tipo", "receita"),
    ]);
    const falha = [saldos, cob, pag, vend, cf, dv, ped].find((r) => r.error);
    if (falha) { setErro(falha.error!.message); setCarregando(false); return; }
    setEntrada({
      saldo: (saldos.data ?? []).filter((s: { ativo: boolean }) => s.ativo !== false).reduce((t, s: { saldo: number }) => t + (Number(s.saldo) || 0), 0),
      cobrancas: (cob.data ?? []) as Entrada["cobrancas"],
      contasPagar: (pag.data ?? []) as Entrada["contasPagar"],
      vendas: (vend.data ?? []) as Entrada["vendas"],
      metaMensal: meta?.meta ?? 0,
      metaPlanejada: bdAtual.error ? null : Array.from({ length: 12 }, (_, m) => (bdAtual.data ?? []).reduce((t, l: { valores: number[] }) => t + (Number((l.valores ?? [])[m]) || 0), 0)),
      nfse: nf.error ? null : ((nf.data ?? []) as NonNullable<Entrada["nfse"]>),
      custosFixos: (cf.data ?? []) as Entrada["custosFixos"],
      dividas: (dv.data ?? []) as Entrada["dividas"],
      pedidos: (ped.data ?? []) as Entrada["pedidos"],
      pedidoCustos: (pc.data ?? []) as Entrada["pedidoCustos"], // opcional: sem a tabela, a margem usa só o que existir
      custosDia: (cd.data ?? []) as Entrada["custosDia"],      // opcional: depende do rateio de deslocamento
    });
    if (bd.error) { setBudgetOk(false); setBudget([]); }
    else { setBudgetOk(true); setBudget((bd.data ?? []).map((l: { id: string; tipo: "receita" | "custo"; nome: string; valores: number[] }) => ({ id: l.id, tipo: l.tipo, nome: l.nome, valores: (l.valores ?? []).map(Number) }))); }
    setCarregando(false);
  }, [hoje, anoBudget, anoAtual]);

  useEffect(() => { carregar(); }, [carregar]);

  const r: Resultado | null = useMemo(() => (entrada ? calcular(entrada, hoje) : null), [entrada, hoje]);

  function gerarSugestao() {
    if (!r) return;
    const g = Number(crescimento.replace(",", "."));
    setBudget(sugerirBudget(r, Number.isFinite(g) ? g : 0));
    setMsg("Sugestão gerada a partir do ano atual. Ajuste os valores e salve.");
  }
  function mudar(i: number, m: number, v: string) {
    const num = Number(v.replace(/\./g, "").replace(",", ".")) || 0;
    setBudget((b) => b.map((l, k) => (k === i ? { ...l, valores: l.valores.map((x, j) => (j === m ? num : x)) } : l)));
  }
  async function salvarBudget() {
    setSalvando(true); setMsg(null);
    const del = await supabase.from("financeiro_budget").delete().eq("ano", anoBudget);
    if (del.error) { setMsg(`Não foi possível salvar: ${del.error.message}`); setSalvando(false); return; }
    const ins = await supabase.from("financeiro_budget").insert(budget.map((l, i) => ({ ano: anoBudget, tipo: l.tipo, nome: l.nome, valores: l.valores, ordem: i })));
    setMsg(ins.error ? `Não foi possível salvar: ${ins.error.message}` : "Orçamento salvo.");
    setSalvando(false);
    if (!ins.error) carregar();
  }

  if (carregando && !r) return <div className="flex items-center gap-2 p-6 text-sm text-gray-500"><Loader2 className="h-4 w-4 animate-spin" /> Calculando o painel financeiro…</div>;
  if (erro) return <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">Não foi possível ler os dados: {erro}</div>;
  if (!r) return null;

  const saudeTom = r.caixa.saude === "verde" ? "bom" : r.caixa.saude === "amarelo" ? "atencao" : r.caixa.saude === "vermelho" ? "ruim" : undefined;
  const saudeTxt = r.caixa.saude === "verde" ? "Saudável" : r.caixa.saude === "amarelo" ? "Atenção" : r.caixa.saude === "vermelho" ? "Crítico" : "Sem histórico";
  const totalBudget = (tipo: "receita" | "custo", m: number) => budget.filter((l) => l.tipo === tipo).reduce((s, l) => s + (l.valores[m] || 0), 0);
  const resultadoMes = MESES.map((_, m) => totalBudget("receita", m) - totalBudget("custo", m));
  let acum = 0;
  const resultadoAcum = resultadoMes.map((v) => (acum += v));
  const receitaAno = MESES.reduce((s, _, m) => s + totalBudget("receita", m), 0);
  const custoAno = MESES.reduce((s, _, m) => s + totalBudget("custo", m), 0);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <p className="text-sm text-gray-500">Painel financeiro da empresa. Tudo vem do que já está lançado no sistema e no Conta Azul.</p>
        <div className="flex items-center gap-2">
          <button onClick={() => setOculto(!oculto)} className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50">
            {oculto ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />} {oculto ? "Mostrar valores" : "Ocultar valores"}
          </button>
          <button onClick={carregar} className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50">
            <RefreshCw className={cn("h-3.5 w-3.5", carregando && "animate-spin")} /> Atualizar
          </button>
        </div>
      </div>

      {/* Saldo e faturamento */}
      <div className="grid gap-4 lg:grid-cols-5">
        <div className="lg:col-span-2"><SaldoCard saldo={r.saldo} serie={r.saldoSerie} oculto={oculto} setOculto={setOculto} /></div>
        <div className="lg:col-span-3"><FluxoFaturamento ano={String(hoje.getUTCFullYear())} porMes={r.faturamento.porMes} oculto={oculto} /></div>
      </div>
      <p className="-mt-3 text-xs text-gray-500">
        {r.faturamento.fonte === "notas" ? `${r.faturamento.notas} notas fiscais de serviço emitidas em ${hoje.getUTCFullYear()} (canceladas e com falha ficam de fora)` : `${r.faturamento.notas} vendas faturadas em ${hoje.getUTCFullYear()}. As notas fiscais ainda não foram sincronizadas`}.
      </p>

      {/* Metas */}
      <MetasAneis metas={r.metas} oculto={oculto} origem={r.metasOrigem} ano={anoAtual} />
      {r.metas[2].meta === 0 && <p className="-mt-3 text-xs text-amber-700">A meta mensal está zerada porque não há custos fixos, parcelas ou materiais cadastrados.</p>}

      {/* Indicadores */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Indicador titulo="Custos totais mensais" valor={oculto ? "R$ ••••" : brl(r.custos.estrutural)} cor="#fb923c"
          sub={oculto ? undefined : `Fixos ${brl(r.custos.fixos)} + parcelas ${brl(r.custos.parcelas)}. Saídas reais: ${brl(r.custos.saidasMedias)}/mês`} />
        <Indicador titulo="Margem de contribuição" valor={pct(r.pedidos.contribuicaoPct)} pct={r.pedidos.contribuicaoPct} cor="#34d399" brilho="verde"
          sub={r.pedidos.comCusto ? `Só pedidos com custo lançado: ${r.pedidos.comCusto} de ${r.pedidos.total} (12 meses)` : `Nenhum dos ${r.pedidos.total} pedidos tem custo lançado ainda`} />
        <Indicador titulo="Margem média dos pedidos" valor={pct(r.pedidos.margemMediaPct)} pct={r.pedidos.margemMediaPct} cor="#a78bfa" brilho="roxo"
          sub={r.pedidos.lucroPorPedido === null ? "Precisa de pedidos com custo lançado" : oculto ? undefined : `Sobra por pedido depois de ratear a estrutura: ${brl(r.pedidos.lucroPorPedido)}`} />
        <Indicador titulo="Ponto de equilíbrio" valor={oculto ? "R$ ••••" : r.equilibrio.valor === null ? "—" : brl(r.equilibrio.valor)}
          pct={r.equilibrio.valor ? (r.equilibrio.vendidoNoMes / r.equilibrio.valor) * 100 : null} cor={r.equilibrio.falta === 0 ? "#34d399" : "#fb923c"}
          sub={oculto ? undefined : r.equilibrio.valor === null ? "Sem custos cadastrados" : r.equilibrio.semCustos ? `Mínimo (só a estrutura), pois faltam custos nos pedidos. Vendido no mês: ${brl(r.equilibrio.vendidoNoMes)}` : r.equilibrio.falta === 0 ? `Atingido: vendido ${brl(r.equilibrio.vendidoNoMes)} no mês` : `Falta vender ${brl(r.equilibrio.falta ?? 0)} (vendido no mês: ${brl(r.equilibrio.vendidoNoMes)})`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-1">
        <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">Saúde do caixa (média de 6 meses)</p>
            <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", r.caixa.saude === "verde" ? "bg-emerald-100 text-emerald-700" : r.caixa.saude === "amarelo" ? "bg-amber-100 text-amber-700" : r.caixa.saude === "vermelho" ? "bg-red-100 text-red-700" : "bg-gray-100 text-gray-500")}>{saudeTxt}</span>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-3 text-sm">
            <div><p className="text-xs text-gray-400">Entra por mês</p><p className="font-bold tabular-nums text-emerald-700">{brl(r.caixa.mediaEntradas)}</p></div>
            <div><p className="text-xs text-gray-400">Sai por mês</p><p className="font-bold tabular-nums text-red-600">{brl(r.caixa.mediaSaidas)}</p></div>
            <div><p className="text-xs text-gray-400">Fluxo líquido</p><p className={cn("font-bold tabular-nums", r.caixa.liquido < 0 ? "text-red-600" : "text-emerald-700")}>{brl(r.caixa.liquido)}</p></div>
          </div>
          <p className="mt-2 text-xs text-gray-500">
            Saldo {brl(r.saldo)}{r.caixa.folego !== null ? ` · dá para ${r.caixa.folego.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} meses de saídas` : ""}
            {r.caixa.cobertura !== null ? ` · entradas cobrem ${pct(r.caixa.cobertura * 100, 0)} das saídas` : ""}.
          </p>
          <div className="mt-3"><Barras dados={r.caixa.fluxo.map((f) => ({ rotulo: MESES[Number(f.mes.slice(5)) - 1], valor: f.entradas }))} valores /></div>
          <p className="mt-1 text-[11px] text-gray-400">Barras: entradas recebidas por mês (cobranças pagas no Conta Azul).</p>
        </div>

      </div>

      {/* Linha 3 */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">Custo médio de execução por cliente</p>
          {r.execucao.visitas === 0 ? (
            <p className="mt-2 text-sm text-gray-500">Ainda sem rateio de deslocamento. Rode o rateio (combustível, pedágio e alimentação do Conta Azul divididos pelos clientes atendidos no dia) para este número aparecer.</p>
          ) : (
            <>
              <div className="mt-2 grid grid-cols-3 gap-3">
                <div><p className="text-xs text-gray-400">Por visita</p><p className="text-lg font-bold tabular-nums">{brl(r.execucao.custoPorVisita ?? 0)}</p></div>
                <div><p className="text-xs text-gray-400">Por dia de rota</p><p className="text-lg font-bold tabular-nums">{brl(r.execucao.custoMedioDia ?? 0)}</p></div>
                <div><p className="text-xs text-gray-400">Visitas (90 dias)</p><p className="text-lg font-bold tabular-nums">{r.execucao.visitas}</p></div>
              </div>
              <p className="mt-3 text-xs font-semibold text-gray-500">Clientes mais caros de atender</p>
              <ul className="mt-1 divide-y divide-gray-100 text-sm">
                {r.execucao.clientes.map((c) => (
                  <li key={c.nome} className="flex items-center justify-between py-1.5"><span className="truncate pr-2">{c.nome} <span className="text-xs text-gray-400">· {c.visitas} visita(s)</span></span><b className="tabular-nums">{brl(c.media)}</b></li>
                ))}
              </ul>
            </>
          )}
          <p className="mt-2 text-[11px] text-gray-400">Base: combustível, pedágio e alimentação pagos por dia, divididos pelos clientes atendidos no dia (agenda de atendimentos).</p>
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">Vendido e ainda não cobrado</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-amber-600">{brl(r.aCobrar.total)}</p>
          <p className="text-xs text-gray-500">{r.aCobrar.qtd} pedido(s) em Vendas aguardando cobrança, do mais antigo para o mais novo</p>
          <ul className="mt-2 divide-y divide-gray-100 text-sm">
            {r.aCobrar.lista.map((p) => (
              <li key={p.id} className="flex items-center justify-between py-1.5">
                <span className="truncate pr-2">{p.cliente_empresa || p.cliente_nome || "Sem nome"} <span className="text-xs text-gray-400">· {new Date(p.criado_em).toLocaleDateString("pt-BR")}</span></span>
                <b className="tabular-nums">{brl(Number(p.valor_venda) || 0)}</b>
              </li>
            ))}
            {r.aCobrar.qtd === 0 && <li className="py-2 text-gray-500">Nada pendente.</li>}
          </ul>
        </div>
      </div>

      {/* Estratégia de caixa */}
      <section className="space-y-3">
        <h2 className="text-base font-bold text-gray-900">Estratégia de caixa</h2>
        <EstrategiaCaixa oculto={oculto} hojeStr={ymd(hoje)} />
      </section>

      {/* Orçamento */}
      <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">Planejamento {anoBudget} (budget)</p>
            <p className="text-xs text-gray-500">Receita e custos mês a mês. O resultado e o acumulado se recalculam enquanto você edita.</p>
          </div>
          {budgetOk && (
            <div className="flex items-center gap-2 text-xs">
              <label className="text-gray-500">Crescimento sobre {hoje.getUTCFullYear()}</label>
              <input value={crescimento} onChange={(e) => setCrescimento(e.target.value)} className="w-14 rounded border border-gray-200 px-2 py-1 text-right" inputMode="decimal" />%
              <button onClick={gerarSugestao} className="flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 font-semibold text-emerald-700 hover:bg-emerald-100"><Sparkles className="h-3.5 w-3.5" /> Gerar sugestão</button>
              <button onClick={salvarBudget} disabled={salvando || !budget.length} className="flex items-center gap-1 rounded-lg bg-[#1a6b2f] px-3 py-1.5 font-semibold text-white hover:bg-[#155824] disabled:opacity-50">{salvando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} Salvar</button>
            </div>
          )}
        </div>
        {!budgetOk ? (
          <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Falta criar a tabela do orçamento no Supabase. Rode uma vez o arquivo <code>supabase/migrations/20261223_financeiro_budget.sql</code> no SQL Editor e atualize esta tela.</p>
        ) : budget.length === 0 ? (
          <p className="mt-3 text-sm text-gray-500">Nenhum orçamento para {anoBudget}. Toque em “Gerar sugestão” para começar a partir do ano atual.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[900px] text-xs">
              <thead><tr className="text-gray-400"><th className="py-1 text-left font-medium">Item</th>{MESES.map((m) => <th key={m} className="px-1 py-1 text-right font-medium">{m}</th>)}<th className="px-1 py-1 text-right font-medium">Ano</th></tr></thead>
              <tbody>
                {budget.map((l, i) => (
                  <tr key={i} className="border-t border-gray-100">
                    <td className="py-1 pr-2 font-medium text-gray-700">{l.nome}</td>
                    {l.valores.map((v, m) => (
                      <td key={m} className="px-0.5 py-0.5"><input defaultValue={v ? String(v).replace(".", ",") : ""} key={`${i}-${m}-${v}`} onBlur={(e) => mudar(i, m, e.target.value)} inputMode="decimal" className="w-full min-w-[56px] rounded border border-transparent px-1 py-0.5 text-right tabular-nums hover:border-gray-200 focus:border-emerald-400 focus:outline-none" /></td>
                    ))}
                    <td className="px-1 text-right font-semibold tabular-nums">{brl(l.valores.reduce((s, v) => s + v, 0))}</td>
                  </tr>
                ))}
                <tr className="border-t-2 border-gray-200 font-semibold"><td className="py-1">Resultado</td>{resultadoMes.map((v, m) => <td key={m} className={cn("px-1 text-right tabular-nums", v < 0 ? "text-red-600" : "text-emerald-700")}>{Math.round(v).toLocaleString("pt-BR")}</td>)}<td className={cn("px-1 text-right tabular-nums", receitaAno - custoAno < 0 ? "text-red-600" : "text-emerald-700")}>{brl(receitaAno - custoAno)}</td></tr>
                <tr className="text-gray-500"><td className="py-1">Acumulado</td>{resultadoAcum.map((v, m) => <td key={m} className={cn("px-1 text-right tabular-nums", v < 0 && "text-red-600")}>{Math.round(v).toLocaleString("pt-BR")}</td>)}<td /></tr>
              </tbody>
            </table>
          </div>
        )}
        {msg && <p className="mt-2 text-xs text-gray-600">{msg}</p>}
      </div>
    </div>
  );
}
