// Regras de cálculo do dashboard financeiro. Funções puras: recebem os dados já lidos e devolvem números.
// Nada aqui inventa valor: sem dado suficiente, o campo vem null e a tela explica.

export type Cobranca = { valor: number; valor_pago: number | null; vencimento: string | null; pago_em: string | null; status?: string | null; tipo?: string | null };
export type ContaPagar = { valor: number; valor_pago: number | null; vencimento: string | null; pago_em: string | null; status?: string | null; categoria?: string | null };
export type Nfse = { valor_servicos: number; situacao: string | null; data_emissao: string | null };
export type Venda = { valor_total: number; status: string | null; data_emissao: string | null };
export type CustoFixo = { valor_mensal: number; ativo: boolean };
export type Divida = { parcela_mensal: number; valor_total: number; valor_pago: number; ativo: boolean };
export type Pedido = {
  id: string; cliente_nome: string | null; cliente_empresa: string | null; valor_venda: number | null;
  tipo_cobranca: string | null; etapa: string | null; status_cobranca: string | null; criado_em: string;
};
export type PedidoCusto = { pedido_id: string; categoria: string; valor: number; quantidade: number | null };
export type CustoDia = { dia: string; cliente_nome: string | null; valor: number; total_dia: number };

export type Entrada = {
  saldo: number;
  cobrancas: Cobranca[];
  contasPagar: ContaPagar[];
  vendas: Venda[];
  nfse: Nfse[] | null; // null = tabela de notas indisponível
  metaMensal: number;  // meta de vendas do mês (fixos + parcelas + materiais), a mesma regra do Financeiro
  metaPlanejada?: number[] | null; // faturamento planejado mês a mês (jan..dez) do ano atual, do planejamento financeiro; tem prioridade
  custosFixos: CustoFixo[];
  dividas: Divida[];
  pedidos: Pedido[];
  pedidoCustos: PedidoCusto[];
  custosDia: CustoDia[];
};

const n = (v: unknown) => Number(v) || 0;
const r2 = (v: number) => Math.round(v * 100) / 100;
export const ymd = (d: Date) => d.toISOString().slice(0, 10);
const addMonths = (ym: string, k: number) => {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + k, 1));
  return d.toISOString().slice(0, 7);
};
const cancelada = (s: string | null | undefined) => /cancel/i.test(s ?? "");

// Mesmas regras do Dashboard principal: o status do Conta Azul pode vir em JSON.
const statusTexto = (st: unknown) => {
  const raw = String(st ?? "");
  try { const j = JSON.parse(raw); return `${j?.nome ?? j?.NOME ?? ""} ${j?.descricao ?? j?.DESCRICAO ?? ""}`.toUpperCase(); } catch { return raw.toUpperCase(); }
};
/** Venda de verdade = faturada (nota emitida) e não cancelada depois. Orçamentos ficam de fora. */
/** Nota fiscal de serviço que vale como venda: emitida com sucesso, nunca cancelada ou com falha. */
export const nfseValida = (st: string | null | undefined) => { const t = String(st ?? "").toUpperCase(); return /EMITID|NORMAL|PROCESSAD|GERAD|SUCESSO/.test(t) && !/CANCEL|FALHA|ERRO|REJEIT/.test(t); };
export const vendaFaturada = (st: unknown) => { const t = statusTexto(st); return /FATURAD/.test(t) && !/CANCEL|ESTORN|DEVOLV/.test(t); };
const RECEBIDO = ["RECEIVED", "PAID", "ACQUITTED", "RECEBIDO", "PAGO"];
const CANCELADO = ["CANCELED", "CANCELLED", "CANCELADO"];
const upper = (s: unknown) => String(s ?? "").toUpperCase();
/** Conta liquidada: tem data de pagamento ou o status diz que foi paga. A data usada é a do pagamento, ou o vencimento se o Conta Azul não trouxe. */
const liquidada = (c: { pago_em: string | null; status?: string | null }) => !!c.pago_em || RECEBIDO.includes(upper(c.status));
const dataLiquidacao = (c: { pago_em: string | null; vencimento: string | null }) => c.pago_em ?? c.vencimento;

/** Pedido que entra nas médias: vendido de verdade, com valor, não cancelado e cobrado do cliente. */
export const pedidoValido = (p: Pedido) =>
  n(p.valor_venda) > 0 && p.etapa !== "cancelado" && p.tipo_cobranca !== "sem_cobranca";

