import { useEffect, useState } from "react";
import { Loader2, RefreshCw, Sparkles, Target, TrendingUp } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { VISOES, type Visao } from "@/lib/visoes";

interface Analise {
  resumo: string;
  impactos: { indicador: string; leitura: string; efeito_na_empresa: string }[];
  objetivos: { objetivo: string; meta: string; prazo: string; como: string }[];
  alerta?: string | null;
}
const chaveCache = (uid: string, v: Visao) => `portibras_ia_${uid}_${v}_${new Date().toISOString().slice(0, 10)}`;

// Bloco de IA do Dashboard: cruza o que a pessoa vem fazendo com os indicadores do sistema,
// mostra o impacto na empresa e propõe objetivos claros. Gera sob demanda (1 clique) e guarda o resultado do dia.
export function PainelIA({ usuarioId, nome, perfil, visao, metricas, atividade, pronto }: {
  usuarioId: string; nome: string; perfil: string; visao: Visao;
  metricas: Record<string, unknown>; atividade: Record<string, unknown>; pronto: boolean;
}) {
  const [a, setA] = useState<Analise | null>(null);
  const [gerando, setGerando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    setErro(null);
    try { const c = localStorage.getItem(chaveCache(usuarioId, visao)); setA(c ? (JSON.parse(c) as Analise) : null); } catch { setA(null); }
  }, [usuarioId, visao]);

  async function gerar() {
    setGerando(true); setErro(null);
    try {
      const { data, error } = await supabase.functions.invoke("insights-perfil", { body: { visao, usuario: { nome, perfil }, metricas, atividade } });
      if (error) throw new Error(error.message);
      if (data?.error) throw new Error(data.error);
      const r = data.analise as Analise;
      setA(r);
      try { localStorage.setItem(chaveCache(usuarioId, visao), JSON.stringify(r)); } catch { /* ok */ }
    } catch (e) {
      const m = e instanceof Error ? e.message : "erro";
      setErro(/not found|404|Failed to send/i.test(m) ? "A função de IA ainda não foi publicada no Supabase (insights-perfil)." : m);
    } finally { setGerando(false); }
  }

  return (
    <section className="rounded-xl border border-violet-200 bg-gradient-to-br from-violet-50 via-white to-white p-4 shadow-sm sm:p-5">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-600 text-white"><Sparkles className="h-5 w-5" /></span>
        <div className="mr-auto min-w-0">
          <h2 className="text-sm font-bold text-gray-900">IA · {VISOES[visao].label}</h2>
          <p className="text-xs text-gray-500">Cruza o que você vem fazendo com os indicadores do sistema e traça seus próximos objetivos.</p>
        </div>
        <button onClick={gerar} disabled={gerando || !pronto} className="flex shrink-0 items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-2 text-xs font-bold text-white hover:bg-violet-700 disabled:opacity-50">
          {gerando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : a ? <RefreshCw className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />}
          {a ? "Atualizar" : "Gerar análise"}
        </button>
      </div>
      {erro && <p className="mt-3 rounded-lg bg-red-50 p-2.5 text-xs text-red-700">{erro}</p>}
      {a && (
        <div className="mt-4 space-y-4">
          <p className="text-sm text-gray-700">{a.resumo}</p>
          {a.alerta && <p className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800"><strong>Atenção:</strong> {a.alerta}</p>}
          {a.impactos?.length > 0 && (
            <div>
              <h3 className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-gray-400"><TrendingUp className="h-3.5 w-3.5" />Impacto na empresa</h3>
              <div className="space-y-2">
                {a.impactos.map((i, k) => (
                  <div key={k} className="rounded-lg bg-white p-3 ring-1 ring-gray-100">
                    <p className="text-xs font-bold text-gray-800">{i.indicador}</p>
                    <p className="text-xs text-gray-600">{i.leitura}</p>
                    <p className="mt-1 text-xs text-violet-700">→ {i.efeito_na_empresa}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
          {a.objetivos?.length > 0 && (
            <div>
              <h3 className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-gray-400"><Target className="h-3.5 w-3.5" />Objetivos para cumprir</h3>
              <ol className="space-y-2">
                {a.objetivos.map((o, k) => (
                  <li key={k} className="flex gap-3 rounded-lg bg-white p-3 ring-1 ring-gray-100">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-violet-100 text-xs font-black text-violet-700">{k + 1}</span>
                    <div className="min-w-0 text-xs text-gray-600">
                      <p className="text-sm font-bold text-gray-800">{o.objetivo}</p>
                      <p><strong>Meta:</strong> {o.meta} · <strong>Prazo:</strong> {o.prazo}</p>
                      <p>{o.como}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
