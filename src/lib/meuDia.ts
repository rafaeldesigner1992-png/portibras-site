// Regras do "Meu Dia": nota do dia, efeito do que faltou, ocupação da agenda.
export type Pessoa = "rafael" | "marilia";
export type Tarefa = { id: string; modelo_id: string | null; pessoa: Pessoa; data: string; titulo: string; porque: string | null; tipo: string; alvo: number | null; feito: number; peso: number; ignorada: boolean };
export type Modelo = { id: string; pessoa: Pessoa; dias: number[]; titulo: string; porque: string; tipo: string; alvo: number | null; peso: number; de: string | null; ate: string | null; ativo: boolean };
export type Compromisso = { id: string; origem: "atendimento" | "vistoria"; data: string | null; titulo: string; cliente: string | null; endereco: string | null; tipo: string; inicio: string | null; fim: string | null; quem: string[]; status: string };
export type Funil = { contatoVistoria: number; fechamento: number; ticket: number; valorContrato: number };

export const iso = (d: Date) => d.toLocaleDateString("en-CA");
export const somar = (data: string, n: number) => { const d = new Date(`${data}T12:00:00`); d.setDate(d.getDate() + n); return iso(d); };
export const diaSemana = (data: string) => new Date(`${data}T12:00:00`).getDay();
export const curta = (data: string) => `${data.slice(8)}/${data.slice(5, 7)}`;
export const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

export const parte = (t: Tarefa) => Math.min(1, t.alvo ? t.feito / t.alvo : t.feito > 0 ? 1 : 0);
export function nota(lista: Tarefa[]): number | null {
  const total = lista.reduce((s, t) => s + t.peso, 0);
  return total ? lista.reduce((s, t) => s + t.peso * parte(t), 0) / total : null;
}
export const PESO = ["", "Peso baixo", "Peso médio", "Peso alto"];

// Venda esperada que cada unidade representa (estimativa pelo funil); null quando não dá para estimar.
export function valorUnidade(tipo: string, f: Funil | null): number | null {
  if (!f) return null;
  if (tipo === "prospeccao") return f.contatoVistoria * f.fechamento * f.ticket;
  if (tipo === "vistoria") return f.fechamento * f.ticket;
  return null;
}
const SEM_VALOR: Record<string, string> = {
  execucao: "serviço não executado não fatura e empurra a fila da semana",
  proposta: "proposta parada esfria e a venda atrasa",
  cobranca: "o dinheiro já vendido demora mais a entrar no caixa",
  contrato: "a meta de vendas dos próximos meses continua mais alta",
  mudanca: "aperta o prazo da mudança de fevereiro",
  sistema: "o que economizaria seu tempo fica para depois",
  admin: "pendência se acumula para o sábado",
};
export function efeito(t: Tarefa, f: Funil | null, passado: boolean): string {
  if (parte(t) >= 1) return "Cumprido.";
  const falta = t.alvo ? t.alvo - t.feito : 1;
  const inicio = passado ? (t.alvo ? `Faltaram ${falta}` : "Não foi feito") : (t.alvo ? `Faltam ${falta}` : "Se não for feito");
  const v = valorUnidade(t.tipo, f);
  if (v && t.alvo) return `${inicio}: cerca de ${brl(v * falta)} a menos em vendas esperadas daqui a uns 30 dias.`;
  return `${inicio}: ${SEM_VALOR[t.tipo] ?? "fica pendente"}.`;
}

// Horas ocupadas pela agenda. Sem horário informado: serviço conta 6h, o resto 2h (estimativa).
export function horas(lista: Compromisso[]): number {
  return lista.reduce((s, c) => {
    if (c.inicio && c.fim) {
      const m = (x: string) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3, 5));
      if (m(c.fim) > m(c.inicio)) return s + (m(c.fim) - m(c.inicio)) / 60;
    }
    return s + (c.tipo === "Vistoria" || c.tipo === "Operacional" ? 2 : 6);
  }, 0);
}
export const DIA_CHEIO = 5;

// Linhas de rotina de um período (o upsert ignora as que já existem, então não apaga o que foi marcado).
export const CONTATOS = ["prospeccao", "proposta", "contrato"]; // contatos com clientes
export const EVENTO = "meu-dia:mudou"; // avisa a barra do topo e a tela Meu Dia uma da outra
export function linhasRotina(modelos: Modelo[], de: string, ate: string, inicio: string, alvo?: (m: Modelo, data: string) => number | null) {
  const linhas: Record<string, unknown>[] = [];
  for (let d = de < inicio ? inicio : de; d <= ate; d = somar(d, 1)) {
    for (const m of modelos) {
      if (!m.dias.includes(diaSemana(d)) || (m.de && d < m.de) || (m.ate && d > m.ate)) continue;
      linhas.push({ modelo_id: m.id, pessoa: m.pessoa, data: d, titulo: m.titulo, porque: m.porque, tipo: m.tipo, alvo: alvo ? alvo(m, d) : m.alvo, peso: m.peso });
    }
  }
  return linhas;
}
