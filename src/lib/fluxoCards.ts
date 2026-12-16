// Fluxo único do card: CRM -> Logística/Financeiro -> Renovação. O card (lead) é um só; o "setor" é calculado dos dados.
export type Setor = "crm" | "logistica" | "financeiro" | "renovacao" | "finalizado";

export type LeadF = {
  id: string; nome: string | null; empresa: string | null; cnpj: string | null; etapa: string;
  criado_em: string; data_fechamento?: string | null; ciclo?: number | null; arquivado?: boolean | null; observacoes?: string | null;
};
export type PedidoF = {
  id: string; crm_lead_id: string | null; cliente_nome: string | null; cliente_empresa: string | null; cnpj?: string | null;
  etapa: string; criado_em: string; atualizado_em: string; ciclo?: number | null; arquivado?: boolean | null; is_ticket?: boolean | null;
  cliente_telefone?: string | null; cliente_email?: string | null; cliente_endereco?: string | null; observacoes?: string | null;
};
export type RenovF = { id: string; pedido_id: string | null; status: string; criado_em: string; arquivado?: boolean | null };

export const SETORES: { key: Setor; label: string; cor: string }[] = [
  { key: "crm", label: "CRM", cor: "bg-blue-100 text-blue-700" },
  { key: "logistica", label: "Logística", cor: "bg-violet-100 text-violet-700" },
  { key: "financeiro", label: "Financeiro", cor: "bg-amber-100 text-amber-700" },
  { key: "renovacao", label: "Renovação", cor: "bg-emerald-100 text-emerald-700" },
  { key: "finalizado", label: "Finalizado", cor: "bg-gray-100 text-gray-600" },
];

export const ETAPAS_CRM_ABERTAS = ["prospecto", "contato", "proposta", "negociacao"];
export const ORDEM_ETAPA_CRM = ["prospecto", "contato", "proposta", "negociacao", "fechado", "perdido"];
export const ORDEM_ETAPA_PEDIDO = ["cancelado", "tratamento", "aguard_material", "aguard_cobranca", "em_execucao", "concluido"];
export const ORDEM_STATUS_REN = ["perdido", "pendente", "contatado", "renovado"];

export const soDigitos = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "");
export const semAcento = (v: string | null | undefined) => (v ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
export const fmtCnpj = (c: string) => c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");

// Chave do cliente: CNPJ quando existe, senão o nome normalizado.
export function chaveCliente(l: { cnpj?: string | null; empresa?: string | null; nome?: string | null }) {
  const d = soDigitos(l.cnpj);
  if (d.length === 14) return `c:${d}`;
  const n = semAcento(l.empresa) || semAcento(l.nome);
  return n ? `n:${n}` : "";
}

export function pedidoAtivoDoLead(leadId: string, pedidos: PedidoF[], ciclo = 1): PedidoF | undefined {
  const meus = pedidos.filter((p) => p.crm_lead_id === leadId && !p.arquivado && p.etapa !== "cancelado");
  return meus.find((p) => (p.ciclo ?? 1) === ciclo) ?? meus.sort((a, b) => (b.ciclo ?? 1) - (a.ciclo ?? 1))[0];
}

export function setorDoCard(lead: LeadF, pedidos: PedidoF[], renovs: RenovF[]): Setor {
  if (lead.etapa === "perdido") return "finalizado";
  if (lead.etapa !== "fechado") return "crm";
  const ped = pedidoAtivoDoLead(lead.id, pedidos, lead.ciclo ?? 1);
  if (!ped) return "logistica"; // fechado, aguardando o pedido
  if (ped.etapa === "aguard_cobranca") return "financeiro";
  if (ped.etapa !== "concluido") return "logistica";
  const r = renovs.filter((x) => x.pedido_id === ped.id && !x.arquivado).sort((a, b) => ORDEM_STATUS_REN.indexOf(b.status) - ORDEM_STATUS_REN.indexOf(a.status))[0];
  if (!r) return "renovacao";
  return r.status === "pendente" || r.status === "contatado" ? "renovacao" : "finalizado";
}

export function agrupar<T>(itens: T[], chave: (t: T) => string): T[][] {
  const m = new Map<string, T[]>();
  for (const i of itens) { const k = chave(i); if (!k) continue; (m.get(k) ?? m.set(k, []).get(k)!).push(i); }
  return [...m.values()].filter((g) => g.length > 1);
}
