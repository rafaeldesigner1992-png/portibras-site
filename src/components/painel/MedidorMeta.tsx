// Medidor semicircular da meta do mês — SVG puro, sem biblioteca; só anima um stroke-dashoffset (CSS).
const R = 52, C = Math.PI * R;
export function MedidorMeta({ pct, cor = "#8b5cf6" }: { pct: number | null; cor?: string }) {
  const p = Math.max(0, Math.min(100, pct ?? 0));
  return (
    <div className="relative mx-auto w-full max-w-[210px]" role="img" aria-label={`Meta do mês: ${Math.round(p)}%`}>
      <svg viewBox="0 0 140 82" className="block w-full">
        <path d="M18 74 A52 52 0 0 1 122 74" fill="none" stroke="rgba(148,163,184,.25)" strokeWidth="11" strokeLinecap="round" />
        <path d="M18 74 A52 52 0 0 1 122 74" fill="none" stroke={cor} strokeWidth="11" strokeLinecap="round"
          strokeDasharray={C} strokeDashoffset={C * (1 - p / 100)} style={{ transition: "stroke-dashoffset .9s cubic-bezier(.22,1,.36,1)" }} />
      </svg>
      <div className="absolute inset-x-0 bottom-0 text-center leading-none">
        <span className="text-[34px] font-semibold tabular-nums text-gray-900">{pct === null ? "—" : Math.round(p)}</span>
        {pct !== null && <span className="text-lg font-medium text-gray-500">%</span>}
        <p className="mt-0.5 text-[10px] text-gray-500">da meta do mês</p>
      </div>
    </div>
  );
}
