import { cn } from "@/lib/utils";
import { JORNADA_MIN, fmtMin, resumoDia, estimarMin } from "@/lib/viabilidade";

// Faixa "viabilidade de roteiro" do dia: soma das vistorias com nº de portas informado.
export function ViabilidadeDia({ portas, className }: { portas: (number | null | undefined)[]; className?: string }) {
  const r = resumoDia(portas);
  if (!r.vistorias) return null;
  const cor = r.nivel === "inviavel" ? "border-red-200 bg-red-50 text-red-700" : r.nivel === "apertado" ? "border-amber-200 bg-amber-50 text-amber-800" : "border-emerald-200 bg-emerald-50 text-emerald-800";
  const barra = r.nivel === "inviavel" ? "bg-red-500" : r.nivel === "apertado" ? "bg-amber-500" : "bg-emerald-500";
  const msg = r.nivel === "inviavel" ? `Não cabe no dia: passa ${fmtMin(r.minutos - JORNADA_MIN)} da jornada. Reagende alguma vistoria.` : r.nivel === "apertado" ? "Dia apertado: pouca folga para imprevistos." : "Dá para cumprir o roteiro.";
  return (
    <div className={cn("rounded-xl border p-3 text-xs", cor, className)}>
      <p className="font-bold">Viabilidade do roteiro · {r.vistorias} vistoria{r.vistorias > 1 ? "s" : ""} · {r.portas} porta{r.portas > 1 ? "s" : ""}</p>
      <p className="mt-0.5">Estimativa ≈ {fmtMin(r.minutos)} de {fmtMin(JORNADA_MIN)} disponíveis. {msg}</p>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/70"><div className={cn("h-full rounded-full", barra)} style={{ width: `${Math.min(100, r.pct * 100)}%` }} /></div>
    </div>
  );
}

export function BadgePortas({ portas, className }: { portas: number | null | undefined; className?: string }) {
  if (!portas || portas <= 0) return null;
  return <span className={cn("rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700", className)}>{portas} portas · ≈ {fmtMin(estimarMin(portas))}</span>;
}
