import type { Perfil } from "@/lib/supabase";

export type Visao = "direcao" | "gerencia" | "comercial" | "logistica" | "financeiro" | "marketing";
export type Secao = "clientes" | "crm" | "operacional" | "financeiro" | "compras" | "geral";

export const VISOES: Record<Visao, { label: string; descricao: string; secoes: Secao[] }> = {
  direcao:   { label: "Direção",   descricao: "Visão completa da empresa", secoes: ["geral", "financeiro", "operacional", "crm", "clientes", "compras"] },
  gerencia:  { label: "Gerência",  descricao: "Todos os setores e o que move cada indicador", secoes: ["geral", "operacional", "crm", "financeiro", "clientes", "compras"] },
  comercial: { label: "Comercial", descricao: "Funil, clientes e fechamentos", secoes: ["crm", "clientes", "geral"] },
  logistica: { label: "Logística", descricao: "Atendimentos, execução e materiais", secoes: ["operacional", "compras", "clientes"] },
  financeiro:{ label: "Financeiro",descricao: "Faturamento, recebimentos e custos", secoes: ["financeiro", "compras"] },
  marketing: { label: "Marketing", descricao: "Geração de leads e clientes", secoes: ["crm", "clientes"] },
};

// Visão padrão de cada perfil. Só o administrador pode alternar entre todas.
export const VISAO_DO_PERFIL: Record<Perfil, Visao> = {
  admin: "direcao", vendedor: "comercial", financeiro: "financeiro", logistica: "logistica", tecnico: "logistica",
};
