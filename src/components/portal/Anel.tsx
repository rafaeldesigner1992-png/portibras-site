import { useEffect, useState } from "react";

// Anel de progresso animado: o traço "desenha" até o valor ao aparecer e a cada mudança.
export function Anel({ valor, cor, tamanho = 64, espessura = 7, children }: { valor: number; cor: string; tamanho?: number; espessura?: number; children?: React.ReactNode }) {
  const [v, setV] = useState(0);
  useEffect(() => {
    const t = requestAnimationFrame(() => requestAnimationFrame(() => setV(Math.max(0, Math.min(100, valor)))));
    return () => cancelAnimationFrame(t);
  }, [valor]);
  const r = (tamanho - espessura) / 2;
  const c = 2 * Math.PI * r;
  return (
    <span className="relative inline-flex flex-shrink-0 items-center justify-center" style={{ width: tamanho, height: tamanho }}>
      <svg width={tamanho} height={tamanho} viewBox={`0 0 ${tamanho} ${tamanho}`} className="-rotate-90" aria-hidden>
        <circle cx={tamanho / 2} cy={tamanho / 2} r={r} fill="none" stroke={cor} strokeOpacity={0.22} strokeWidth={espessura} />
        <circle cx={tamanho / 2} cy={tamanho / 2} r={r} fill="none" stroke={cor} strokeWidth={espessura} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)} className="pt-anel" style={{ filter: `drop-shadow(0 0 6px ${cor}99)` }} />
      </svg>
      {children && <span className="absolute inset-0 flex items-center justify-center">{children}</span>}
    </span>
  );
}

// Pílula escura com brilho colorido atrás do anel (estilo "widget").
export const PILULA = "relative flex items-center gap-4 overflow-hidden rounded-full border border-white/10 bg-[#1c1d1e]/95 py-3 pl-3 pr-6 text-white shadow-xl shadow-black/25";
export function BrilhoPilula({ cor }: { cor: string }) {
  return <span aria-hidden className="pointer-events-none absolute -left-4 top-1/2 h-24 w-24 -translate-y-1/2 rounded-full blur-2xl" style={{ background: cor, opacity: 0.28 }} />;
}
