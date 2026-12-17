import { useSyncExternalStore } from "react";
import { salvarPreferencias } from "@/lib/preferencias";

// Tema do painel interno: claro/escuro + esquema de cores (acento). Fica salvo neste navegador e no cadastro do usuário.
export type Modo = "escuro" | "claro";
export const ACENTOS = [
  { key: "verde",   nome: "Verde",   cor: "#2fd16a" },
  { key: "azul",    nome: "Azul",    cor: "#3b82f6" },
  { key: "roxo",    nome: "Roxo",    cor: "#8b5cf6" },
  { key: "laranja", nome: "Laranja", cor: "#f97316" },
  { key: "rosa",    nome: "Rosa",    cor: "#ec4899" },
  { key: "ciano",   nome: "Ciano",   cor: "#06b6d4" },
] as const;
export type Acento = typeof ACENTOS[number]["key"];

type Estado = { modo: Modo; acento: Acento };
const KEY = "portibras_tema";
const PADRAO: Estado = { modo: "escuro", acento: "verde" };

function ler(): Estado {
  try {
    const j = JSON.parse(localStorage.getItem(KEY) || "{}");
    return {
      modo: j.modo === "claro" ? "claro" : "escuro",
      acento: ACENTOS.some(a => a.key === j.acento) ? j.acento : "verde",
    };
  } catch { return PADRAO; }
}

let estado: Estado = typeof window === "undefined" ? PADRAO : ler();
const ouvintes = new Set<() => void>();
function mudar(parcial: Partial<Estado>) {
  estado = { ...estado, ...parcial };
  try { localStorage.setItem(KEY, JSON.stringify(estado)); } catch { /* sem armazenamento */ }
  ouvintes.forEach(f => f());
  salvarPreferencias({ tema_modo: estado.modo, tema_acento: estado.acento });
}

/** Aplica o tema guardado no cadastro do usuário (vale em todos os aparelhos) */
export function aplicarTemaRemoto(modo: unknown, acento: unknown) {
  const p: Partial<Estado> = {};
  if (modo === "claro" || modo === "escuro") p.modo = modo;
  if (ACENTOS.some(a => a.key === acento)) p.acento = acento as Acento;
  if (Object.keys(p).length) mudar(p);
  else salvarPreferencias({ tema_modo: estado.modo, tema_acento: estado.acento }); // primeira vez: leva a escolha deste aparelho para o cadastro
}

export function useTema() {
  const e = useSyncExternalStore(
    f => { ouvintes.add(f); return () => { ouvintes.delete(f); }; },
    () => estado,
    () => PADRAO,
  );
  return {
    ...e,
    escuro: e.modo === "escuro",
    setModo: (modo: Modo) => mudar({ modo }),
    alternarModo: () => mudar({ modo: estado.modo === "escuro" ? "claro" : "escuro" }),
    setAcento: (acento: Acento) => mudar({ acento }),
  };
}
