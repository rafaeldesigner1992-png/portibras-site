import { useEffect, useState } from "react";
import { Loader2, Users } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { SITUACAO, fmtSemana, type Desempenho } from "@/components/painel/PainelIA";

interface Linha { usuario_id: string; nome: string; cargo: string | null; semana: string; metricas: { concluidos_semana_passada?: number; concluidos_mes?: number; concluidos_trimestre?: number; concluidos_ano?: number }; conteudo: { desempenho?: Desempenho | null } }

// Painel da gestão: desempenho de cada colaborador e feedback, gerados toda segunda-feira
export function DesempenhoEquipe() {
  const [linhas, setLinhas] = useState<Linha[] | null>(null);
  const [aberto, setAberto] = useState<string | null>(null);
  useEffect(() => {
    (async () => {
      const ult = await supabase.from("relatorios_semanais").select("semana").eq("tipo", "colaborador").order("semana", { ascending: false }).limit(1);
      const semana = ult.data?.[0]?.semana;
      if (!semana) { setLinhas([]); return; }
      const { data } = await supabase.from("relatorios_semanais").select("usuario_id, nome, cargo, semana, metricas, conteudo").eq("tipo", "colaborador").eq("semana", semana).order("nome");
      setLinhas((data ?? []) as Linha[]);
    })();
  }, []);

  return (
    <section>
      <h2 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-gray-400"><Users className="h-3.5 w-3.5" />Desempenho da equipe{linhas && linhas[0] ? ` · semana de ${fmtSemana(linhas[0].semana)}` : ""}</h2>
      {linhas === null ? <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-gray-300" /></div>
        : linhas.length === 0 ? <p className="rounded-xl border border-dashed border-gray-300 p-6 text-center text-sm text-gray-500">O primeiro relatório de desempenho sai na próxima segunda-feira, às 7h.</p>
        : (
          <div className="grid gap-3 lg:grid-cols-2">
            {linhas.map(l => {
              const d = l.conteudo.desempenho; const sit = d ? SITUACAO[d.situacao] ?? SITUACAO.sem_medicao : SITUACAO.sem_medicao;
              const ab = aberto === l.usuario_id;
              return (
                <div key={l.usuario_id} className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
                  <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-gray-500/15 text-sm font-bold text-gray-600">{l.nome.charAt(0).toUpperCase()}</span>
                    <div className="mr-auto min-w-0"><p className="truncate text-sm font-bold text-gray-900">{l.nome}</p><p className="text-[11px] text-gray-500">{l.cargo}</p></div>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${sit.cor}`}>{sit.rotulo}</span>
                  </div>
                  <div className="mt-3 grid grid-cols-4 gap-2 text-center">
                    {([["Semana", l.metricas.concluidos_semana_passada], ["Mês", l.metricas.concluidos_mes], ["Trim.", l.metricas.concluidos_trimestre], ["Ano", l.metricas.concluidos_ano]] as const).map(([r, v]) => (
                      <div key={r} className="rounded-lg bg-gray-500/10 py-1.5"><p className="text-base font-bold text-gray-900">{v ?? 0}</p><p className="text-[10px] text-gray-500">{r}</p></div>
                    ))}
                  </div>
                  <p className="mt-0.5 text-[10px] text-gray-400">Serviços e vistorias concluídos</p>
                  {d ? (
                    <>
                      <p className="mt-2 text-sm text-gray-700">{d.desempenho}</p>
                      <p className="mt-1.5 text-sm text-gray-700"><strong className="text-gray-900">Feedback:</strong> {d.feedback}</p>
                      <button onClick={() => setAberto(ab ? null : l.usuario_id)} className="mt-2 text-xs font-semibold text-violet-500">{ab ? "Ocultar ações" : "Ver ações e objetivo anual"}</button>
                      {ab && (
                        <div className="mt-2 space-y-1.5 text-xs text-gray-600">
                          {d.acoes && <ul className="list-disc space-y-0.5 pl-5">{d.acoes.map((x, i) => <li key={i}>{x}</li>)}</ul>}
                          {d.impacto_objetivo_anual && <p className="text-violet-500">→ {d.impacto_objetivo_anual}</p>}
                        </div>
                      )}
                    </>
                  ) : <p className="mt-2 text-xs text-gray-500">Sem avaliação nesta semana.</p>}
                </div>
              );
            })}
          </div>
        )}
    </section>
  );
}
