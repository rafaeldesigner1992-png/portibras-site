// Lógica de entrega do pedido: cobrança + nota → compra → separação → agendamento → entrega.
// Cada etapa só "libera" quando as anteriores estão feitas. O sistema apenas AVISA (não trava).
import { diasUteisEntre, hojeISO, somarDiasUteis } from "@/lib/planoEntrega";

export interface PedidoEntrega {
  etapa: string; tipo_cobranca?: string | null; is_ticket?: boolean | null; atendimento_id?: string | null;
  prazo_entrega?: string | null; prazo_comercial?: string | null; data_entrega?: string | null;
  prazo_cobranca?: string | null; cobranca_feita_em?: string | null; nf_emitida_em?: string | null;
  prazo_compra?: string | null; compra_feita_em?: string | null; material_separado_em?: string | null;
  agendado_em?: string | null; entregue_em?: string | null;
  etapas_dispensadas?: string[] | null;   // etapas marcadas como "não há necessidade"
}
export type Fase = "cobranca" | "compra" | "separar" | "agendar" | "entregar";
export interface Passo {
  fase: Fase; titulo: string; legenda: string;
  prazo: string | null; feitoEm: string | null; feito: boolean; dispensado: boolean; parcial: string | null;
  faltaAntes: string[];       // etapas anteriores ainda não feitas
}
// Tempo médio (dias úteis) de cada etapa, usado só para sugerir a Previsão de entrega. Ajuste aqui se a realidade for outra.
export const LEAD_DU: Record<Fase, number> = { cobranca: 2, compra: 5, separar: 1, agendar: 2, entregar: 1 };
export const ROTULO_FASE: Record<Fase, string> = { cobranca: "Cobrar e emitir nota", compra: "Comprar material", separar: "Separar material", agendar: "Agendar", entregar: "Entregar" };

export function passosLogistica(p: PedidoEntrega, agendadoAuto?: string | null): Passo[] {
  const semCob = p.tipo_cobranca === "sem_cobranca";
  const cobOk = semCob || (!!p.cobranca_feita_em && !!p.nf_emitida_em);
  const agend = p.agendado_em || agendadoAuto || null;
  const disp = (f: Fase) => f !== "entregar" && !!p.etapas_dispensadas?.includes(f);
  const base0: Omit<Passo, "faltaAntes" | "dispensado">[] = [
    { fase: "cobranca", titulo: "Cobrança e nota fiscal", legenda: semCob ? "Pedido sem cobrança: etapa dispensada" : "Cobrar o cliente e emitir a nota antes de comprar o material",
      prazo: p.prazo_cobranca ?? null, feitoEm: semCob ? null : p.nf_emitida_em ?? p.cobranca_feita_em ?? null, feito: cobOk,
      parcial: semCob ? null : p.cobranca_feita_em && !p.nf_emitida_em ? "Cobrado; falta emitir a nota" : !p.cobranca_feita_em && p.nf_emitida_em ? "Nota emitida; falta cobrar" : null },
    { fase: "compra", titulo: "Compra do material", legenda: "Comprar tudo o que o serviço precisa (só depois da cobrança e da nota)", prazo: p.prazo_compra ?? null, feitoEm: p.compra_feita_em ?? null, feito: !!p.compra_feita_em, parcial: null },
    { fase: "separar", titulo: "Material separado", legenda: "Conferir e separar o material recebido para o serviço", prazo: null, feitoEm: p.material_separado_em ?? null, feito: !!p.material_separado_em, parcial: null },
    { fase: "agendar", titulo: "Agendamento", legenda: "Marcar a data com o cliente (só com material comprado e separado)", prazo: null, feitoEm: agend, feito: !!agend, parcial: null },
    { fase: "entregar", titulo: "Serviço entregue", legenda: "Executar e entregar (todas as etapas anteriores cumpridas)", prazo: p.data_entrega ?? null, feitoEm: p.entregue_em ?? null, feito: p.etapa === "concluido" || !!p.entregue_em, parcial: null },
  ];
  const base: Omit<Passo, "faltaAntes">[] = base0.map(b => { const d = disp(b.fase) || (b.fase === "cobranca" && semCob); return { ...b, dispensado: d, feito: b.feito || d, feitoEm: d ? null : b.feitoEm, parcial: d ? null : b.parcial, legenda: disp(b.fase) ? "Marcada como não há necessidade neste pedido" : b.legenda }; });
  return base.map((b, i) => ({ ...b, faltaAntes: base.slice(0, i).filter(x => !x.feito).map(x => ROTULO_FASE[x.fase]) }));
}

/** Próxima etapa que ainda não foi feita (a "vez" do pedido) */
export const proximoPasso = (ps: Passo[]): Passo | null => ps.find(x => !x.feito) ?? null;
export const etapasFeitas = (ps: Passo[]) => ps.filter(x => x.feito).length;

/** Previsão automática: hoje + tempo médio das etapas que ainda faltam (dias úteis) */
export function previsaoEntrega(ps: Passo[], hoje = hojeISO()): string {
  const du = ps.filter(x => !x.feito).reduce((a, x) => a + LEAD_DU[x.fase], 0);
  return du > 0 ? somarDiasUteis(hoje, du) : hoje;
}
/** Data-limite que vale para o pedido: a data de entrega estipulada; senão o prazo do comercial; senão o prazo operacional */
export const limiteDoPedido = (p: PedidoEntrega) => p.data_entrega || p.prazo_comercial || p.prazo_entrega || null;
export const atrasoDU = (limite: string | null, hoje = hojeISO()) => (limite ? diasUteisEntre(hoje, limite) : null);
export const br = (iso?: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");

/** Avisos ao mover o card: o que ainda não foi cumprido para a nova etapa */
export function avisoAoMover(p: PedidoEntrega, novaEtapa: string, agendadoAuto?: string | null): string[] {
  const ps = passosLogistica(p, agendadoAuto);
  const nome = (f: Fase) => ROTULO_FASE[f];
  const pend = (fases: Fase[]) => ps.filter(x => fases.includes(x.fase) && !x.feito).map(x => nome(x.fase));
  if (novaEtapa === "concluido") return pend(["cobranca", "compra", "separar", "agendar"]);
  if (novaEtapa === "em_execucao") return pend(["cobranca", "compra", "separar"]);
  return [];
}
