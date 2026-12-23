import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { configPadrao, planoCaixa, type Config, type EntradaCaixa, type Item } from "@/lib/estrategiaCaixa";
import { Escuro } from "@/components/painel/IndicadoresVisuais";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dm = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}`;
const FECHADO = ["RECEIVED", "PAID", "ACQUITTED", "RECEBIDO", "PAGO", "CANCELED", "CANCELLED", "CANCELADO"];
const aberta = (c: { pago_em: string | null; status?: string | null }) => !c.pago_em && !FECHADO.includes(String(c.status ?? "").toUpperCase());
const ehDistribuicao = (c: { nome?: string | null; categoria?: string | null }) => String(c.categoria ?? "").toLowerCase() === "pessoal" || /pr[oó][- ]?labore|adiantamento/i.test(String(c.nome ?? ""));

export function EstrategiaCaixa({ oculto, hojeStr }: { oculto: boolean; hojeStr: string }) {
  const [dados, setDados] = useState<Omit<EntradaCaixa, "config"> | null>(null);
  const [config, setConfig] = useState<Config>(configPadrao);
  const [tabelaOk, setTabelaOk] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [pisoTxt, setPisoTxt] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setErro(null);
    const desde = new Date(Date.parse(`${hojeStr}T12:00:00Z`) - 400 * 86400000).toISOString().slice(0, 10);
    const [sd, cb, pg, cf, dv, es] = await Promise.all([
      supabase.from("ca_saldos").select("saldo, ativo").limit(100),
      supabase.from("ca_cobrancas").select("valor, vencimento, pago_em, status, tipo, cliente_nome").gte("vencimento", desde).limit(5000),
      supabase.from("ca_contas_pagar").select("valor, vencimento, pago_em, status, fornecedor_nome").gte("vencimento", desde).limit(5000),
      supabase.from("financeiro_custos_fixos").select("nome, categoria, valor_mensal, ativo").limit(500),
      supabase.from("financeiro_dividas").select("parcela_mensal, valor_total, valor_pago, ativo").limit(500),
      supabase.from("financeiro_estrategia").select("config").eq("id", 1).maybeSingle(),
    ]);
    const falha = [sd, cb, pg, cf, dv].find((r) => r.error);
    if (falha) { setErro(falha.error!.message); return; }
    const nome = (o: Record<string, unknown>, ...ks: string[]) => String(ks.map((k) => o[k]).find(Boolean) ?? "Sem nome");
    const aReceber: Item[] = (cb.data ?? []).filter((c: any) => (!c.tipo || ["receita", "income"].includes(c.tipo)) && aberta(c) && c.vencimento).map((c: any) => ({ valor: Number(c.valor) || 0, vencimento: c.vencimento, nome: nome(c, "cliente_nome") }));
    const aPagar: Item[] = (pg.data ?? []).filter((c: any) => aberta(c) && c.vencimento).map((c: any) => ({ valor: Number(c.valor) || 0, vencimento: c.vencimento, nome: nome(c, "fornecedor_nome") }));
    const ativos = (cf.data ?? []).filter((c: any) => c.ativo);
    setDados({
      hoje: hojeStr,
      saldo: (sd.data ?? []).filter((s: any) => s.ativo !== false).reduce((t: number, s: any) => t + (Number(s.saldo) || 0), 0),
      aReceber, aPagar,
      fixosMensal: ativos.filter((c: any) => !ehDistribuicao(c)).reduce((t: number, c: any) => t + (Number(c.valor_mensal) || 0), 0),
      distribuicaoMensal: ativos.filter(ehDistribuicao).reduce((t: number, c: any) => t + (Number(c.valor_mensal) || 0), 0),
      parcelasMensal: (dv.data ?? []).filter((d: any) => d.ativo && (Number(d.valor_pago) || 0) < (Number(d.valor_total) || 0)).reduce((t: number, d: any) => t + (Number(d.parcela_mensal) || 0), 0),
    });
    if (es.error) setTabelaOk(false);
    else { setTabelaOk(true); const c = { ...configPadrao, ...((es.data?.config as Partial<Config>) ?? {}) }; setConfig(c); setPisoTxt(c.piso ? String(c.piso).replace(".", ",") : ""); }
  }, [hojeStr]);
  useEffect(() => { carregar(); }, [carregar]);

  const p = useMemo(() => (dados ? planoCaixa({ ...dados, config }) : null), [dados, config]);

  async function salvar(nova: Config, aviso: string) {
    setConfig(nova);
    if (!tabelaOk) { setMsg("A tabela da estratégia ainda não existe no Supabase: a mudança vale só nesta tela."); return; }
    const { error } = await supabase.from("financeiro_estrategia").upsert({ id: 1, config: nova, atualizado_em: new Date().toISOString() });
    setMsg(error ? `Não consegui salvar: ${error.message}` : aviso);
  }
  const v = (n: number) => (oculto ? "R$ ••••" : brl(n));

  if (erro) return <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">Estratégia de caixa: {erro}</div>;
  if (!p || !dados) return <div className="rounded-2xl border border-gray-200 bg-white p-4 text-sm text-gray-500">Calculando a estratégia de caixa…</div>;

  const W = 640, H = 120;
  const vals = p.serie.flatMap((s) => [s.tudo, s.plano, p.piso]);
  const lo = Math.min(...vals), hi = Math.max(...vals), span = hi - lo || 1;
  const x = (i: number) => (i / (p.serie.length - 1)) * W, y = (n: number) => H - ((n - lo) / span) * (H - 8) - 4;
  const linha = (k: "tudo" | "plano") => p.serie.map((s, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(s[k]).toFixed(1)}`).join(" ");
  const aviso = p.naoCabem.length > 0;

  return (
    <div className="space-y-4">
      <Escuro brilho={aviso ? "laranja" : "verde"}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-white/50">Estratégia de caixa · o novo zero</p>
            <p className="mt-1 text-3xl font-bold tabular-nums">{v(p.livre)}</p>
            <p className="mt-1 text-xs text-white/50">livre acima do piso de {v(p.piso)} (saldo {v(p.saldo)})</p>
          </div>
          <div className="flex items-end gap-2">
            <label className="text-xs text-white/60">Piso (novo zero)
              <input value={pisoTxt} onChange={(e) => setPisoTxt(e.target.value)} inputMode="decimal" placeholder="0" className="mt-1 block w-32 rounded-lg bg-white/10 px-3 py-2 text-sm text-white outline-none ring-1 ring-white/10 focus:ring-orange-400" />
            </label>
            <button onClick={() => { const n = Number(pisoTxt.replace(/\./g, "").replace(",", ".")) || 0; salvar({ ...config, piso: n, historico: [...config.historico, { data: hojeStr, de: config.piso, para: n }].slice(-8) }, "Piso salvo."); }} className="rounded-lg bg-orange-500 px-4 py-2 text-sm font-semibold hover:bg-orange-400">Salvar</button>
          </div>
        </div>
        {p.subirPisoPara !== null && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white/5 p-3 ring-1 ring-white/10">
            <p className="text-sm text-white/80">Dá para <b>resignificar o zero</b>: o caixa aguenta o piso em <b>{v(p.subirPisoPara)}</b> e ainda paga tudo que vence nos próximos {p.horizonte} dias.</p>
            <button onClick={() => { setPisoTxt(String(p.subirPisoPara).replace(".", ",")); salvar({ ...config, piso: p.subirPisoPara!, historico: [...config.historico, { data: hojeStr, de: config.piso, para: p.subirPisoPara! }].slice(-8) }, `Novo zero: ${brl(p.subirPisoPara!)}.`); }} className="rounded-lg bg-white/15 px-3.5 py-2 text-sm font-semibold hover:bg-white/25">Subir para {v(p.subirPisoPara)}</button>
          </div>
        )}
        {config.historico.length > 0 && <p className="mt-3 text-[11px] text-white/40">Histórico do zero: {config.historico.map((h) => `${dm(h.data)} ${oculto ? "••" : `${Math.round(h.de)}→${Math.round(h.para)}`}`).join(" · ")}</p>}
        {msg && <p className="mt-2 text-xs text-emerald-300">{msg}</p>}
        {!tabelaOk && <p className="mt-2 text-xs text-amber-300">Para o piso ficar salvo, rode uma vez <code>supabase/migrations/20261224_financeiro_estrategia.sql</code> no SQL Editor.</p>}
      </Escuro>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm lg:col-span-2">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">Caixa nos próximos {p.horizonte} dias</p>
          <p className={cn("mt-1 text-sm", aviso ? "text-red-600" : "text-gray-600")}>
            {p.primeiroAbaixoDoPiso ? `Pagando tudo no vencimento, o caixa fica abaixo do piso em ${dm(p.primeiroAbaixoDoPiso)} (mínimo ${v(p.menorSePagarTudo.valor)}).` : "Pagando tudo no vencimento, o caixa não cai abaixo do piso."}
            {" "}Com o plano abaixo, o ponto mais baixo é {v(p.menorComPlano.valor)} em {dm(p.menorComPlano.data)}.
          </p>
          <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 h-32 w-full" preserveAspectRatio="none">
            <line x1="0" x2={W} y1={y(p.piso)} y2={y(p.piso)} stroke="#f59e0b" strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />
            <path d={linha("tudo")} fill="none" stroke="#f87171" strokeWidth="2" vectorEffect="non-scaling-stroke" />
            <path d={linha("plano")} fill="none" stroke="#10b981" strokeWidth="2.4" vectorEffect="non-scaling-stroke" />
          </svg>
          <p className="mt-1 text-[11px] text-gray-500"><span className="text-emerald-600">●</span> com o plano · <span className="text-red-500">●</span> pagando tudo no vencimento · <span className="text-amber-500">- -</span> piso. Considera custos fixos, parcelas das dívidas (dia 10) e pró-labore/adiantamento (dia 5) além das contas do Conta Azul.</p>
        </div>
        <div className="space-y-4">
          <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">Pró-labore seguro</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-gray-900">{v(p.distribuicaoSegura.porMes)}<span className="text-xs font-medium text-gray-400"> /mês</span></p>
            <p className="mt-1 text-xs text-gray-500">Máximo que dá para retirar sem furar o piso. Planejado hoje: {v(p.distribuicaoSegura.planejada)}.{p.distribuicaoSegura.planejada > p.distribuicaoSegura.porMes && <b className="text-red-600"> Está acima do seguro.</b>}</p>
          </div>
          <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">Recebíveis atrasados</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-amber-600">{v(p.recebiveisAtrasados.total)}</p>
            <p className="mt-1 text-xs text-gray-500">{p.recebiveisAtrasados.itens.length} cobrança(s) vencida(s) que ainda não entraram. Cobrar isso é o jeito mais rápido de subir o zero.</p>
          </div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Lista titulo="Pagar hoje" cor="text-emerald-700" itens={p.pagarHoje} vazio="Nada para pagar hoje." v={v} />
        <Lista titulo="Esperar a data certa" cor="text-sky-700" itens={p.aguardar} vazio="Nenhuma conta adiada." v={v} mostrarData />
        <Lista titulo={`Não cabe sem furar o piso (${v(p.totalNaoCabe)})`} cor="text-red-700" itens={p.naoCabem} vazio="Tudo cabe no plano." v={v} />
      </div>
      <p className="text-xs text-gray-500">Contas e cobranças em aberto do Conta Azul. Conta vencida é paga assim que o caixa permitir, sempre respeitando o piso. Isto é um plano de caixa, não orientação contábil ou jurídica.</p>
    </div>
  );
}

function Lista({ titulo, cor, itens, vazio, v, mostrarData }: { titulo: string; cor: string; itens: { nome?: string; valor: number; vencimento: string; pagarEm: string | null }[]; vazio: string; v: (n: number) => string; mostrarData?: boolean }) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
      <p className={cn("text-[11px] font-semibold uppercase tracking-wide", cor)}>{titulo}</p>
      {itens.length === 0 ? <p className="mt-2 text-sm text-gray-400">{vazio}</p> : (
        <ul className="mt-2 max-h-64 divide-y divide-gray-100 overflow-auto text-sm">
          {itens.slice(0, 40).map((i, k) => (
            <li key={k} className="flex items-center justify-between gap-3 py-1.5">
              <span className="min-w-0 truncate text-gray-700">{i.nome}<span className="ml-1 text-xs text-gray-400">vence {dm(i.vencimento)}{mostrarData && i.pagarEm ? ` · pagar ${dm(i.pagarEm)}` : ""}</span></span>
              <b className="shrink-0 tabular-nums text-gray-900">{v(i.valor)}</b>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
