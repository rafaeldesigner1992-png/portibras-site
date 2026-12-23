// Contas do planejamento estratégico. Funções puras, sem acesso ao banco.
const r2 = (v: number) => Math.round(v * 100) / 100;

export type Funil = { ticket: number; conversao: number; leadParaOrc: number; cpl: number };

/** De trás para frente: quanto faturar → quantas vendas, orçamentos e contatos → quanto investir. */
export function funilReverso(faturamento: number[], f: Funil) {
  const ok = f.ticket > 0 && f.conversao > 0 && f.leadParaOrc > 0;
  return faturamento.map((fat) => {
    if (!ok) return { vendas: 0, orcamentos: 0, leads: 0, investimento: 0 };
    const vendas = fat / f.ticket, orcamentos = vendas / (f.conversao / 100), leads = orcamentos / (f.leadParaOrc / 100);
    return { vendas: Math.ceil(vendas), orcamentos: Math.ceil(orcamentos), leads: Math.ceil(leads), investimento: r2(Math.ceil(leads) * f.cpl) };
  });
}

/** Faturamento mês a mês com crescimento composto sobre a base mensal de hoje. */
export function projecao(base: number, crescimentoPct: number, meses = 12) {
  const g = 1 + crescimentoPct / 100;
  return Array.from({ length: meses }, (_, k) => r2(base * Math.pow(g, k + 1)));
}

/** Crescimento mensal (%) necessário para o total do ano atingir o alvo. Busca binária; null se impossível/sem base. */
export function crescimentoNecessario(base: number, alvoAno: number, meses = 12): number | null {
  if (base <= 0 || alvoAno <= 0) return null;
  const total = (g: number) => projecao(base, g, meses).reduce((a, b) => a + b, 0);
  let lo = -50, hi = 100;
  if (total(hi) < alvoAno) return null;
  for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (total(mid) < alvoAno) lo = mid; else hi = mid; }
  return r2((lo + hi) / 2);
}

export const mediana = (v: number[]) => { if (!v.length) return null; const s = [...v].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/** Dias úteis (seg a sex) entre duas datas: conta os dias depois de `de` até `ate`, inclusive. Sem feriados. */
export function diasUteis(de: Date | string, ate: Date | string): number {
  const a = new Date(de), b = new Date(ate);
  const ini = Date.UTC(a.getUTCFullYear(), a.getUTCMonth(), a.getUTCDate());
  const fim = Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate());
  if (fim <= ini) return 0;
  let n = 0;
  for (let t = ini + 86400000; t <= fim; t += 86400000) { const w = new Date(t).getUTCDay(); if (w !== 0 && w !== 6) n++; }
  return n;
}
