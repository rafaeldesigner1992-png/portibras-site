import type { Visao } from "@/lib/visoes";

// Menu lateral organizado por setor. Cada cargo só vê os setores (e itens) das áreas liberadas.
export type Setor = "inicio" | "comercial" | "operacoes" | "financeiro" | "marketing" | "gestao";

export const SETORES: { id: Setor; label: string }[] = [
  { id: "inicio", label: "Início" },
  { id: "comercial", label: "Comercial" },
  { id: "operacoes", label: "Operações" },
  { id: "financeiro", label: "Financeiro" },
  { id: "marketing", label: "Marketing" },
  { id: "gestao", label: "Gestão" },
];

const SETOR_DA_ROTA: Record<string, Setor> = {
  "/painel": "inicio", "/painel/meu-dia": "inicio", "/painel/metas": "inicio", "/painel/ranking": "inicio", "/painel/premiacao": "inicio",
  "/painel/crm": "comercial", "/painel/clientes": "comercial", "/painel/fluxo": "comercial", "/painel/hunter": "comercial", "/painel/maquina-clientes": "comercial",
  "/painel/script-vendas": "comercial", "/painel/orcamentos": "comercial", "/painel/contratos": "comercial",
  "/painel/logistica": "operacoes", "/campo": "operacoes",
  "/painel/financeiro": "financeiro",
  "/painel/marketing": "marketing", "/painel/portal": "marketing",
  "/painel/planejamento": "gestao", "/painel/pessoas": "gestao", "/painel/mapa": "gestao", "/painel/versoes": "gestao", "/painel/admin": "gestao", "/painel/estrategia": "gestao", "/painel/organograma": "gestao",
};
export const setorDaRota = (href: string): Setor => SETOR_DA_ROTA[href] ?? "gestao";

const SETOR_DA_VISAO: Partial<Record<Visao, Setor>> = { comercial: "comercial", logistica: "operacoes", financeiro: "financeiro", marketing: "marketing" };

// Agrupa os itens por setor; o setor do cargo da pessoa vem logo depois do Início. Setores vazios somem.
export function agruparPorSetor<T extends { href: string }>(itens: T[], visao?: Visao | null): { id: Setor; label: string; itens: T[] }[] {
  const meu = visao ? SETOR_DA_VISAO[visao] : undefined;
  const ordem = [...SETORES].sort((a, b) => (a.id === "inicio" ? -1 : b.id === "inicio" ? 1 : a.id === meu ? -1 : b.id === meu ? 1 : 0));
  return ordem.map(s => ({ ...s, itens: itens.filter(i => setorDaRota(i.href) === s.id) })).filter(g => g.itens.length > 0);
}
