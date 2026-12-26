import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Trophy } from "lucide-react";
import { faixaPeriodo, rankingComCache, type LinhaRanking } from "@/lib/ranking";

const COR = ["text-amber-300", "text-slate-300", "text-orange-300"];

// Widget discreto do Dashboard: os 3 que mais concluíram no trimestre. Fundo escuro fixo = bom contraste nos dois temas.
export function RankingTop3({ className = "" }: { className?: string }) {
  const [linhas, setLinhas] = useState<LinhaRanking[] | null>(null);
  useEffect(() => {
    let vivo = true;
    const f = faixaPeriodo("trimestre");
    rankingComCache(`trimestre_${f.ini}`, f.ini, f.fim).then(r => { if (vivo) setLinhas(r.linhas); });
    return () => { vivo = false; };
  }, []);
  const top = (linhas ?? []).slice(0, 3);
  return (
    <Link to="/painel/ranking" title="Ver o ranking completo" className={`flex items-center gap-2.5 rounded-2xl bg-neutral-900 px-3 py-2 text-white shadow-sm ring-1 ring-white/10 transition hover:ring-white/25 ${className}`}>
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-amber-400/20 text-amber-300"><Trophy className="h-3.5 w-3.5" /></span>
      {linhas === null ? <span className="text-xs text-white/50">Ranking…</span>
        : top.length === 0 ? <span className="text-xs text-white/60">Ranking do trimestre: sem conclusões ainda</span>
        : <div className="flex items-center gap-3">
            {top.map((l, i) => (
              <span key={l.nome} className="flex items-baseline gap-1 text-xs">
                <span className={`font-black ${COR[i]}`}>{i + 1}º</span>
                <span className="max-w-[72px] truncate font-semibold text-white">{l.nome.split(" ")[0]}</span>
                <span className="tabular-nums text-white/55">{l.concluidos}</span>
              </span>
            ))}
          </div>}
    </Link>
  );
}
