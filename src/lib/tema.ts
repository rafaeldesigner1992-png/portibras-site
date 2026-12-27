import { useSyncExternalStore } from "react";
import { salvarPreferencias } from "@/lib/preferencias";

// Tema do painel interno: claro/escuro + esquema de cores (acento). Fica salvo neste navegador e no cadastro do usuário.
export type Modo = "escuro" | "claro";
// ── Catálogo de esquemas de cor ─────────────────────────────────────────────
// Cada esquema define: ac/ac2 (cor forte, usada no tema claro), soft/soft2 (cor clara, usada no tema escuro),
// bg (o preto "tingido" do fundo escuro), lt (fundo do tema claro) e glow (brilho secundário, "r,g,b").
// O resto (hover, painéis de vidro, janelas) é derivado destas cores.
export interface Esquema {
  key: string; nome: string; grupo: string;
  ac: string; ac2: string; soft: string; soft2: string; bg: string; lt: string; glow: string;
  /** cores mostradas na amostra do seletor */
  amostra: [string, string, string];
}
const G = { H: "Paletas escolhidas", C: "Clássicos", P: "Portibras", N: "Outras" } as const;
export const ESQUEMAS: Esquema[] = [
  // ── Paletas de referência (Holst e outras) ──
  { key: "bordo",     nome: "Bordô",      grupo: G.H, ac: "#921733", ac2: "#C82A4C", soft: "#F2A9B7", soft2: "#E4677F", bg: "#14040a", lt: "#f6ecee", glow: "228,103,127", amostra: ["#5C0F21", "#C82A4C", "#F2A9B7"] },
  { key: "ametista",  nome: "Ametista",   grupo: G.H, ac: "#6C2296", ac2: "#9838CE", soft: "#D9AEF1", soft2: "#BB74E2", bg: "#0f0516", lt: "#f1eaf6", glow: "187,116,226", amostra: ["#451460", "#9838CE", "#D9AEF1"] },
  { key: "terracota", nome: "Terracota",  grupo: G.H, ac: "#A2533D", ac2: "#C46F52", soft: "#E7B79B", soft2: "#D98D6F", bg: "#140b08", lt: "#f7efe8", glow: "217,141,111", amostra: ["#A2533D", "#D98D6F", "#FAE8D6"] },
  { key: "ameixa",    nome: "Ameixa",     grupo: G.H, ac: "#522B5B", ac2: "#854F6C", soft: "#DFB6B2", soft2: "#C48C9B", bg: "#0d0212", lt: "#f3ecf1", glow: "133,79,108",  amostra: ["#2B124C", "#854F6C", "#FBE4D8"] },
  { key: "cereja",    nome: "Cereja",     grupo: G.H, ac: "#A33757", ac2: "#DC586D", soft: "#FB9690", soft2: "#F0707F", bg: "#170711", lt: "#f8eceb", glow: "255,187,148", amostra: ["#4C1D3D", "#DC586D", "#FFBB94"] },
  { key: "poente",    nome: "Pôr do sol", grupo: G.N, ac: "#C2510F", ac2: "#DC6E0E", soft: "#FBB931", soft2: "#F88F22", bg: "#120b05", lt: "#f8f0e4", glow: "251,185,49",  amostra: ["#EA6113", "#FBB931", "#FFE3B3"] },
  { key: "sicilia",   nome: "Sicília",    grupo: G.N, ac: "#1D59BB", ac2: "#4A8FF0", soft: "#76B9FF", soft2: "#4A8FF0", bg: "#0a121c", lt: "#e9eff7", glow: "254,189,25",  amostra: ["#1D59BB", "#76B9FF", "#FEBD19"] },
  { key: "oasis",     nome: "Oásis",      grupo: G.N, ac: "#3D8068", ac2: "#4a8a70", soft: "#EBAE29", soft2: "#7AB89C", bg: "#08141a", lt: "#eef0e6", glow: "235,174,41",  amostra: ["#EBAE29", "#589C80", "#132228"] },
  // ── Clássicos do painel ──
  { key: "verde",   nome: "Verde",   grupo: G.C, ac: "#1a6b2f", ac2: "#2d8f47", soft: "#5eea8a", soft2: "#2fd16a", bg: "#050806", lt: "#edf1ef", glow: "56,160,255",  amostra: ["#1a6b2f", "#2fd16a", "#5eea8a"] },
  { key: "azul",    nome: "Azul",    grupo: G.C, ac: "#1d4ed8", ac2: "#3b82f6", soft: "#8dbbff", soft2: "#4f93ff", bg: "#060a12", lt: "#ebf0f7", glow: "56,160,255",  amostra: ["#1d4ed8", "#4f93ff", "#8dbbff"] },
  { key: "roxo",    nome: "Roxo",    grupo: G.C, ac: "#6d28d9", ac2: "#8b5cf6", soft: "#c2a8ff", soft2: "#9b72ff", bg: "#09060f", lt: "#f0ecf7", glow: "139,92,246",  amostra: ["#6d28d9", "#9b72ff", "#c2a8ff"] },
  { key: "laranja", nome: "Laranja", grupo: G.C, ac: "#c2410c", ac2: "#f97316", soft: "#ffb27a", soft2: "#ff8a3d", bg: "#0e0804", lt: "#f8eee6", glow: "255,138,61",  amostra: ["#c2410c", "#ff8a3d", "#ffb27a"] },
  { key: "rosa",    nome: "Rosa",    grupo: G.C, ac: "#be185d", ac2: "#ec4899", soft: "#ff9bc9", soft2: "#ff5fa8", bg: "#0f0509", lt: "#f8ebf0", glow: "255,95,168",  amostra: ["#be185d", "#ff5fa8", "#ff9bc9"] },
  { key: "ciano",   nome: "Ciano",   grupo: G.C, ac: "#0e7490", ac2: "#06b6d4", soft: "#6ee7f9", soft2: "#22d3ee", bg: "#041014", lt: "#e8f2f4", glow: "34,211,238",  amostra: ["#0e7490", "#22d3ee", "#6ee7f9"] },
  // ── Variações novas ──
  { key: "esmeralda", nome: "Esmeralda",   grupo: G.P, ac: "#0F6B5B", ac2: "#15957a", soft: "#7FE0C7", soft2: "#1CA88A", bg: "#06110e", lt: "#e9f1ee", glow: "127,224,199", amostra: ["#0F3D36", "#1CA88A", "#CFF5EA"] },
  { key: "cortafogo", nome: "Corta-fogo",  grupo: G.P, ac: "#c0261b", ac2: "#f04a2a", soft: "#ffb199", soft2: "#ff7a55", bg: "#150805", lt: "#f8ece8", glow: "255,122,85",  amostra: ["#962015", "#f04a2a", "#ffb199"] },
  { key: "dourado",   nome: "Dourado",     grupo: G.P, ac: "#a16207", ac2: "#b8860b", soft: "#fde68a", soft2: "#facc15", bg: "#0e0b04", lt: "#f7f1e1", glow: "250,204,21",  amostra: ["#854d0e", "#facc15", "#fde68a"] },
  { key: "meianoite", nome: "Meia-noite",  grupo: G.N, ac: "#3730a3", ac2: "#6366f1", soft: "#a5b4fc", soft2: "#818cf8", bg: "#07081a", lt: "#ecedf8", glow: "129,140,248", amostra: ["#3730a3", "#818cf8", "#a5b4fc"] },
  { key: "magenta",   nome: "Magenta",     grupo: G.N, ac: "#a21caf", ac2: "#d946ef", soft: "#f5d0fe", soft2: "#e879f9", bg: "#12041a", lt: "#f6ebf8", glow: "232,121,249", amostra: ["#a21caf", "#e879f9", "#f5d0fe"] },
  { key: "limao",     nome: "Limão",       grupo: G.N, ac: "#4d7c0f", ac2: "#65a30d", soft: "#d9f99d", soft2: "#a3e635", bg: "#0a1005", lt: "#eff4e6", glow: "163,230,53",  amostra: ["#3f6212", "#a3e635", "#d9f99d"] },
  { key: "grafite",   nome: "Grafite",     grupo: G.N, ac: "#374151", ac2: "#6b7280", soft: "#cbd5e1", soft2: "#94a3b8", bg: "#0a0b0d", lt: "#eceef1", glow: "148,163,184", amostra: ["#1f2937", "#94a3b8", "#e2e8f0"] },
];
/** Compatível com o código antigo (lista simples de cores) */
export const ACENTOS = ESQUEMAS.map(e => ({ key: e.key, nome: e.nome, cor: e.soft2 }));
export type Acento = string;

