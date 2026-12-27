// Feriados nacionais (fixos + móveis ligados à Páscoa). Chave: "AAAA-MM-DD".
function pascoa(a: number): Date {
  const f = Math.floor;
  const b = a % 19, c = f(a / 100), d = a % 100, e = f(c / 4), g = c % 4, h = f((c + 8) / 25), i = f((c - h + 1) / 3);
  const j = (19 * b + c - e - i + 15) % 30, k = f(d / 4), l = d % 4, m = (32 + 2 * g + 2 * k - j - l) % 7;
  const n = f((b + 11 * j + 22 * m) / 451);
  const mes = f((j + m - 7 * n + 114) / 31), dia = ((j + m - 7 * n + 114) % 31) + 1;
  return new Date(a, mes - 1, dia);
}
export const isoData = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function feriadosDoAno(ano: number): Map<string, string> {
  const m = new Map<string, string>();
  const fixos: [string, string][] = [
    ["01-01", "Confraternização Universal"], ["04-21", "Tiradentes"], ["05-01", "Dia do Trabalho"], ["09-07", "Independência do Brasil"],
    ["10-12", "Nossa Senhora Aparecida"], ["11-02", "Finados"], ["11-15", "Proclamação da República"], ["11-20", "Consciência Negra"], ["12-25", "Natal"],
  ];
  fixos.forEach(([md, nome]) => m.set(`${ano}-${md}`, nome));
  const p = pascoa(ano);
  const somar = (dias: number) => { const r = new Date(p); r.setDate(r.getDate() + dias); return isoData(r); };
  m.set(somar(-48), "Carnaval"); m.set(somar(-47), "Carnaval"); m.set(somar(-2), "Sexta-feira Santa"); m.set(somar(0), "Páscoa"); m.set(somar(60), "Corpus Christi");
  return m;
}
