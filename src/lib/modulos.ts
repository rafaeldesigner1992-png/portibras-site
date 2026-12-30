// Módulos do sistema que um cargo pode liberar. O id é o mesmo usado no menu e nas rotas.
export const MODULOS: { id: string; label: string; detalhe: string }[] = [
  { id: "dashboard",   label: "Dashboard e Metas",   detalhe: "Painel do usuário e Metas & KPIs" },
  { id: "crm",         label: "CRM e Clientes",      detalhe: "CRM, Clientes, Fluxo dos Cards, Script de Vendas" },
  { id: "hunter",      label: "Hunter",              detalhe: "Busca de novos clientes" },
  { id: "contratos",   label: "Contratos",           detalhe: "Contratos e OS" },
  { id: "orcamentos",  label: "Orçamentos",          detalhe: "Orçamentos e propostas" },
  { id: "logistica",   label: "Logística e Campo",   detalhe: "Agenda, pedidos, materiais e app de campo" },
  { id: "financeiro",  label: "Financeiro",          detalhe: "Faturamento, recebimentos, custos" },
  { id: "marketing",   label: "Marketing / Ads",     detalhe: "Campanhas e anúncios" },
  { id: "portal",      label: "Portal do Cliente",   detalhe: "Gestão do portal" },
  { id: "organograma", label: "Gestão e Planejamento", detalhe: "Planejamento 2027, Gestão de Equipe, Organograma (algumas telas seguem exclusivas da administração)" },
  { id: "meritos",     label: "Ranking e Premiação", detalhe: "Ranking, premiação trimestral" },
];

// Página -> módulo exigido. Páginas fora da lista (ex.: /painel) são livres; Cargos e Configurações são só do admin.
export const ROTA_MODULO: [string, string][] = [
  ["/painel/metas", "dashboard"], ["/painel/crm", "crm"], ["/painel/clientes", "crm"], ["/painel/fluxo", "crm"], ["/painel/script-vendas", "crm"],
  ["/painel/hunter", "hunter"], ["/painel/maquina-clientes", "crm"], ["/painel/contratos", "contratos"], ["/painel/orcamentos", "orcamentos"], ["/painel/logistica", "logistica"],
  ["/painel/financeiro", "financeiro"], ["/painel/marketing", "marketing"], ["/painel/portal", "portal"],
  ["/painel/planejamento", "organograma"], ["/painel/pessoas", "organograma"], ["/painel/mapa", "organograma"], ["/painel/organograma", "organograma"],
  ["/painel/ranking", "meritos"], ["/painel/premiacao", "meritos"], ["/painel/versoes", "versoes"],
];
export const moduloDaRota = (path: string) => ROTA_MODULO.find(([p]) => path === p || path.startsWith(p + "/"))?.[1] ?? null;
