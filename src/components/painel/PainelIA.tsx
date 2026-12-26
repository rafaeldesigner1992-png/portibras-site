import { useCallback, useEffect, useState } from "react";
import { Loader2, RefreshCw, Sparkles, Target, TrendingUp } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { VISOES, type Visao } from "@/lib/visoes";

export interface AnaliseSetor {
  resumo: string;
  alerta?: string | null;
  impactos?: { indicador: string; leitura: string; efeito_na_empresa: string }[];
  objetivos?: { objetivo: string; meta: string; prazo: string; como: string }[];
}
export interface Desempenho { situacao: string; desempenho: string; feedback: string; acoes?: string[]; impacto_objetivo_anual?: string }
interface Relatorio { semana: string; gerado_em: string; conteudo: { analise?: AnaliseSetor | null; desempenho?: Desempenho | null; setores?: Record<string, AnaliseSetor> } }

export const SITUACAO: Record<string, { rotulo: string; cor: string }> = {
  acima: { rotulo: "Acima da meta", cor: "bg-emerald-500/15 text-emerald-600" },
  no_alvo: { rotulo: "No alvo", cor: "bg-sky-500/15 text-sky-600" },
  atencao: { rotulo: "Atenção", cor: "bg-amber-500/15 text-amber-600" },
  sem_medicao: { rotulo: "Sem medição individual", cor: "bg-gray-500/15 text-gray-500" },
};
export const fmtSemana = (iso: string) => { const [, m, d] = iso.split("-"); return `${d}/${m}`; };

// Bloco de IA do Dashboard. O relatório é gerado sozinho toda segunda-feira (7h); aqui só é lido, sem botão.
// Quem é administrador ou da Gerência vê a análise do setor escolhido; os demais veem a do próprio cargo.
export function PainelIA({ usuarioId, visao, admin }: { usuarioId: string; visao: Visao; admin: boolean }) {
  const [rel, setRel] = useState<Relatorio | null>(null);
  const [setores, setSetores] = useState<Record<string, AnaliseSetor> | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [refazendo, setRefazendo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    const { data } = await supabase.from("relatorios_semanais").select("semana, gerado_em, conteudo").eq("tipo", "colaborador").eq("usuario_id", usuarioId).order("semana", { ascending: false }).limit(1);
    setRel((data?.[0] as Relatorio | undefined) ?? null);
    // Administração/Gerência: também lê a análise de todos os setores
    const emp = await supabase.from("relatorios_semanais").select("conteudo").eq("tipo", "empresa").order("semana", { ascending: false }).limit(1);
    setSetores((emp.data?.[0]?.conteudo as { setores?: Record<string, AnaliseSetor> } | undefined)?.setores ?? null);
    setCarregando(false);
  }, [usuarioId]);
  useEffect(() => { void carregar(); }, [carregar]);

  async function refazer() {
    setRefazendo(true); setErro(null);
    try {
      const { data, error } = await supabase.functions.invoke("relatorio-semanal", { body: { forcar: true } });
      if (error) throw new Error(error.message);
      if (data?.error) throw new Error(data.error);
      await carregar();
    } catch (e) {
      const m = e instanceof Error ? e.message : "erro";
      setErro(/not found|404|Failed to send/i.test(m) ? "A função relatorio-semanal ainda não foi publicada no Supabase." : m);
    } finally { setRefazendo(false); }
  }

  const a: AnaliseSetor | null = (setores && setores[visao]) || rel?.conteudo.analise || null;
  const d = rel?.conteudo.desempenho ?? null;
  const sit = d ? SITUACAO[d.situacao] ?? SITUACAO.sem_medicao : null;

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-violet-600 text-white"><Sparkles className="h-[18px] w-[18px]" /></span>
        <div className="mr-auto min-w-0">
          <h2 className="text-sm font-bold text-gray-900">Relatório da semana · {VISOES[visao].label}</h2>
          <p className="text-xs text-gray-500">{rel ? `Semana de ${fmtSemana(rel.semana)} · gerado automaticamente toda segunda-feira` : "Gerado automaticamente toda segunda-feira, às 7h"}</p>
        </div>
        {admin && (
          <button onClick={refazer} disabled={refazendo} title="Gerar de novo agora (só administrador)" className="flex shrink-0 items-center gap-1.5 rounded-lg border border-gray-200 px-2.5 py-1.5 text-[11px] font-semibold text-gray-500 hover:bg-gray-50 disabled:opacity-50">
            {refazendo ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}Gerar agora
          </button>
        )}
      </div>
      {erro && <p className="mt-3 rounded-lg bg-red-500/10 p-2.5 text-xs text-red-500">{erro}</p>}
      {carregando ? <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-gray-300" /></div>
        : !a && !d ? <p className="mt-3 text-sm text-gray-500">O primeiro relatório sai na próxima segunda-feira, às 7h.</p>
        : (
          <div className="mt-4 space-y-4">
            {d && (
              <div className="rounded-lg border border-gray-200 p-3">
                <div className="mb-1.5 flex items-center gap-2"><h3 className="text-[11px] font-bold uppercase tracking-wide text-gray-400">Seu desempenho</h3>{sit && <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${sit.cor}`}>{sit.rotulo}</span>}</div>
                <p className="text-sm text-gray-700">{d.desempenho}</p>
                <p className="mt-1.5 text-sm text-gray-700"><strong className="text-gray-900">Feedback:</strong> {d.feedback}</p>
                {d.acoes && d.acoes.length > 0 && <ul className="mt-2 list-disc space-y-0.5 pl-5 text-xs text-gray-600">{d.acoes.map((x, i) => <li key={i}>{x}</li>)}</ul>}
                {d.impacto_objetivo_anual && <p className="mt-2 text-xs text-violet-500">→ {d.impacto_objetivo_anual}</p>}
              </div>
            )}
            {a && (
              <>
                <p className="text-sm text-gray-700">{a.resumo}</p>
                {a.alerta && <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-600"><strong>Atenção:</strong> {a.alerta}</p>}
                {a.impactos && a.impactos.length > 0 && (
                  <div>
                    <h3 className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-gray-400"><TrendingUp className="h-3.5 w-3.5" />Impacto na empresa</h3>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {a.impactos.map((i, k) => (
                        <div key={k} className="rounded-lg border border-gray-200 p-3">
                          <p className="text-xs font-bold text-gray-900">{i.indicador}</p>
                          <p className="text-xs text-gray-600">{i.leitura}</p>
                          <p className="mt-1 text-xs text-violet-500">→ {i.efeito_na_empresa}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {a.objetivos && a.objetivos.length > 0 && (
                  <div>
                    <h3 className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-gray-400"><Target className="h-3.5 w-3.5" />Objetivos para cumprir</h3>
                    <ol className="space-y-2">
                      {a.objetivos.map((o, k) => (
                        <li key={k} className="flex gap-3 rounded-lg border border-gray-200 p-3">
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-violet-500/15 text-xs font-black text-violet-500">{k + 1}</span>
                          <div className="min-w-0 text-xs text-gray-600"><p className="text-sm font-bold text-gray-900">{o.objetivo}</p><p><strong>Meta:</strong> {o.meta} · <strong>Prazo:</strong> {o.prazo}</p><p>{o.como}</p></div>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </>
            )}
          </div>
        )}
    </section>
  );
}
