// Faixas de medida da porta (em metros) que o técnico escolhe no app de campo. Editáveis em Configurações > App de campo.
export type FaixaMedida = { min: number; max: number; passo: number };
export type ConfigMedidas = { largura: FaixaMedida; altura: FaixaMedida; espessura: FaixaMedida };
export const MEDIDAS_PADRAO: ConfigMedidas = {
  largura: { min: 0.4, max: 3, passo: 0.01 },
  altura: { min: 0.3, max: 3.3, passo: 0.01 },
  espessura: { min: 0.04, max: 0.052, passo: 0.001 },
};
const valida = (f: unknown): f is FaixaMedida => {
  const x = f as FaixaMedida;
  return !!x && [x.min, x.max, x.passo].every(n => typeof n === "number" && isFinite(n)) && x.passo > 0 && x.min > 0 && x.max >= x.min && (x.max - x.min) / x.passo <= 5000;
};
export function normalizarMedidas(c: unknown): ConfigMedidas {
  const o = (c ?? {}) as Partial<ConfigMedidas>;
  return { largura: valida(o.largura) ? o.largura : MEDIDAS_PADRAO.largura, altura: valida(o.altura) ? o.altura : MEDIDAS_PADRAO.altura, espessura: valida(o.espessura) ? o.espessura : MEDIDAS_PADRAO.espessura };
}
export function lerMedidas(): ConfigMedidas {
  try { return normalizarMedidas(JSON.parse(localStorage.getItem("campo_medidas") ?? "null")); } catch { return MEDIDAS_PADRAO; }
}
// Todos os valores da faixa, em aritmética inteira (evita 0.30000000000000004)
export function valoresFaixa(f: FaixaMedida): number[] {
  const casas = Math.max(0, ...[f.min, f.passo].map(n => (String(n).split(".")[1] ?? "").length));
  const e = 10 ** casas, a = Math.round(f.min * e), b = Math.round(f.max * e), p = Math.max(1, Math.round(f.passo * e));
  const r: number[] = [];
  for (let v = a; v <= b; v += p) r.push(v / e);
  return r;
}
export const fmtMedida = (n: number, passo: number) => `${n.toFixed(passo < 0.01 ? 3 : 2).replace(".", ",")} m`;