// ── Cálculo das variáveis de cor a partir do esquema ──
const rgb = (h: string): [number, number, number] => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
const hex = (c: number[]) => "#" + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
const misturar = (a: string, b: string, t: number) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * t)); };

export function varsDoEsquema(key: string, escuro: boolean): Record<string, string> {
  const e = ESQUEMAS.find(x => x.key === key) ?? ESQUEMAS.find(x => x.key === "verde")!;
  const v: Record<string, string> = {
    "--ac": e.ac, "--ac-2": e.ac2, "--ac-hover": misturar(e.ac, "#000000", 0.22),
    "--ac-soft": e.soft, "--ac-soft-2": e.soft2, "--ac-soft-rgb": rgb(e.soft).join(","),
    "--pd-glow": e.glow,
  };
  if (escuro) {
    const base = misturar(e.bg, e.soft2, 0.0);
    v["--pd-bg"] = base;
    v["--pd-solid"] = misturar(misturar(base, "#ffffff", 0.035), e.soft2, 0.05);
    v["--pd-s1"] = misturar(misturar(base, "#ffffff", 0.08), e.soft2, 0.05);
    v["--pd-s2"] = misturar(misturar(base, "#ffffff", 0.03), e.soft2, 0.04);
    v["--pd-s0"] = misturar(misturar(base, "#ffffff", 0.07), e.soft2, 0.05);
    v["--pd-topo"] = misturar(base, "#000000", 0.2);
  } else {
    v["--lt-bg"] = e.lt;
  }
  return v;
}
/** Cor de fundo da área da barra de status (iPhone) / sobra de rolagem */
export function fundoDoEsquema(key: string, escuro: boolean): string {
  const e = ESQUEMAS.find(x => x.key === key) ?? ESQUEMAS[8];
  return escuro ? e.bg : e.lt;
}

type Estado = { modo: Modo; acento: Acento };
const KEY = "portibras_tema";
const PADRAO: Estado = { modo: "escuro", acento: "verde" };

function ler(): Estado {
  try {
    const j = JSON.parse(localStorage.getItem(KEY) || "{}");
    return {
      modo: j.modo === "claro" ? "claro" : "escuro",
      acento: ESQUEMAS.some(a => a.key === j.acento) ? j.acento : "verde",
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
  if (ESQUEMAS.some(a => a.key === acento)) p.acento = acento as Acento;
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
    esquema: ESQUEMAS.find(x => x.key === e.acento) ?? ESQUEMAS[8],
  };
}
