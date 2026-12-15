import { createContext, useContext, useEffect, useState } from "react";

export type Preferencia = "sistema" | "claro" | "escuro";
const CHAVE = "portal_tema";

type Ctx = { preferencia: Preferencia; escuro: boolean; definir: (p: Preferencia) => void };
const TemaCtx = createContext<Ctx>({ preferencia: "sistema", escuro: true, definir: () => {} });

function ler(): Preferencia {
  try {
    const v = localStorage.getItem(CHAVE);
    if (v === "claro" || v === "escuro" || v === "sistema") return v;
  } catch { /* ignora */ }
  return "sistema";
}

export function TemaProvider({ children }: { children: React.ReactNode }) {
  const [preferencia, setPreferencia] = useState<Preferencia>("sistema");
  const [sistemaEscuro, setSistemaEscuro] = useState(true);

  useEffect(() => {
    setPreferencia(ler());
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    setSistemaEscuro(mq.matches);
    const f = (e: MediaQueryListEvent) => setSistemaEscuro(e.matches);
    mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  }, []);

  const escuro = preferencia === "sistema" ? sistemaEscuro : preferencia === "escuro";

  // Cor da barra do navegador acompanha o tema escolhido
  useEffect(() => {
    const m = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const anterior = m?.content ?? null;
    if (m) m.content = escuro ? "#050806" : "#f6f8f6";
    return () => { if (m && anterior) m.content = anterior; };
  }, [escuro]);

  function definir(p: Preferencia) {
    setPreferencia(p);
    try { localStorage.setItem(CHAVE, p); } catch { /* ignora */ }
  }

  return <TemaCtx.Provider value={{ preferencia, escuro, definir }}>{children}</TemaCtx.Provider>;
}

export const useTema = () => useContext(TemaCtx);