export function calcular(e: Entrada, hoje: Date) {
  const hojeStr = ymd(hoje);
  const mesAtual = hojeStr.slice(0, 7);
  const ano = hojeStr.slice(0, 4);

  // ── Custos da estrutura ──
  const fixos = e.custosFixos.filter((c) => c.ativo).reduce((s, c) => s + n(c.valor_mensal), 0);
  const parcelas = e.dividas.filter((d) => d.ativo && n(d.valor_pago) < n(d.valor_total)).reduce((s, d) => s + n(d.parcela_mensal), 0);
  const estrutural = r2(fixos + parcelas);

  // ── Pedidos (últimos 12 meses): margem de contribuição e lucro por pedido ──
  const desde = ymd(new Date(Date.UTC(hoje.getUTCFullYear() - 1, hoje.getUTCMonth(), hoje.getUTCDate())));
  const custoDe = new Map<string, number>();
  for (const c of e.pedidoCustos) custoDe.set(c.pedido_id, (custoDe.get(c.pedido_id) ?? 0) + n(c.valor) * (n(c.quantidade) || 1));
  const pedidos = e.pedidos.filter((p) => pedidoValido(p) && p.criado_em.slice(0, 10) >= desde);
  // Margem só faz sentido onde há custo lançado: sem custo a margem seria 100% de mentira.
  const linhas = pedidos.map((p) => {
    const venda = n(p.valor_venda), custo = custoDe.get(p.id) ?? 0;
    return { venda, custo, margem: venda - custo };
  }).filter((l) => l.custo > 0);
  const totalValidos = pedidos.length;
  const somaVenda = linhas.reduce((s, l) => s + l.venda, 0);
  const somaMargem = linhas.reduce((s, l) => s + l.margem, 0);
  const comCusto = linhas.length;
  const contribuicaoPct = somaVenda > 0 ? (somaMargem / somaVenda) * 100 : null;
  const margemMediaPct = linhas.length ? (linhas.reduce((s, l) => s + l.margem / l.venda, 0) / linhas.length) * 100 : null;
  const meses = (() => {
    if (!pedidos.length) return 1;
    const primeiro = pedidos.map((p) => p.criado_em.slice(0, 7)).sort()[0];
    let k = 1, m = primeiro;
    while (m < mesAtual && k < 12) { m = addMonths(m, 1); k++; }
    return k;
  })();
  const pedidosPorMes = totalValidos / meses;
  const margemMediaReais = linhas.length ? somaMargem / linhas.length : null;
  const lucroPorPedido = margemMediaReais !== null && pedidosPorMes > 0 ? margemMediaReais - estrutural / pedidosPorMes : null;

  // ── Ponto de equilíbrio ──
  const semCustos = !(contribuicaoPct && contribuicaoPct > 0);
  const pontoEquilibrio = !semCustos ? r2(estrutural / (contribuicaoPct! / 100)) : estrutural > 0 ? estrutural : null;
  // Faturamento = notas fiscais emitidas no Conta Azul (fonte de verdade). Sem a tabela de notas, usa as vendas faturadas.
  const notasOk = e.nfse !== null && e.nfse.length > 0;
  const fonte: "notas" | "vendas" = notasOk ? "notas" : "vendas";
  const lancamentos: { valor: number; data: string }[] = notasOk
    ? e.nfse!.filter((x) => nfseValida(x.situacao) && x.data_emissao).map((x) => ({ valor: n(x.valor_servicos), data: x.data_emissao! }))
    : e.vendas.filter((v) => vendaFaturada(v.status) && v.data_emissao).map((v) => ({ valor: n(v.valor_total), data: v.data_emissao! }));
  const vendidoNoMes = lancamentos.filter((x) => x.data.slice(0, 7) === mesAtual).reduce((s, x) => s + x.valor, 0);
  const faltaParaEquilibrio = pontoEquilibrio === null ? null : Math.max(0, r2(pontoEquilibrio - vendidoNoMes));

  // ── Faturamento do ano ──
  const vendasAno = lancamentos.filter((x) => x.data.startsWith(ano));
  const faturamentoAno = r2(vendasAno.reduce((s, x) => s + x.valor, 0));
  const porMesAno = Array.from({ length: 12 }, (_, i) => {
    const ym = `${ano}-${String(i + 1).padStart(2, "0")}`;
    return { mes: ym, valor: r2(vendasAno.filter((x) => x.data.slice(0, 7) === ym).reduce((s, x) => s + x.valor, 0)) };
  });

  // ── A cobrar (pedidos vendidos e ainda não cobrados) ──
  const aCobrarLista = e.pedidos
    .filter((p) => n(p.valor_venda) > 0 && p.etapa !== "cancelado" && p.tipo_cobranca !== "sem_cobranca" && p.status_cobranca !== "cobrado_total")
    .sort((a, b) => a.criado_em.localeCompare(b.criado_em));
  const aCobrar = r2(aCobrarLista.reduce((s, p) => s + n(p.valor_venda), 0));

  // ── Saúde do caixa: 6 meses fechados ──
  const ultimos = Array.from({ length: 6 }, (_, i) => addMonths(mesAtual, -(6 - i)));
  const fluxo = ultimos.map((ym) => ({
    mes: ym,
    entradas: r2(e.cobrancas.filter((c) => (!c.tipo || ["receita", "income"].includes(c.tipo)) && !CANCELADO.includes(upper(c.status)) && liquidada(c) && dataLiquidacao(c)?.slice(0, 7) === ym).reduce((s, c) => s + (n(c.valor_pago) || n(c.valor)), 0)),
    saidas: r2(e.contasPagar.filter((c) => !CANCELADO.includes(upper(c.status)) && liquidada(c) && dataLiquidacao(c)?.slice(0, 7) === ym).reduce((s, c) => s + (n(c.valor_pago) || n(c.valor)), 0)),
  }));
  const mediaEntradas = r2(fluxo.reduce((s, f) => s + f.entradas, 0) / 6);
  const mediaSaidas = r2(fluxo.reduce((s, f) => s + f.saidas, 0) / 6);
  const temHistorico = fluxo.some((f) => f.entradas > 0 || f.saidas > 0);
  const cobertura = mediaSaidas > 0 ? mediaEntradas / mediaSaidas : null;
  const folego = mediaSaidas > 0 ? e.saldo / mediaSaidas : null;
  const saude: "verde" | "amarelo" | "vermelho" | null = !temHistorico || cobertura === null || folego === null ? null
    : cobertura >= 1.1 && folego >= 2 ? "verde" : cobertura >= 1 || folego >= 1 ? "amarelo" : "vermelho";

  // ── Custo médio de execução por cliente (rateio do dia: combustível, pedágio, alimentação) ──
  const corte = ymd(new Date(hoje.getTime() - 90 * 86400000));
  const dias = e.custosDia.filter((c) => c.dia >= corte);
  const visitas = dias.length;
  const custoPorVisita = visitas ? r2(dias.reduce((s, c) => s + n(c.valor), 0) / visitas) : null;
  const diasDistintos = new Set(dias.map((c) => c.dia)).size;
  const custoMedioDia = diasDistintos ? r2(Array.from(new Map(dias.map((c) => [c.dia, n(c.total_dia)])).values()).reduce((s, v) => s + v, 0) / diasDistintos) : null;
  const porCliente = new Map<string, { nome: string; total: number; visitas: number }>();
  for (const c of dias) {
    const k = (c.cliente_nome ?? "Sem nome").trim() || "Sem nome";
    const cur = porCliente.get(k) ?? { nome: k, total: 0, visitas: 0 };
    cur.total += n(c.valor); cur.visitas += 1; porCliente.set(k, cur);
  }
  const clientesCusto = Array.from(porCliente.values()).map((c) => ({ ...c, media: r2(c.total / c.visitas), total: r2(c.total) }))
    .sort((a, b) => b.media - a.media).slice(0, 6);
  const totalViagem = e.pedidoCustos.filter((c) => c.categoria === "combustivel" || c.categoria === "pedagio").reduce((s, c) => s + n(c.valor) * (n(c.quantidade) || 1), 0);

  // ── Metas por período (dia, semana, mês, trimestre, ano) ──
  const diaSemana = (new Date(`${hojeStr}T12:00:00Z`).getUTCDay() + 6) % 7; // segunda = 0
  const iniSemana = ymd(new Date(new Date(`${hojeStr}T12:00:00Z`).getTime() - diaSemana * 86400000));
  const mesNum = Number(hojeStr.slice(5, 7));
  const iniTri = `${ano}-${String(Math.floor((mesNum - 1) / 3) * 3 + 1).padStart(2, "0")}-01`;
  const diasUteis = (() => {
    const y = Number(ano); let c = 0;
    const total = new Date(Date.UTC(y, mesNum, 0)).getUTCDate();
    for (let d = 1; d <= total; d++) { const w = new Date(Date.UTC(y, mesNum - 1, d)).getUTCDay(); if (w !== 0 && w !== 6) c++; }
    return Math.max(c, 1);
  })();
  const feito = (de: string, ate: string) => r2(lancamentos.filter((x) => x.data >= de && x.data <= ate).reduce((t, x) => t + x.valor, 0));
  const plan = (e.metaPlanejada ?? []).map((v) => Math.max(n(v), 0));
  const usaPlano = plan.length === 12 && plan.some((v) => v > 0);
  const M = usaPlano ? plan[mesNum - 1] : Math.max(n(e.metaMensal), 0);
  const triIni = Math.floor((mesNum - 1) / 3) * 3;
  const metaTri = usaPlano ? plan.slice(triIni, triIni + 3).reduce((a, b) => a + b, 0) : M * 3;
  const metaAno = usaPlano ? plan.reduce((a, b) => a + b, 0) : M * 12;
  const metas = [
    { chave: "dia", rotulo: "Dia", meta: r2(M / diasUteis), feito: feito(hojeStr, hojeStr) },
    { chave: "semana", rotulo: "Semana", meta: r2((M / diasUteis) * 5), feito: feito(iniSemana, hojeStr) },
    { chave: "mes", rotulo: "Mês", meta: r2(M), feito: feito(`${mesAtual}-01`, hojeStr) },
    { chave: "trimestre", rotulo: "Trimestre", meta: r2(metaTri), feito: feito(iniTri, hojeStr) },
    { chave: "ano", rotulo: "Ano", meta: r2(metaAno), feito: feito(`${ano}-01-01`, hojeStr) },
  ].map((m) => ({ ...m, pct: m.meta > 0 ? (m.feito / m.meta) * 100 : null }));

  // ── Saldo dos últimos 90 dias, reconstruído de trás para frente pelo que foi pago e recebido ──
  const mov = new Map<string, number>();
  const somar = (d: string | null, v: number) => { if (d) mov.set(d, (mov.get(d) ?? 0) + v); };
  for (const c of e.cobrancas) if ((!c.tipo || ["receita", "income"].includes(c.tipo)) && !CANCELADO.includes(upper(c.status)) && liquidada(c)) somar(dataLiquidacao(c), n(c.valor_pago) || n(c.valor));
  for (const c of e.contasPagar) if (!CANCELADO.includes(upper(c.status)) && liquidada(c)) somar(dataLiquidacao(c), -(n(c.valor_pago) || n(c.valor)));
  const saldoSerie: { dia: string; saldo: number }[] = [];
  let corrente = e.saldo;
  for (let k = 0; k <= 90; k++) {
    const d = ymd(new Date(new Date(`${hojeStr}T12:00:00Z`).getTime() - k * 86400000));
    saldoSerie.unshift({ dia: d, saldo: r2(corrente) });
    corrente -= mov.get(d) ?? 0; // desfaz os movimentos do dia para chegar ao saldo da véspera
  }

  return {
    metas, saldoSerie, metasOrigem: usaPlano ? ("planejamento" as const) : ("custos" as const),
    saldo: r2(e.saldo),
    custos: { fixos: r2(fixos), parcelas: r2(parcelas), estrutural, saidasMedias: mediaSaidas },
    pedidos: {
      total: totalValidos, comCusto, somaVenda: r2(somaVenda), contribuicaoPct, margemMediaPct, margemMediaReais, pedidosPorMes, lucroPorPedido,
    },
    equilibrio: { valor: pontoEquilibrio, vendidoNoMes: r2(vendidoNoMes), falta: faltaParaEquilibrio, semCustos },
    faturamento: { ano: faturamentoAno, porMes: porMesAno, notas: vendasAno.length, fonte },
    aCobrar: { total: aCobrar, qtd: aCobrarLista.length, lista: aCobrarLista.slice(0, 6) },
    caixa: { fluxo, mediaEntradas, mediaSaidas, liquido: r2(mediaEntradas - mediaSaidas), cobertura, folego, saude, temHistorico },
    execucao: { visitas, custoPorVisita, custoMedioDia, clientes: clientesCusto, viagemEmPedidos: r2(totalViagem) },
  };
}

export type Resultado = ReturnType<typeof calcular>;

/** Orçamento anual: sugestão a partir do que a empresa já faz hoje. Tudo editável depois. */
export function sugerirBudget(r: Resultado, crescimentoPct: number) {
  const fator = 1 + crescimentoPct / 100;
  const base = r.faturamento.ano;
  const meses = r.faturamento.porMes;
  const mesesComVenda = meses.filter((m) => m.valor > 0).length;
  const mediaMensal = mesesComVenda ? base / mesesComVenda : 0;
  const receita = Array(12).fill(r2(mediaMensal * fator));
  const contrib = (r.pedidos.contribuicaoPct ?? 100) / 100;
  const variaveis = receita.map((v) => r2(v * (1 - contrib)));
  return [
    { tipo: "receita", nome: "Faturamento (vendas)", valores: receita },
    { tipo: "custo", nome: "Custos variáveis", valores: variaveis },
    { tipo: "custo", nome: "Custos fixos", valores: Array(12).fill(r2(r.custos.fixos)) },
    { tipo: "custo", nome: "Parcelas de dívidas", valores: Array(12).fill(r2(r.custos.parcelas)) },
  ] as { tipo: "receita" | "custo"; nome: string; valores: number[] }[];
}
