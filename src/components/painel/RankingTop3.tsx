import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Trophy } from "lucide-react";
import { faixaPeriodo, iniciais, rankingComCache, type LinhaRanking } from "@/lib/ranking";

const MEDALHA = ["bg-amber-400 text-white", "bg-slate-400 text-white", "bg-orange-500 text-white"];

// Card do Dashboard: ícone de troféu + os 3 que mais concluíram no trimestre
export function RankingTop3() {
  const [linhas, setLinhas] = useState<LinhaRanking[] | null>(null);
  useEffect(() => {
    let vivo = true;
    const f = faixaPeriodo("trimestre");
    rankingComCache(`trimestre_${f.ini}`, f.ini, f.fim).then(r => { if (vivo) setLinhas(r.linhas); });
    return () => { vivo = false; };
  }, []);
  const top = (linhas ?? []).slice(0, 3);
  return (
    <Link to="/painel/ranking" className="flex items-center gap-4 rounded-xl border border-amber-200 bg-gradient-to-r from-amber-50 to-white p-4 shadow-sm transition hover:shadow-md">
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-400 text-white shadow"><Trophy className="h-6 w-6" /></span>
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-bold uppercase tracking-wide text-amber-700">Ranking do trimestre</p>
        {linhas === null ? <p className="text-sm text-gray-400">Carregando…</p>
          : top.length === 0 ? <p className="text-sm text-gray-500">Ninguém concluiu serviços neste trimestre ainda.</p>
          : <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1.5">
              {top.map((l, i) => (
                <span key={l.nome} className="flex items-center gap-1.5 text-sm">
                  <span className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-black ${MEDALHA[i]}`}>{i + 1}</span>
                  <span className="hidden h-6 w-6 items-center justify-center rounded-full bg-gray-100 text-[10px] font-bold text-gray-600 sm:flex">{iniciais(l.nome)}</span>
                  <span className="font-semibold text-gray-800">{l.nome.split(" ")[0]}</span>
                  <span className="text-xs text-gray-400">{l.concluidos}</span>
                </span>
              ))}
            </div>}
      </div>
      <ArrowRight className="h-4 w-4 shrink-0 text-amber-500" />
    </Link>
  );
}
