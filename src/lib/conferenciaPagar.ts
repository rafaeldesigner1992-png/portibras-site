// Conferência entre as contas a pagar do sistema (boletos das compras) e as do Conta Azul.
// Casa por valor igual (±1 centavo) e vencimento próximo (±5 dias). Cada conta do Conta Azul casa com no máximo uma do sistema.
export type ContaSis = { id: string; valor: number; vencimento: string | null };
export type ContaCA = { id: string; valor: number; vencimento: string | null };

const dias = (a: string, b: string) => Math.abs((new Date(a + "T12:00:00").getTime() - new Date(b + "T12:00:00").getTime()) / 86400000);

export function casarContas(sis: ContaSis[], ca: ContaCA[], tolDias = 5): Map<string, string> {
  const usadas = new Set<string>();
  const out = new Map<string, string>();
  const ordenadas = [...sis].filter((s) => s.vencimento).sort((a, b) => (a.vencimento! < b.vencimento! ? -1 : 1));
  for (const s of ordenadas) {
    let melhor: ContaCA | null = null; let menor = Infinity;
    for (const c of ca) {
      if (usadas.has(c.id) || !c.vencimento) continue;
      if (Math.abs(c.valor - s.valor) > 0.011) continue;
      const d = dias(c.vencimento, s.vencimento!);
      if (d <= tolDias && d < menor) { melhor = c; menor = d; }
    }
    if (melhor) { usadas.add(melhor.id); out.set(s.id, melhor.id); }
  }
  return out;
}
