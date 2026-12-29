// Cálculo determinístico do mapa de entrega (dias úteis). A IA só LÊ o PDF; as datas saem daqui.

export type Extracao = {
  cliente?: string | null;
  materiais: { descricao: string; quantidade: number; unidade?: string | null; custo_unitario?: number | null; incluir?: boolean; suprimento_id?: string | null; suprimento_nome?: string | null; suprimento_auto?: boolean }[];
  servicos: { tipo: string; descricao: string; quantidade: number; incluir?: boolean }[];
  pagamento?: { total?: number | null; sinal_valor?: number | null; parcelas?: { valor: number; dias: number }[] } | null;
  observacoes?: string | null;
};
export type TempoServico = { servico: string; palavras: string; minutos_unidade: number };
export type ConfigPlano = { materialDU: number; auditoriaDU: number; janelaDU: number; horasDia: number };
export const CONFIG_PADRAO: ConfigPlano = { materialDU: 15, auditoriaDU: 1, janelaDU: 5, horasDia: 8 };

export type LinhaServico = { descricao: string; quantidade: number; minutosUnidade: number; minutos: number; tipoTempo: string; estimado: boolean };
export type Plano = {
  baseData: string; baseEstimada: boolean;
  materiaisChegamAte: string; conferenciaAte: string;
  janelaInicio: string; janelaFim: string;
  minutosTotal: number; diasServico: number; prazoFinal: string;
  linhas: LinhaServico[]; semTempo: string[];
  soMaterial: boolean; // pedido só de aquisição: a execução é outro pedido
};

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const parseISO = (s: string) => { const [y, m, d] = s.slice(0, 10).split("-").map(Number); return new Date(y, m - 1, d, 12); };
export const fmtBR = (s: string) => s.slice(0, 10).split("-").reverse().join("/");

function pascoa(ano: number): Date {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(ano, mes - 1, dia, 12);
}
const feriadosCache = new Map<number, Set<string>>();
function feriados(ano: number): Set<string> {
  const c = feriadosCache.get(ano); if (c) return c;
  const s = new Set<string>();
  // nacionais + Rio de Janeiro (São Sebastião 20/01, São Jorge 23/04, Consciência Negra 20/11)
  for (const [m, d] of [[1, 1], [1, 20], [4, 21], [4, 23], [5, 1], [9, 7], [10, 12], [11, 2], [11, 15], [11, 20], [12, 25]]) s.add(iso(new Date(ano, m - 1, d, 12)));
  const p = pascoa(ano), mover = (n: number) => iso(new Date(p.getFullYear(), p.getMonth(), p.getDate() + n, 12));
  [-48, -47, -2, 60].forEach((n) => s.add(mover(n))); // carnaval, sexta santa, corpus christi
  feriadosCache.set(ano, s); return s;
}
export const ehDiaUtil = (d: Date) => d.getDay() !== 0 && d.getDay() !== 6 && !feriados(d.getFullYear()).has(iso(d));
export function somarDiasUteis(inicio: string, n: number): string {
  const d = parseISO(inicio); let falta = n;
  while (falta > 0) { d.setDate(d.getDate() + 1); if (ehDiaUtil(d)) falta--; }
  return iso(d);
}
export function proximoDiaUtil(s: string): string { const d = parseISO(s); while (!ehDiaUtil(d)) d.setDate(d.getDate() + 1); return iso(d); }

const sa = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function calcularPlano(ext: Extracao, tempos: TempoServico[], dataSinal: string | null, hoje: string, cfg: ConfigPlano = CONFIG_PADRAO): Plano {
  const baseEstimada = !dataSinal;
  const baseData = proximoDiaUtil(dataSinal || hoje);
  const materiaisChegamAte = somarDiasUteis(baseData, cfg.materialDU);
  const conferenciaAte = somarDiasUteis(materiaisChegamAte, cfg.auditoriaDU);
  const janelaInicio = somarDiasUteis(conferenciaAte, 1);
  const janelaFim = somarDiasUteis(conferenciaAte, cfg.janelaDU);
  const padrao = tempos.find((t) => sa(t.servico).includes("outros")) ?? { servico: "Outros serviços", palavras: "", minutos_unidade: 60 };
  const semTempo: string[] = [];
  const linhas: LinhaServico[] = ext.servicos.filter((s) => s.incluir === true).map((s) => {
    const texto = sa(`${s.tipo} ${s.descricao}`);
    // a regra mais específica (mais palavras casando / palavra mais longa) vence
    let melhor: TempoServico | null = null, forca = 0;
    for (const t of tempos) {
      if (t === padrao) continue;
      for (const w of t.palavras.split(",").map((x) => sa(x.trim())).filter(Boolean)) if (texto.includes(w) && w.length > forca) { melhor = t; forca = w.length; }
    }
    const t = melhor ?? padrao;
    if (!melhor) semTempo.push(s.descricao || s.tipo);
    return { descricao: s.descricao || s.tipo, quantidade: s.quantidade, minutosUnidade: t.minutos_unidade, minutos: Math.round(t.minutos_unidade * s.quantidade), tipoTempo: t.servico, estimado: !melhor };
  });
  const minutosTotal = linhas.reduce((a, l) => a + l.minutos, 0);
  const soMaterial = linhas.length === 0;
  const diasServico = soMaterial ? 0 : Math.max(1, Math.ceil(minutosTotal / 60 / cfg.horasDia));
  const prazoFinal = soMaterial ? conferenciaAte : somarDiasUteis(janelaInicio, diasServico - 1);
  return { baseData, baseEstimada, materiaisChegamAte, conferenciaAte, janelaInicio, janelaFim, minutosTotal, diasServico, prazoFinal, linhas, semTempo, soMaterial };
}

export function textoCliente(p: Plano) {
  return {
    materiais: `Previsão de recebimento e conferência dos materiais: até ${fmtBR(p.conferenciaAte)}.`,
    agendamento: p.soMaterial ? "A execução do serviço será combinada em um pedido separado, depois da conferência dos materiais." : `Previsão de agendamento do serviço: entre ${fmtBR(p.janelaInicio)} e ${fmtBR(p.janelaFim)}.`,
    aviso: p.soMaterial ? "Fique atento: avisaremos quando os materiais chegarem e forem conferidos." : "Fique atento: em breve entraremos em contato para combinar o agendamento definitivo.",
    estimada: p.baseEstimada,
  };
}
export const horasFmt = (min: number) => `${Math.floor(min / 60)}h${String(min % 60).padStart(2, "0")}`;

/** Dias úteis entre duas datas (positivo = no futuro). Não conta o dia de partida; conta o de chegada. */
export function diasUteisEntre(de: string, ate: string): number {
  const a = parseISO(de), b = parseISO(ate);
  if (iso(a) === iso(b)) return 0;
  const passo = a < b ? 1 : -1; let n = 0; const d = new Date(a);
  for (let i = 0; i < 800 && iso(d) !== iso(b); i++) { d.setDate(d.getDate() + passo); if (ehDiaUtil(d)) n++; }
  return passo * n;
}
export const hojeISO = () => iso(new Date());
