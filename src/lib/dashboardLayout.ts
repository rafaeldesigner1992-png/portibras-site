import { useCallback, useEffect, useMemo, useState } from "react";
import { salvarPreferencias } from "@/lib/preferencias";

// Layout do dashboard por pessoa: ordem dos módulos ("widgets"), quais estão ocultos e a largura de cada um.
// Salvo neste aparelho na hora e, se a migração 20270107 já rodou, também no cadastro (vale em qualquer aparelho).
export type LayoutDash = { ordem: string[]; ocultos: string[]; meia: string[] };
const VAZIO: LayoutDash = { ordem: [], ocultos: [], meia: [] };
const chave = (uid: string) => `portibras_dash_layout_${uid}`;

function ler(uid: string, remoto: unknown): LayoutDash {
  const tenta = (v: unknown): LayoutDash | null => {
    if (!v || typeof v !== "object") return null;
    const o = v as Partial<LayoutDash>;
    const arr = (x: unknown) => (Array.isArray(x) ? x.filter((s): s is string => typeof s === "string") : []);
    return { ordem: arr(o.ordem), ocultos: arr(o.ocultos), meia: arr(o.meia) };
  };
  try { const l = localStorage.getItem(chave(uid)); if (l) { const r = tenta(JSON.parse(l)); if (r) return r; } } catch { /* ignora */ }
  return tenta(remoto) ?? VAZIO;
}

export function useDashboardLayout(uid: string | undefined, remoto: unknown, padrao: string[]) {
  const [lay, setLay] = useState<LayoutDash>(VAZIO);
  useEffect(() => { if (uid) setLay(ler(uid, remoto)); }, [uid]); // eslint-disable-line react-hooks/exhaustive-deps

  const gravar = useCallback((n: LayoutDash) => {
    setLay(n);
    if (!uid) return;
    try { localStorage.setItem(chave(uid), JSON.stringify(n)); } catch { /* ignora */ }
    salvarPreferencias({ dashboard_layout: n });
  }, [uid]);

  // ordem final: a salva (só o que ainda existe) + o que for novo no padrão
  const ordem = useMemo(() => [...lay.ordem.filter(i => padrao.includes(i)), ...padrao.filter(i => !lay.ordem.includes(i))], [lay.ordem, padrao]);

  const mover = (id: string, d: -1 | 1) => {
    const i = ordem.indexOf(id); const j = i + d;
    if (i < 0 || j < 0 || j >= ordem.length) return;
    const n = [...ordem]; [n[i], n[j]] = [n[j], n[i]];
    gravar({ ...lay, ordem: n });
  };
  const alternarOculto = (id: string) => gravar({ ...lay, ordem, ocultos: lay.ocultos.includes(id) ? lay.ocultos.filter(x => x !== id) : [...lay.ocultos, id] });
  const alternarLargura = (id: string) => gravar({ ...lay, ordem, meia: lay.meia.includes(id) ? lay.meia.filter(x => x !== id) : [...lay.meia, id] });
  const restaurar = () => gravar(VAZIO);

  return { ordem, ocultos: lay.ocultos, meia: lay.meia, mover, alternarOculto, alternarLargura, restaurar };
}
