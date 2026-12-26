import { useEffect, useState } from "react";
import { Crown, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { faixaPeriodo, iniciais, mesmoTecnico, rankingComCache, type LinhaRanking, type PeriodoRanking } from "@/lib/ranking";

export const ROTULO_PERIODO: Record<PeriodoRanking, string> = { semana: "esta semana", mes: "este mês", trimestre: "este trimestre", ano: "este ano" };

export function Podio({ linhas }: { linhas: LinhaRanking[] }) {
  const top = linhas.slice(0, 3);
  const pod = [top[1], top[0], top[2]] as (LinhaRanking | undefined)[];
  const posicoes = [2, 1, 3];
  const cores = ["bg-slate-500", "bg-amber-400", "bg-orange-500"];
  const alturas = ["h-16", "h-24", "h-12"];
  const aneis = ["ring-slate-300", "ring-amber-300", "ring-orange-300"];
  return (
    <div className="grid grid-cols-3 items-end gap-2">
      {pod.map((l, i) => (
        <div key={i} className="flex flex-col items-center">
          {l ? (
            <>
              {posicoes[i] === 1 && <Crown className="mb-0.5 h-5 w-5 text-amber-500" />}
              <div className={cn("flex items-center justify-center rounded-full bg-white font-bold text-gray-700 shadow ring-4", posicoes[i] === 1 ? "h-16 w-16 text-lg" : "h-12 w-12 text-sm", aneis[i])}>{iniciais(l.nome)}</div>
              <p className="mt-1 max-w-full truncate text-xs font-bold text-gray-800">{l.nome.split(" ")[0]}</p>
              <p className="text-[11px] font-semibold text-gray-500">{l.concluidos} concl.</p>
            </>
          ) : <div className="h-12" />}
          <div className={cn("mt-2 flex w-full items-start justify-center rounded-t-xl pt-1.5 text-sm font-black text-white", cores[i], alturas[i])}>{posicoes[i]}</div>
        </div>
      ))}
    </div>
  );
}

export function RankingView({ meuNome, online = true, barraVoce = false, inicial = "mes", periodos = ["semana", "mes", "trimestre", "ano"] }: { meuNome: string | null; online?: boolean; barraVoce?: boolean; inicial?: PeriodoRanking; periodos?: PeriodoRanking[] }) {
  const [periodo, setPeriodo] = useState<PeriodoRanking>(inicial);
  const [linhas, setLinhas] = useState<LinhaRanking[] | null>(null);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    let vivo = true;
    setLinhas(null);
    const f = faixaPeriodo(periodo);
    rankingComCache(`${periodo}_${f.ini}`, f.ini, f.fim).then(r => { if (vivo) { setLinhas(r.linhas); setOffline(r.offline); } });
    return () => { vivo = false; };
  }, [periodo, online]);

  const meu = meuNome && linhas ? linhas.findIndex(l => mesmoTecnico(l.nome, meuNome)) : -1;
  const resto = linhas?.slice(3) ?? [];
  const nomes: Record<PeriodoRanking, string> = { semana: "Semana", mes: "Mês", trimestre: "Trimestre", ano: "Ano" };

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {periodos.map(k => (
          <button key={k} onClick={() => setPeriodo(k)} className={cn("rounded-full px-3.5 py-1.5 text-xs font-semibold", periodo === k ? "bg-[#1a6b2f] text-white" : "bg-gray-100 text-gray-600")}>{nomes[k]}</button>
        ))}
        {offline && <span className="ml-auto text-[11px] font-semibold text-amber-600">dados salvos</span>}
      </div>

      {linhas === null ? (
        <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-gray-300" /></div>
      ) : linhas.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-gray-200 p-8 text-center text-sm text-gray-400">Ninguém concluiu serviços neste período ainda.</p>
      ) : (
        <>
          <div className="rounded-3xl bg-gradient-to-b from-amber-50 to-white p-4 ring-1 ring-amber-100">
            <p className="mb-3 text-center text-xs font-bold uppercase tracking-wide text-amber-700">Quem mais conclui · {ROTULO_PERIODO[periodo]}</p>
            <Podio linhas={linhas} />
          </div>
          {resto.length > 0 && (
            <div className="mt-3 overflow-hidden rounded-2xl bg-white ring-1 ring-gray-100">
              <div className="flex px-4 py-2 text-[10px] font-bold uppercase tracking-wide text-gray-400"><span className="w-8">Pos.</span><span className="flex-1">Colaborador</span><span className="w-16 text-right">Portas</span><span className="w-20 text-right">Concluídos</span></div>
              {resto.map((l, i) => (
                <div key={l.nome} className="flex items-center border-t border-gray-50 px-4 py-2.5 text-sm">
                  <span className="w-8 font-bold text-gray-400">{i + 4}</span>
                  <span className="flex-1 truncate font-semibold text-gray-800">{l.nome}</span>
                  <span className="w-16 text-right tabular-nums text-gray-400">{l.portas}</span>
                  <span className="w-20 text-right font-bold tabular-nums text-gray-700">{l.concluidos}</span>
                </div>
              ))}
            </div>
          )}
          {barraVoce && meu >= 0 && linhas[meu] && (
            <div className="fixed inset-x-4 bottom-20 mx-auto flex max-w-3xl items-center gap-3 rounded-2xl bg-white p-3 shadow-lg ring-1 ring-[#1a6b2f]/30">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#1a6b2f]/10 text-sm font-black text-[#1a6b2f]">#{meu + 1}</span>
              <div className="min-w-0 flex-1"><p className="truncate text-sm font-bold text-gray-900">{linhas[meu].nome} <span className="ml-1 rounded bg-[#1a6b2f]/10 px-1.5 py-0.5 text-[9px] font-bold text-[#1a6b2f]">VOCÊ</span></p><p className="text-[11px] text-gray-500">{linhas[meu].concluidos} concluído{linhas[meu].concluidos !== 1 ? "s" : ""} · {linhas[meu].portas} porta{linhas[meu].portas !== 1 ? "s" : ""}</p></div>
            </div>
          )}
          {!barraVoce && meu >= 0 && linhas[meu] && <p className="mt-3 text-center text-xs text-gray-500">Você está em <strong>#{meu + 1}</strong> com {linhas[meu].concluidos} concluído{linhas[meu].concluidos !== 1 ? "s" : ""}.</p>}
          <p className="mt-4 text-center text-[11px] text-gray-400">1 ponto por serviço ou vistoria concluído. Empate: mais portas atendidas.</p>
        </>
      )}
    </div>
  );
}
