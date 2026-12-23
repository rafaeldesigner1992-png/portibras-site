// Estratégia de caixa da empresa: piso ("novo zero"), plano de pagamentos e pró-labore seguro.
// Funções puras. Só usa o que já está lançado: contas a pagar/receber em aberto, custos fixos e dívidas.

export type Item = { valor: number; vencimento: string; nome?: string };
export type Config = { piso: number; passo: number; fixosNasContas: boolean; dividasNasContas: boolean; historico: { data: string; de: number; para: number }[] };
export type EntradaCaixa = {
  hoje: string; saldo: number;
  aReceber: Item[]; aPagar: Item[];
  fixosMensal: number; parcelasMensal: number; distribuicaoMensal: number;
  config: Config;
};
export const configPadrao: Config = { piso: 0, passo: 1000, fixosNasContas: false, dividasNasContas: false, historico: [] };

const r2 = (v: number) => Math.round(v * 100) / 100;
export const somaDias = (d: string, k: number) => new Date(Date.parse(`${d}T12:00:00Z`) + k * 86400000).toISOString().slice(0, 10);

export function planoCaixa(e: EntradaCaixa, horizonte = 60) {
  const { hoje, config: c } = e;
  const piso = Math.max(c.piso || 0, 0), passo = Math.max(c.passo || 1000, 1);
  const datas = Array.from({ length: horizonte + 1 }, (_, i) => somaDias(hoje, i));
  const idx = (d: string) => Math.max(0, datas.indexOf(d));
  const fluxo = new Array(datas.length).fill(0);
  const dist = new Array(datas.length).fill(0);
  const noPrazo = e.aReceber.filter((i) => i.vencimento >= hoje && i.vencimento <= datas[horizonte]);
  const atrasadas = e.aReceber.filter((i) => i.vencimento < hoje);
  for (const i of noPrazo) fluxo[idx(i.vencimento)] += i.valor;
  const mensal = (dd: number, v: number) => { for (let k = 0; k < datas.length; k++) if (datas[k].slice(8) === String(dd).padStart(2, "0")) fluxo[k] -= v; };
  if (!c.fixosNasContas) mensal(10, e.fixosMensal);
  if (!c.dividasNasContas) mensal(10, e.parcelasMensal);
  for (let k = 0; k < datas.length; k++) if (datas[k].slice(8) === "05") { fluxo[k] -= e.distribuicaoMensal; dist[k] = e.distribuicaoMensal; }
  const serie = (extra?: number[]) => { let b = e.saldo; return datas.map((_, k) => (b += fluxo[k] + (extra ? extra[k] : 0))); };

  const paga = new Array(datas.length).fill(0);
  const contas = [...e.aPagar].sort((a, b) => a.vencimento.localeCompare(b.vencimento) || a.valor - b.valor);
  const plano = contas.map((i) => {
    const atrasada = i.vencimento < hoje;
    const de = idx(atrasada ? hoje : i.vencimento);
    const base = serie(paga);
    let em = -1;
    for (let k = de; k < datas.length && em < 0; k++) {
      let ok = true;
      for (let t = k; t < datas.length && ok; t++) if (base[t] - i.valor < piso) ok = false;
      if (ok) em = k;
    }
    paga[em >= 0 ? em : de] -= i.valor; // o que não cabe entra no vencimento, para o cenário mostrar o buraco
    return { ...i, atrasada, pagarEm: em >= 0 ? datas[em] : null, cabe: em >= 0, adiada: em > de };
  });
  const comprometido = new Array(datas.length).fill(0);
  for (const i of contas) comprometido[idx(i.vencimento < hoje ? hoje : i.vencimento)] -= i.valor;
  const tudoNoVenc = serie(comprometido);
  const comPlano = serie(paga);
  const menor = (a: number[]) => a.reduce((m, v, k) => (v < m.v ? { v, k } : m), { v: Infinity, k: 0 });
  const mTudo = menor(tudoNoVenc), mPlano = menor(comPlano);
  const semDist = serie(paga.map((v, k) => v + dist[k]));
  const folga = Math.min(...semDist.map((v) => v - piso));
  const meses = Math.max(1, Math.round(horizonte / 30));
  const livre = r2(e.saldo - piso);
  const subir = Math.max(0, Math.floor(Math.min(livre, mPlano.v - piso) / passo)) * passo;
  const naoCabem = plano.filter((x) => !x.cabe);
  const primeiroAbaixo = tudoNoVenc.findIndex((v) => v < piso);
  return {
    piso, passo, saldo: e.saldo, livre,
    menorSePagarTudo: { valor: r2(mTudo.v), data: datas[mTudo.k] },
    menorComPlano: { valor: r2(mPlano.v), data: datas[mPlano.k] },
    primeiroAbaixoDoPiso: primeiroAbaixo >= 0 ? datas[primeiroAbaixo] : null,
    plano, naoCabem, totalNaoCabe: r2(naoCabem.reduce((t, x) => t + x.valor, 0)),
    pagarHoje: plano.filter((x) => x.cabe && x.pagarEm === hoje),
    aguardar: plano.filter((x) => x.cabe && x.pagarEm !== hoje),
    recebiveisAtrasados: { total: r2(atrasadas.reduce((t, i) => t + i.valor, 0)), itens: atrasadas },
    distribuicaoSegura: { porMes: r2(Math.max(folga, 0) / meses), planejada: e.distribuicaoMensal },
    subirPisoPara: subir > 0 ? piso + subir : null,
    serie: datas.map((d, k) => ({ data: d, tudo: r2(tudoNoVenc[k]), plano: r2(comPlano[k]) })),
    horizonte,
  };
}
export type PlanoCaixa = ReturnType<typeof planoCaixa>;
