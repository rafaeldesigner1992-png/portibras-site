import { useSyncExternalStore } from "react";
import { supabase } from "@/lib/supabase";

// Catálogo do que o administrador pode ligar/desligar. "padrao" vale enquanto não houver escolha salva.
export type Funcionalidade = { chave: string; tipo: "pagina" | "funcao"; label: string; detalhe: string; padrao: boolean; rotas?: string[] };

export const FUNCIONALIDADES: Funcionalidade[] = [
  { chave: "ranking",       tipo: "pagina", label: "Ranking",                 detalhe: "Ranking dos colaboradores. Só faz sentido quando houver equipe.", padrao: false, rotas: ["/painel/ranking"] },
  { chave: "premiacao",     tipo: "pagina", label: "Premiação trimestral",    detalhe: "Premiação por mérito. Depende do Ranking.", padrao: false, rotas: ["/painel/premiacao"] },
  { chave: "hunter",        tipo: "pagina", label: "Hunter",                  detalhe: "Busca de novos clientes.", padrao: true, rotas: ["/painel/hunter"] },
  { chave: "script_vendas", tipo: "pagina", label: "Script de Vendas",        detalhe: "Roteiro de abordagem comercial.", padrao: true, rotas: ["/painel/script-vendas"] },
  { chave: "fluxo",         tipo: "pagina", label: "Fluxo dos Cards",         detalhe: "Fluxo das etapas do CRM.", padrao: true, rotas: ["/painel/fluxo"] },
  { chave: "mapa",          tipo: "pagina", label: "Mapa da Empresa",         detalhe: "Calendário do ano com dias úteis, roteiros e férias.", padrao: true, rotas: ["/painel/mapa"] },
  { chave: "organograma",   tipo: "pagina", label: "Organograma / RH",        detalhe: "Cargos e organograma da empresa.", padrao: true, rotas: ["/painel/organograma"] },
  { chave: "marketing",     tipo: "pagina", label: "Marketing / Ads",         detalhe: "Campanhas e anúncios.", padrao: true, rotas: ["/painel/marketing"] },
  { chave: "portal",        tipo: "pagina", label: "Portal do Cliente (gestão)", detalhe: "Gestão do portal dos clientes.", padrao: true, rotas: ["/painel/portal"] },
  { chave: "campo",         tipo: "pagina", label: "Serviço de Campo",        detalhe: "App técnico de campo.", padrao: true, rotas: ["/campo"] },
  { chave: "ranking_topo",  tipo: "funcao", label: "Top 3 do ranking no Dashboard", detalhe: "Pódio no topo do Dashboard.", padrao: false },
  { chave: "relatorio_ia",  tipo: "funcao", label: "Relatório semanal com IA", detalhe: "Resumo automático da semana no Dashboard.", padrao: true },
];

const MAPA = new Map(FUNCIONALIDADES.map(f => [f.chave, f]));
let salvas: Record<string, boolean> = {};
let carregado = false;
let carregando = false;
let versao = 0;
const ouvintes = new Set<() => void>();
const avisar = () => { versao++; ouvintes.forEach(f => f()); };

export async function carregarFuncionalidades(forcar = false) {
  if (carregando || (carregado && !forcar)) return;
  carregando = true;
  const { data, error } = await supabase.from("painel_funcionalidades").select("chave, ativo");
  carregando = false;
  if (!error) salvas = Object.fromEntries((data ?? []).map((r: { chave: string; ativo: boolean }) => [r.chave, r.ativo]));
  carregado = true;
  avisar();
}

export const funcionalidadeLigada = (chave: string) => salvas[chave] ?? MAPA.get(chave)?.padrao ?? true;
export const rotaLigada = (path: string) => {
  const f = FUNCIONALIDADES.find(x => x.rotas?.some(r => path === r || path.startsWith(r + "/")));
  return f ? funcionalidadeLigada(f.chave) : true;
};

export async function salvarFuncionalidade(chave: string, ativo: boolean) {
  const { error } = await supabase.from("painel_funcionalidades").upsert({ chave, ativo, atualizado_em: new Date().toISOString() });
  if (!error) { salvas = { ...salvas, [chave]: ativo }; avisar(); }
  return error;
}

/** Re-renderiza quando as funcionalidades mudam. Devolve funções de consulta. */
export function useFuncionalidades() {
  useSyncExternalStore(f => { ouvintes.add(f); if (!carregado) void carregarFuncionalidades(); return () => { ouvintes.delete(f); }; }, () => versao);
  return { ligada: funcionalidadeLigada, rotaLigada, carregado };
}
