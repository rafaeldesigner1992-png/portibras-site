import { useCallback, useEffect, useState } from "react";
import { ChevronDown, ChevronUp, Database, Loader2, RefreshCw, Target } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { sincronizarIdeal } from "@/lib/radarSync";
import { norm } from "@/lib/zonas";
import { cn } from "@/lib/utils";

type Carga = { mes: string; ufs: string[]; linhas: number; municipios: number; brasil: number; em: string };
type ResumoUf = { uf: string; municipios: number; total: number; com_tel: number; com_email: number; antigos: number; detalhados: number };
type Muni = { municipio: string; municipio_norm: string; total: number; com_tel: number; antigos: number };
type Areas = { ufs: string[]; municipios: string[] };
const SEIS_HORAS = 6 * 3600 * 1000;
const num = (n: number) => n.toLocaleString("pt-BR");

async function cfg<T>(chave: string): Promise<T | null> {
  const r = await supabase.from("radar_config").select("valor").eq("chave", chave).maybeSingle();
  return (r.data?.valor ?? null) as T | null;
}
async function gravar(chave: string, valor: unknown) {
  return supabase.from("radar_config").upsert({ chave, valor, atualizado_em: new Date().toISOString() }, { onConflict: "chave" });
}

export default function BaseReceita({ onMudou }: { onMudou: () => void }) {
  const [aberto, setAberto] = useState(false);
  const [carga, setCarga] = useState<Carga | null>(null);
  const [ufs, setUfs] = useState<ResumoUf[]>([]);
  const [areas, setAreas] = useState<Areas>({ ufs: ["RJ"], municipios: [] });
  const [porDia, setPorDia] = useState(30);
  const [sync, setSync] = useState<string | null>(null);
  const [ufAberta, setUfAberta] = useState<string | null>(null);
  const [munis, setMunis] = useState<Muni[]>([]);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [semBanco, setSemBanco] = useState(false);

  const sincronizar = useCallback(async (silencioso: boolean) => {
    if (!silencioso) setOcupado("sync");
    try {
      const r = await sincronizarIdeal();
      setSync(r.em);
      if (!silencioso) setMsg(`Cliente ideal atualizado no robô: ${r.pesos} critérios e ${r.zonas} bairros traduzidos em zonas.`);
    } catch (e) { setMsg(`Não consegui atualizar o cliente ideal: ${(e as Error).message}${/timeout/i.test((e as Error).message) ? " — rode no SQL Editor o arquivo \"Radar sem custo - correcao de lentidao.sql\"." : ""}`); }
    if (!silencioso) setOcupado(null);
  }, []);

  const carregar = useCallback(async () => {
    const [c, a, p, s] = await Promise.all([cfg<Carga>("receita_carga"), cfg<Areas>("areas"), cfg<number>("promover_por_dia"), cfg<{ em: string }>("icp_sync")]);
    const r = await supabase.rpc("radar_resumo_ufs");
    if (r.error && /radar_|does not exist|relation/i.test(r.error.message)) { setSemBanco(true); return; }
    if (r.error) { setMsg(`Não consegui ler o resumo por estado: ${r.error.message}${/timeout/i.test(r.error.message) ? " — rode no SQL Editor o arquivo \"Radar sem custo - correcao de lentidao.sql\"." : ""}`); }
    setSemBanco(false); setCarga(c); setUfs(((r.data ?? []) as ResumoUf[]));
    if (a) setAreas({ ufs: a.ufs ?? [], municipios: a.municipios ?? [] });
    if (typeof p === "number") setPorDia(p); else if (p && typeof (p as unknown as { valor?: number }).valor === "number") setPorDia((p as unknown as { valor: number }).valor);
    setSync(s?.em ?? null);
    // mantém os pesos do cliente ideal em dia (grátis, só roda no navegador)
    if (c && (!s?.em || Date.now() - new Date(s.em).getTime() > SEIS_HORAS)) sincronizar(true);
  }, [sincronizar]);
  useEffect(() => { carregar(); }, [carregar]);

  const abrirUf = async (uf: string) => {
    if (ufAberta === uf) { setUfAberta(null); return; }
    setUfAberta(uf); setMunis([]);
    const acc: Muni[] = [];
    for (let de = 0; de < 5000; de += 1000) { // PostgREST devolve no máximo 1000 linhas por pedido
      const r = await supabase.from("receita_resumo").select("municipio,municipio_norm,total,com_tel,antigos").eq("uf", uf).order("total", { ascending: false }).range(de, de + 999);
      if (r.error || !r.data?.length) break;
      acc.push(...(r.data as Muni[])); if (r.data.length < 1000) break;
    }
    setMunis(acc);
  };

  const salvarAreas = async (n: Areas) => { setAreas(n); await gravar("areas", n); };
  const alternarUf = (uf: string) => salvarAreas({ ...areas, ufs: areas.ufs.includes(uf) ? areas.ufs.filter((x) => x !== uf) : [...areas.ufs, uf] });
  const alternarMuni = (m: string) => salvarAreas({ ...areas, municipios: areas.municipios.includes(m) ? areas.municipios.filter((x) => x !== m) : [...areas.municipios, m] });
  const salvarPorDia = async (v: number) => { const n = Math.max(0, Math.min(500, Math.round(v) || 0)); setPorDia(n); await gravar("promover_por_dia", n); };

  const promover = async () => {
    setOcupado("promover"); setMsg(null);
    await sincronizar(true);
    const r = await supabase.rpc("radar_promover", { p_qtd: porDia || 30 });
    setOcupado(null);
    if (r.error) { setMsg(`Não consegui selecionar: ${r.error.message}`); return; }
    setMsg(`${r.data ?? 0} prédios selecionados da base da Receita e enviados para a fila do robô.`); onMudou();
  };

  const semDetalhe = ufs.length > 0 && areas.ufs.length > 0 && areas.ufs.every((u) => !(ufs.find((x) => x.uf === u)?.detalhados));

  return (
    <div className="rounded-2xl border border-gray-200 bg-white">
      <button onClick={() => setAberto(!aberto)} className="flex w-full items-center gap-2 p-3 text-left">
        <Database className="h-5 w-5 text-emerald-600" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold text-gray-900">Base da Receita (sem custo)</span>
          <span className="block text-xs text-gray-500">{carga ? `${num(carga.brasil)} condomínios no Brasil · detalhe de ${carga.ufs.join(", ")} · referência ${carga.mes}` : "Ainda não carregada — toque para ver como ligar"}</span>
        </span>
        {aberto ? <ChevronUp className="h-4 w-4 text-gray-500" /> : <ChevronDown className="h-4 w-4 text-gray-500" />}
      </button>
      {aberto && (
        <div className="space-y-3 border-t border-gray-100 p-3 text-xs text-gray-700">
          {msg && <p className="rounded-lg bg-emerald-50 p-2 text-emerald-900">{msg}</p>}
          {semBanco && (
            <p className="rounded-lg bg-amber-50 p-2 text-amber-900">As tabelas da base ainda não existem. No <b>Supabase → SQL Editor → New query</b>, cole o arquivo <b>Radar sem custo - base da Receita e agenda.sql</b> e clique em <b>Run</b> (se pedir, <b>Run without RLS</b>).</p>
          )}
          {!semBanco && !carga && (
            <div className="space-y-1 rounded-lg bg-amber-50 p-2 text-amber-900">
              <p className="font-bold">Falta carregar a base (uma vez; depois renova sozinha todo mês)</p>
              <ol className="list-decimal space-y-0.5 pl-4">
                <li>Supabase → <b>Project Settings → API Keys</b>: copie a chave <b>secret / service_role</b>.</li>
                <li>GitHub → repositório <b>portibras-site → Settings → Secrets and variables → Actions → New repository secret</b>; nome <b>SUPABASE_SERVICE_ROLE_KEY</b>, cole a chave e salve. (A chave só entra aí, nunca no chat.)</li>
                <li>GitHub → <b>Actions → "Base da Receita (condomínios)" → Run workflow</b>; deixe <b>ufs = RJ</b> e confirme. Leva de 30 min a 2 h.</li>
              </ol>
            </div>
          )}
          {carga && (
            <>
              <p>Carregado em <b>{new Date(carga.em).toLocaleDateString("pt-BR")}</b> · {num(carga.linhas)} prédios com detalhe · {num(carga.municipios)} municípios resumidos. Contatos da Receita costumam ser do contador ou da administradora, e a idade do prédio é estimada pela abertura do CNPJ.</p>
              <div>
                <p className="mb-1 font-bold text-gray-900">1. Onde o robô procura</p>
                <p className="mb-1 text-gray-500">Marque os estados e, se quiser, só alguns municípios. Só dá para escolher estados com detalhe carregado (coluna "detalhe").</p>
                <div className="max-h-64 overflow-auto rounded-lg border border-gray-200">
                  {ufs.map((u) => (
                    <div key={u.uf} className="border-b border-gray-100 last:border-0">
                      <div className="flex items-center gap-2 px-2 py-1.5">
                        <input type="checkbox" checked={areas.ufs.includes(u.uf)} disabled={!u.detalhados} onChange={() => alternarUf(u.uf)} />
                        <b className="w-7">{u.uf}</b>
                        <span className="flex-1 text-gray-600">{num(u.total)} condomínios · {num(u.com_tel)} com telefone · {num(u.antigos)} com 25+ anos</span>
                        <span className={cn("rounded-full px-1.5 py-0.5", u.detalhados ? "bg-emerald-100 text-emerald-800" : "bg-gray-100 text-gray-500")}>detalhe {num(u.detalhados)}</span>
                        <button onClick={() => abrirUf(u.uf)} className="font-semibold text-gray-700 underline">{ufAberta === u.uf ? "fechar" : "municípios"}</button>
                      </div>
                      {ufAberta === u.uf && (
                        <div className="max-h-40 overflow-auto bg-gray-50 px-3 py-1">
                          {munis.length === 0 && <p className="py-1 text-gray-500">Carregando…</p>}
                          {munis.map((m) => (
                            <label key={m.municipio_norm} className="flex items-center gap-2 py-0.5">
                              <input type="checkbox" checked={areas.municipios.includes(m.municipio_norm)} onChange={() => alternarMuni(m.municipio_norm)} />
                              <span className="flex-1">{m.municipio}</span><span className="text-gray-500">{num(m.total)}</span>
                            </label>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
                <p className="mt-1 text-gray-500">{areas.municipios.length ? `Só estes municípios: ${areas.municipios.map((m) => norm(m)).join(", ")}.` : "Nenhum município marcado = todos os municípios dos estados marcados."}
                  {areas.municipios.length > 0 && <button onClick={() => salvarAreas({ ...areas, municipios: [] })} className="ml-2 font-semibold underline">limpar municípios</button>}</p>
                {semDetalhe && <p className="mt-1 rounded bg-amber-50 p-1.5 text-amber-900">Os estados marcados não têm detalhe carregado. Rode a carga de novo no GitHub com esses estados em <b>ufs</b>.</p>}
              </div>
              <div>
                <p className="mb-1 font-bold text-gray-900">2. Quantos o robô seleciona por dia</p>
                <div className="flex flex-wrap items-center gap-2">
                  <input type="number" min={0} max={500} value={porDia} onChange={(e) => setPorDia(Number(e.target.value))} onBlur={() => salvarPorDia(porDia)} className="w-20 rounded-lg border border-gray-200 px-2 py-1" />
                  <span className="text-gray-500">prédios por dia (6h da manhã), os mais parecidos com seus melhores clientes.</span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button onClick={() => sincronizar(false)} disabled={!!ocupado} className="flex items-center gap-1.5 rounded-lg border border-gray-300 px-3 py-1.5 font-semibold text-gray-800 disabled:opacity-60">{ocupado === "sync" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}Atualizar cliente ideal do robô</button>
                <button onClick={promover} disabled={!!ocupado} className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white disabled:opacity-60">{ocupado === "promover" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Target className="h-3.5 w-3.5" />}Selecionar os melhores agora</button>
                <span className="text-gray-500">{sync ? `Cliente ideal sincronizado em ${new Date(sync).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}` : "Cliente ideal ainda não sincronizado"}</span>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
