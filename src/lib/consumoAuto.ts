import { supabase } from "@/lib/supabase";
import type { Extracao } from "@/lib/planoEntrega";

export type Consumivel = { id: string; nome: string; unidade_compra: string; custo_unidade: number };
export type Regra = { id: string; nome: string; palavras: string; aplica_em: "servico" | "material" | "ambos"; itens: { consumivel_id: string; quantidade: number }[] };
export type LinhaConsumo = { consumivel: string; unidade: string; quantidade: number; custo: number; origem: string };

const norm = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export const batePalavras = (texto: string, palavras: string) => {
  const t = norm(texto);
  return palavras.split(",").map((p) => norm(p).trim()).filter(Boolean).some((p) => t.includes(p));
};

export async function carregarRegras(): Promise<{ regras: Regra[]; consumiveis: Consumivel[] } | null> {
  const [r, i, c] = await Promise.all([
    supabase.from("logistica_consumo_regras").select("id,nome,palavras,aplica_em").eq("ativo", true),
    supabase.from("logistica_consumo_regra_itens").select("regra_id,consumivel_id,quantidade"),
    supabase.from("logistica_consumiveis").select("id,nome,unidade_compra,custo_unidade"),
  ]);
  if (r.error || i.error || c.error) return null;
  const itens = (i.data ?? []) as { regra_id: string; consumivel_id: string; quantidade: number }[];
  return {
    regras: ((r.data ?? []) as Omit<Regra, "itens">[]).map((x) => ({ ...x, itens: itens.filter((y) => y.regra_id === x.id).map((y) => ({ consumivel_id: y.consumivel_id, quantidade: Number(y.quantidade) })) })),
    consumiveis: ((c.data ?? []) as Consumivel[]).map((x) => ({ ...x, custo_unidade: Number(x.custo_unidade) })),
  };
}

// Soma o consumo de materiais de uso comum de um pedido, a partir do que está no plano (serviços e materiais incluídos).
export function calcularConsumo(ext: Extracao | null | undefined, regras: Regra[], consumiveis: Consumivel[]): { total: number; linhas: LinhaConsumo[] } {
  if (!ext) return { total: 0, linhas: [] };
  const acum = new Map<string, LinhaConsumo>();
  const aplicar = (texto: string, qtd: number, tipo: "servico" | "material", rotulo: string) => {
    for (const rg of regras) {
      if (rg.aplica_em !== "ambos" && rg.aplica_em !== tipo) continue;
      if (!batePalavras(texto, rg.palavras)) continue;
      for (const it of rg.itens) {
        const c = consumiveis.find((x) => x.id === it.consumivel_id); if (!c) continue;
        const q = qtd * it.quantidade; const k = `${c.id}|${rg.id}|${rotulo}`;
        const ant = acum.get(k);
        acum.set(k, { consumivel: c.nome, unidade: c.unidade_compra, quantidade: (ant?.quantidade ?? 0) + q, custo: (ant?.custo ?? 0) + q * c.custo_unidade, origem: `${rg.nome} · ${qtd}× ${rotulo}` });
      }
    }
  };
  for (const s of ext.servicos ?? []) if (s.incluir !== false) aplicar(`${s.tipo} ${s.descricao}`, Number(s.quantidade) || 0, "servico", s.descricao || s.tipo);
  for (const m of ext.materiais ?? []) if (m.incluir !== false) aplicar(`${m.descricao} ${m.suprimento_nome ?? ""}`, Number(m.quantidade) || 0, "material", m.descricao);
  const linhas = [...acum.values()];
  return { total: linhas.reduce((t, l) => t + l.custo, 0), linhas };
}
