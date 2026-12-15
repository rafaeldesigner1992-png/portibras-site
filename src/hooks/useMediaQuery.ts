import { useEffect, useState } from "react";

/** Retorna true enquanto a media query casar. Seguro para SSR (começa false). */
export function useMediaQuery(query: string): boolean {
  const [casa, setCasa] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.matchMedia(query).matches : false
  );

  useEffect(() => {
    const mql = window.matchMedia(query);
    const onChange = () => setCasa(mql.matches);
    onChange();
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, [query]);

  return casa;
}
