import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

export type MetaMensal = { meta: number; fixos: number; parcelas: number; materiais: number };

/**
 * Meta mensal de vendas — a MESMA regra da tela Financeiro:
 * custos fixos ativos + parcelas mensais das dívidas ativas + materiais pendentes de compra.
 */
export async function carregarMetaMensal(): Promise<MetaMensal> {
  const [cf, dv, man, aq] = await Promise.all([
    supabase.from("financeiro_custos_fixos").select("valor_mensal, ativo"),
    supabase.from("financeiro_dividas").select("parcela_mensal, valor_total, valor_pago, ativo"),
    supabase.from("logistica_materiais_comprar").select("custo_unitario, quantidade").eq("status", "Pendente"),
    supabase.from("logistica_aquisicoes").select("custo_unitario, quantidade").in("status", ["pendente", "pedido"]),
  ]);
  const fixos = (cf.data ?? []).filter((c: { ativo: boolean }) => c.ativo).reduce((s, c: { valor_mensal: number }) => s + (Number(c.valor_mensal) || 0), 0);
  const parcelas = (dv.data ?? [])
    .filter((d: { ativo: boolean; valor_pago: number; valor_total: number }) => d.ativo && Number(d.valor_pago) < Number(d.valor_total))
    .reduce((s, d: { parcela_mensal: number }) => s + (Number(d.parcela_mensal) || 0), 0);
  const soma = (l: { custo_unitario: number | null; quantidade: number | null }[] | null) =>
    (l ?? []).reduce((s, m) => s + (Number(m.custo_unitario) || 0) * (Number(m.quantidade ?? 1) || 1), 0);
  const materiais = soma(man.data as never) + soma(aq.data as never);
  return { fixos, parcelas, materiais, meta: fixos + parcelas + materiais };
}

export function useMetaMensal(recarregarEm?: unknown) {
  const [meta, setMeta] = useState<MetaMensal | null>(null);
  useEffect(() => { let vivo = true; carregarMetaMensal().then(m => { if (vivo) setMeta(m); }).catch(() => {}); return () => { vivo = false; }; }, [recarregarEm]);
  return meta;
}
