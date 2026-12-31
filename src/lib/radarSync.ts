// Passa o "cliente ideal" (calculado no navegador a partir dos seus clientes) para o banco, para o robô diário
// escolher os melhores prédios da base da Receita com a mesma lógica do painel. Também traduz bairro -> zona.
import { supabase } from "@/lib/supabase";
import { carregarDados, montarIdeal, type Ideal } from "@/lib/inteligencia";
import { localizar, norm } from "@/lib/zonas";

// Só estas dimensões existem na base da Receita (zona/bairro pelo endereço, tipo pelo nome, idade pela abertura do CNPJ).
const DIMS = ["Zona", "Município", "Bairro", "Tipo de prédio", "Idade do prédio"];

type Peso = { modo: string; dim: string; valor_norm: string; rotulo: string; lift: number; ln_l: number; n: number };
export type ResultadoSync = { pesos: number; zonas: number; em: string };

export async function sincronizarIdeal(): Promise<ResultadoSync> {
  const d = await carregarDados();
  const modos: [string, Ideal][] = [["pedido", montarIdeal(d.clientes, "pedido")], ["contrato", montarIdeal(d.clientes, "contrato")]];
  const mapa = new Map<string, Peso>();
  for (const [modo, ideal] of modos) {
    for (const t of ideal.tracos) {
      if (!DIMS.includes(t.dim)) continue;
      const valor_norm = norm(t.rotulo); if (!valor_norm) continue;
      const k = `${modo}|${t.dim}|${valor_norm}`; const ant = mapa.get(k);
      if (!ant || t.n > ant.n) mapa.set(k, { modo, dim: t.dim, valor_norm, rotulo: t.rotulo, lift: t.lift, ln_l: Math.log(Math.max(t.lift, 0.05)), n: t.n });
    }
  }
  const pesos = [...mapa.values()];
  const del = await supabase.from("radar_pesos").delete().neq("modo", "__nenhum__");
  if (del.error) throw new Error(del.error.message);
  for (let i = 0; i < pesos.length; i += 300) {
    const r = await supabase.from("radar_pesos").insert(pesos.slice(i, i + 300));
    if (r.error) throw new Error(r.error.message);
  }

  // zonas dos municípios/bairros que ainda não foram traduzidos (mesma regra do mapa)
  const pares = await supabase.rpc("radar_pares_zona", { p_limite: 3000 });
  if (pares.error) throw new Error(pares.error.message);
  // Grafias diferentes podem virar a mesma chave (sem acento): o banco recusa a mesma chave duas vezes no mesmo lote.
  const porChave = new Map<string, { uf: string; municipio_norm: string; bairro_norm: string; zona: string; zona_norm: string }>();
  for (const p of (pares.data ?? []) as { uf: string; municipio: string; municipio_norm: string; bairro: string; bairro_norm: string }[]) {
    const k = `${p.uf}|${p.municipio_norm}|${p.bairro_norm}`;
    if (porChave.has(k)) continue;
    const z = localizar({ bairro: p.bairro, cidade: p.municipio, uf: p.uf }).zona;
    porChave.set(k, { uf: p.uf, municipio_norm: p.municipio_norm, bairro_norm: p.bairro_norm, zona: z, zona_norm: norm(z) });
  }
  const zonas = [...porChave.values()];
  for (let i = 0; i < zonas.length; i += 500) {
    const r = await supabase.from("radar_zonas").upsert(zonas.slice(i, i + 500), { onConflict: "uf,municipio_norm,bairro_norm" });
    if (r.error) throw new Error(r.error.message);
  }
  const em = new Date().toISOString();
  const cfg = await supabase.from("radar_config").upsert({ chave: "icp_sync", valor: { em, pesos: pesos.length, zonas: zonas.length }, atualizado_em: em }, { onConflict: "chave" });
  if (cfg.error) throw new Error(cfg.error.message);
  return { pesos: pesos.length, zonas: zonas.length, em };
}
