import { useEffect } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

// Janela (popup) opaca: no celular sobe de baixo, no desktop fica centralizada. Renderiza fora do layout para não sobrepor nem "embolar".
export function Janela({ aberta, titulo, onFechar, children }: { aberta: boolean; titulo: string; onFechar: () => void; children: React.ReactNode }) {
  useEffect(() => {
    if (!aberta) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onFechar(); };
    window.addEventListener("keydown", esc);
    const antes = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", esc); document.body.style.overflow = antes; };
  }, [aberta, onFechar]);

  if (!aberta || typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-end justify-center md:items-center" role="dialog" aria-modal="true" aria-label={titulo}>
      <div className="absolute inset-0 bg-black/45 backdrop-blur-sm" onClick={onFechar} />
      <div className="pt-pop relative flex max-h-[88dvh] w-full flex-col rounded-t-3xl border border-gray-200 bg-white shadow-2xl md:max-w-md md:rounded-3xl dark:border-white/10 dark:bg-[#0d1410]">
        <div className="flex items-center justify-between px-5 pb-2 pt-5">
          <h2 className="text-base font-bold text-gray-900 dark:text-white">{titulo}</h2>
          <button type="button" onClick={onFechar} aria-label="Fechar" className="flex h-8 w-8 items-center justify-center rounded-full bg-gray-100 text-gray-600 dark:bg-white/10 dark:text-white/70"><X className="h-4 w-4" /></button>
        </div>
        <div className="overflow-y-auto px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-1">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
