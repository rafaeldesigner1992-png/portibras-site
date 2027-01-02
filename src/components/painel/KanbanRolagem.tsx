import { useEffect, useRef, useState, type ReactNode } from "react";

// Kanban com barra de rolagem horizontal SEMPRE visível: uma fixa no topo (acompanha a tela) e outra embaixo, sincronizadas.
export function KanbanRolagem({ children, minHeight = 420 }: { children: ReactNode; minHeight?: number }) {
  const topo = useRef<HTMLDivElement>(null);
  const corpo = useRef<HTMLDivElement>(null);
  const [largura, setLargura] = useState(0);
  const trava = useRef(false);

  useEffect(() => {
    const el = corpo.current; if (!el) return;
    let raf = 0;
    const medir = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => setLargura(el.scrollWidth)); };
    const ro = new ResizeObserver(medir);
    const observarFilhos = () => { ro.disconnect(); ro.observe(el); Array.from(el.children).forEach(c => ro.observe(c)); };
    observarFilhos(); medir();
    // só muda a lista de colunas (não cada card): observar a subárvore inteira disparava a medição a cada arrastar/digitar
    const mo = new MutationObserver(() => { observarFilhos(); medir(); }); mo.observe(el, { childList: true });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); mo.disconnect(); };
  }, []);

  const sync = (de: "topo" | "corpo") => {
    if (trava.current) { trava.current = false; return; }
    const a = de === "topo" ? topo.current : corpo.current, b = de === "topo" ? corpo.current : topo.current;
    if (a && b && b.scrollLeft !== a.scrollLeft) { trava.current = true; b.scrollLeft = a.scrollLeft; }
  };
  const rolarPara = (dx: number) => corpo.current?.scrollBy({ left: dx, behavior: "smooth" });

  return (
    <div>
      <div className="sticky top-0 z-20 -mx-1 mb-1 flex items-center gap-1 bg-white/90 px-1 py-1 backdrop-blur">
        <button type="button" onClick={() => rolarPara(-560)} aria-label="Rolar para a esquerda" className="h-6 w-7 flex-shrink-0 rounded-md border border-gray-300 bg-white text-xs font-bold text-gray-600">‹</button>
        <div ref={topo} onScroll={() => sync("topo")} className="kanban-barra min-w-0 flex-1 overflow-x-scroll overflow-y-hidden">
          <div style={{ width: largura, height: 1 }} />
        </div>
        <button type="button" onClick={() => rolarPara(560)} aria-label="Rolar para a direita" className="h-6 w-7 flex-shrink-0 rounded-md border border-gray-300 bg-white text-xs font-bold text-gray-600">›</button>
      </div>
      <div ref={corpo} onScroll={() => sync("corpo")} className="kanban-barra flex gap-3 overflow-x-scroll pb-4" style={{ minHeight }}>
        {children}
      </div>
    </div>
  );
}
