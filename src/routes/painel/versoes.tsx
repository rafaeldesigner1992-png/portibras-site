import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, ChevronDown, History, Lightbulb, Loader2, Plus, Rocket, Trash2, Wrench } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";
import changelog from "@/lib/changelog.json";
import versaoAtual from "@/versao.json";
import { GrandeImplantacao } from "@/components/painel/GrandeImplantacao";

export const Route = createFileRoute("/painel/versoes")({ component: VersoesPage });

type Status = "ideia" | "planejado" | "andamento" | "concluido";
type Prioridade = "alta" | "media" | "baixa";
interface Melhoria { id: string; titulo: string; detalhe: string | null; setor: string; status: Status; prioridade: Prioridade; versao_entregue: number | null; ordem: number }
interface Versao { numero: number; data: string; titulo: string; hash?: string; itens?: string[] }

const COLUNAS: { id: Status; label: string; icone: typeof Lightbulb; cor: string }[] = [
  { id: "andamento", label: "Em andamento", icone: Wrench, cor: "text-sky-500" },
  { id: "planejado", label: "Planejado", icone: Rocket, cor: "text-violet-500" },
  { id: "ideia", label: "Ideias", icone: Lightbulb, cor: "text-amber-500" },
  { id: "concluido", label: "Concluído", icone: CheckCircle2, cor: "text-emerald-500" },
];
const PRIO: Record<Prioridade, string> = { alta: "bg-red-500/15 text-red-500", media: "bg-amber-500/15 text-amber-600", baixa: "bg-gray-500/15 text-gray-500" };
const SETORES = ["geral", "marketing", "comercial", "logistica", "financeiro", "campo", "clientes", "sistema", "juridico"];
const dt = (d: string) => d.split("-").reverse().join("/");

