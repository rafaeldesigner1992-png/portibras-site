// Viabilidade de roteiro: estima quanto tempo as vistorias do dia tomam, a partir do nº de portas informado ao enviar para vistoria.
// Ajuste aqui se a realidade do campo for diferente.
export const MIN_POR_PORTA = 10;        // minutos de vistoria por porta
export const MIN_FIXO_VISTORIA = 30;    // chegada, comunicação, deslocamento e fechamento de cada vistoria
export const JORNADA_MIN = 8 * 60;      // tempo útil de campo por dia

export const estimarMin = (portas: number | null | undefined) => (portas && portas > 0 ? MIN_FIXO_VISTORIA + portas * MIN_POR_PORTA : 0);
export const fmtMin = (m: number) => { const h = Math.floor(m / 60), r = Math.round(m % 60); return h ? `${h}h${r ? String(r).padStart(2, "0") : ""}` : `${r}min`; };

export type NivelViab = "ok" | "apertado" | "inviavel";
export function resumoDia(portasPorVistoria: (number | null | undefined)[]) {
  const lista = portasPorVistoria.filter((p): p is number => !!p && p > 0);
  const portas = lista.reduce((a, b) => a + b, 0);
  const minutos = lista.reduce((a, p) => a + estimarMin(p), 0);
  const pct = minutos / JORNADA_MIN;
  const nivel: NivelViab = pct > 1 ? "inviavel" : pct > 0.75 ? "apertado" : "ok";
  return { vistorias: lista.length, portas, minutos, pct, nivel };
}