function VersoesPage() {
  const { usuario } = useAuth();
  const admin = usuario?.perfil === "admin";
  const [aba, setAba] = useState<"versoes" | "melhorias" | "implantacao">("melhorias");
  const [lista, setLista] = useState<Melhoria[]>([]);
  const [semTabela, setSemTabela] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [aberta, setAberta] = useState<string | null>(null);
  const [filtroSetor, setFiltroSetor] = useState("todos");
  const [novo, setNovo] = useState({ titulo: "", detalhe: "", setor: "geral", prioridade: "media" as Prioridade });
  const [verTodas, setVerTodas] = useState(false);
  const versoes = changelog as Versao[];

  const carregar = useCallback(async () => {
    const { data, error } = await supabase.from("melhorias_roadmap").select("*").order("ordem").order("criado_em");
    if (error) setSemTabela(true); else { setSemTabela(false); setLista((data ?? []) as Melhoria[]); }
    setCarregando(false);
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  async function atualizar(id: string, campos: Partial<Melhoria>) {
    setLista(l => l.map(m => (m.id === id ? { ...m, ...campos } : m)));
    await supabase.from("melhorias_roadmap").update({ ...campos, atualizado_em: new Date().toISOString() }).eq("id", id);
  }
  async function adicionar() {
    if (!novo.titulo.trim()) return;
    const { data } = await supabase.from("melhorias_roadmap").insert({ titulo: novo.titulo.trim(), detalhe: novo.detalhe.trim() || null, setor: novo.setor, prioridade: novo.prioridade, status: "ideia", ordem: (lista.at(-1)?.ordem ?? 0) + 1 }).select().single();
    if (data) setLista(l => [...l, data as Melhoria]);
    setNovo({ titulo: "", detalhe: "", setor: "geral", prioridade: "media" });
  }
  async function excluir(id: string) {
    if (!window.confirm("Excluir esta melhoria da lista?")) return;
    setLista(l => l.filter(m => m.id !== id));
    await supabase.from("melhorias_roadmap").delete().eq("id", id);
  }

  const visiveis = useMemo(() => lista.filter(m => filtroSetor === "todos" || m.setor === filtroSetor), [lista, filtroSetor]);
  const setoresUsados = useMemo(() => Array.from(new Set(lista.map(m => m.setor))), [lista]);

  if (!admin) return <div className="p-8 text-sm text-gray-500">Esta página é exclusiva da administração.</div>;

  return (
    <div className="flex-1 overflow-auto p-6">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-3xl font-bold leading-none text-gray-900"><History className="h-7 w-7" /> Versões e melhorias</h1>
          <p className="mt-1 text-sm text-gray-500">Versão atual do sistema: <b className="text-gray-800">v{versaoAtual.numero}</b> · {versoes.length} versões registradas · {lista.filter(m => m.status !== "concluido").length} melhorias na fila</p>
        </div>
        <div className="btn-pilula-grupo">
          <button onClick={() => setAba("implantacao")} className={aba === "implantacao" ? "on" : ""}>🏗️ Grande implantação</button>
          <button onClick={() => setAba("melhorias")} className={aba === "melhorias" ? "on" : ""}>🚀 Próximas melhorias</button>
          <button onClick={() => setAba("versoes")} className={aba === "versoes" ? "on" : ""}>📜 Versões</button>
        </div>
      </div>

      {aba === "implantacao" && <GrandeImplantacao />}

      {aba === "versoes" && (
        <ol className="relative space-y-3 border-l border-gray-200 pl-5">
          {(verTodas ? versoes : versoes.slice(0, 25)).map((v, i) => (
            <li key={v.numero} className="relative">
              <span className={cn("absolute -left-[26px] top-1.5 h-2.5 w-2.5 rounded-full", i === 0 ? "bg-emerald-500 ring-4 ring-emerald-500/20" : "bg-gray-300")} />
              <div className="rounded-xl border border-gray-200 bg-white px-4 py-2.5 shadow-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-gray-900 px-2 py-0.5 text-xs font-bold text-white">v{v.numero}</span>
                  <span className="text-[11px] text-gray-400">{dt(v.data)}</span>
                  {i === 0 && <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-600">atual</span>}
                </div>
                <p className="mt-1 text-sm font-medium text-gray-800">{v.titulo.charAt(0).toUpperCase() + v.titulo.slice(1)}</p>
                {v.itens && <ul className="mt-1 list-disc pl-4 text-xs text-gray-600">{v.itens.map(t => <li key={t}>{t}</li>)}</ul>}
              </div>
            </li>
          ))}
          {!verTodas && versoes.length > 25 && <button onClick={() => setVerTodas(true)} className="ml-1 text-xs font-semibold text-violet-500 hover:underline">Ver as {versoes.length - 25} versões mais antigas</button>}
        </ol>
      )}

      {aba === "melhorias" && (
        <>
          {semTabela && <p className="mb-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">Para ativar a lista, rode uma vez o arquivo <code>supabase/migrations/20270117_melhorias_roadmap.sql</code> no Supabase (SQL Editor → New query → colar → Run).</p>}
          <div className="mb-3 flex flex-wrap items-center gap-1.5">
            {["todos", ...setoresUsados].map(s => (
              <button key={s} onClick={() => setFiltroSetor(s)} className={cn("rounded-full border px-3 py-1 text-xs font-medium capitalize", filtroSetor === s ? "border-violet-500 bg-violet-500/10 text-violet-500" : "border-gray-200 text-gray-500 hover:bg-gray-50")}>{s}</button>
            ))}
          </div>
          {carregando ? <Loader2 className="mx-auto my-10 h-5 w-5 animate-spin text-gray-300" /> : (
            <div className="grid gap-3 lg:grid-cols-4">
              {COLUNAS.map(col => {
                const itens = visiveis.filter(m => m.status === col.id);
                const Ic = col.icone;
                return (
                  <section key={col.id} className="rounded-2xl border border-gray-200 bg-white/60 p-2.5">
                    <h2 className={cn("mb-2 flex items-center gap-1.5 px-1 text-xs font-bold uppercase tracking-wide", col.cor)}><Ic className="h-3.5 w-3.5" />{col.label}<span className="ml-auto rounded-full bg-gray-100 px-2 text-[10px] text-gray-500">{itens.length}</span></h2>
                    <div className="space-y-2">
                      {itens.map(m => (
                        <article key={m.id} className="rounded-xl border border-gray-200 bg-white p-2.5 shadow-sm">
                          <button onClick={() => setAberta(aberta === m.id ? null : m.id)} className="flex w-full items-start gap-1 text-left">
                            <span className="flex-1 text-[13px] font-semibold leading-snug text-gray-800">{m.titulo}</span>
                            <ChevronDown className={cn("mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-gray-400 transition-transform", aberta === m.id && "rotate-180")} />
                          </button>
                          <div className="mt-1.5 flex flex-wrap items-center gap-1">
                            <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold", PRIO[m.prioridade])}>{m.prioridade}</span>
                            <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] capitalize text-gray-500">{m.setor}</span>
                            {m.versao_entregue && <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-600">v{m.versao_entregue}</span>}
                          </div>
                          {aberta === m.id && (
                            <div className="mt-2 space-y-2 border-t border-gray-100 pt-2">
                              {m.detalhe && <p className="text-xs leading-relaxed text-gray-600">{m.detalhe}</p>}
                              <div className="grid grid-cols-2 gap-1.5">
                                <select className="input-field !py-1 text-xs" value={m.status} onChange={e => atualizar(m.id, { status: e.target.value as Status, ...(e.target.value === "concluido" && !m.versao_entregue ? { versao_entregue: versaoAtual.numero } : {}) })}>
                                  {COLUNAS.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
                                </select>
                                <select className="input-field !py-1 text-xs" value={m.prioridade} onChange={e => atualizar(m.id, { prioridade: e.target.value as Prioridade })}>
                                  <option value="alta">Alta</option><option value="media">Média</option><option value="baixa">Baixa</option>
                                </select>
                              </div>
                              <button onClick={() => excluir(m.id)} className="flex items-center gap-1 text-[11px] text-red-500 hover:underline"><Trash2 className="h-3 w-3" />Excluir</button>
                            </div>
                          )}
                        </article>
                      ))}
                      {itens.length === 0 && <p className="px-1 py-3 text-center text-[11px] text-gray-400">Nada aqui.</p>}
                    </div>
                  </section>
                );
              })}
            </div>
          )}

          <div className="mt-4 rounded-2xl border border-dashed border-gray-300 bg-white/60 p-3">
            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-500">Nova melhoria</p>
            <div className="grid gap-2 md:grid-cols-[2fr_3fr_1fr_1fr_auto]">
              <input className="input-field text-sm" placeholder="Título" value={novo.titulo} onChange={e => setNovo(n => ({ ...n, titulo: e.target.value }))} />
              <input className="input-field text-sm" placeholder="Detalhe (opcional)" value={novo.detalhe} onChange={e => setNovo(n => ({ ...n, detalhe: e.target.value }))} />
              <select className="input-field text-sm" value={novo.setor} onChange={e => setNovo(n => ({ ...n, setor: e.target.value }))}>{SETORES.map(s => <option key={s} value={s}>{s}</option>)}</select>
              <select className="input-field text-sm" value={novo.prioridade} onChange={e => setNovo(n => ({ ...n, prioridade: e.target.value as Prioridade }))}><option value="alta">Alta</option><option value="media">Média</option><option value="baixa">Baixa</option></select>
              <button onClick={adicionar} disabled={!novo.titulo.trim() || semTabela} className="flex items-center justify-center gap-1 rounded-lg bg-violet-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-40"><Plus className="h-3.5 w-3.5" />Adicionar</button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
