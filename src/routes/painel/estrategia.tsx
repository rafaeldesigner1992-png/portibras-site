import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Bot, CheckCircle2, ClipboardCheck, Loader2, Send, Trash2, Users } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/painel/estrategia")({ component: EstrategiaPage });

const AGENTES = [
  { id: "ceo", nome: "CEO", papel: "Diretrizes e arbitragem" },
  { id: "comercial", nome: "Comercial", papel: "Vendas, funil, propostas" },
  { id: "financeiro", nome: "Financeiro", papel: "Caixa, margem, custos" },
  { id: "logistico", nome: "Logístico", papel: "Roteiros, compras, campo" },
  { id: "marketing", nome: "Marketing", papel: "Leads, posicionamento" },
  { id: "contabilidade", nome: "Contabilidade", papel: "Tributos, folha, salários" },
  { id: "juridico", nome: "Jurídico", papel: "Trabalhista, contratos" },
] as const;
type AgId = typeof AGENTES[number]["id"];
const nomeDe = (id: string) => AGENTES.find(a => a.id === id)?.nome ?? id;
type Msg = { role: "user" | "assistant"; content: string; agente?: AgId; pergunta?: string };
type Decisao = { id: string; titulo: string; decisao: string; responsavel: string | null; prazo: string | null; status: "aberta" | "em_andamento" | "concluida" | "cancelada"; origem: string | null; criado_em: string };
const STATUS: Record<Decisao["status"], string> = { aberta: "Aberta", em_andamento: "Em andamento", concluida: "Concluída", cancelada: "Cancelada" };
const inp = "w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-base text-gray-900 md:text-sm";
const dataBr = (iso: string | null) => iso ? iso.slice(0, 10).split("-").reverse().join("/") : "";

async function chamar(agente: string, mensagem: string, historico: { role: string; content: string }[], extra?: string) {
  const { data, error } = await supabase.functions.invoke("agente-especialista", { body: { agente, mensagem, historico, extra } });
  const err = error ? (error.message || "Falha ao falar com o agente.") : (data as { error?: string } | null)?.error;
  if (err) throw new Error(err);
  return (data as { resposta: string }).resposta;
}

function EstrategiaPage() {
  const { usuario } = useAuth();
  const [aba, setAba] = useState<"conversa" | "decisoes">("conversa");
  const [modo, setModo] = useState<"mesa" | AgId>("mesa");
  const [convs, setConvs] = useState<Record<string, Msg[]>>({});
  const [participantes, setParticipantes] = useState<AgId[]>(["comercial", "financeiro", "logistico", "marketing", "contabilidade", "juridico"]);
  const [texto, setTexto] = useState("");
  const [rodando, setRodando] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [decisoes, setDecisoes] = useState<Decisao[]>([]);
  const [semTabela, setSemTabela] = useState(false);
  const [form, setForm] = useState<{ titulo: string; decisao: string; responsavel: string; prazo: string; origem: string } | null>(null);
  const fim = useRef<HTMLDivElement>(null);
  const msgs = convs[modo] ?? [];
  useEffect(() => { fim.current?.scrollIntoView({ block: "end" }); }, [msgs.length, rodando, modo]);

  const carregar = useCallback(async () => {
    const { data, error } = await supabase.from("estrategia_decisoes").select("*").order("criado_em", { ascending: false });
    if (error) { setSemTabela(true); return; }
    setSemTabela(false); setDecisoes((data ?? []) as Decisao[]);
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);
  if (usuario && usuario.perfil !== "admin") return null;

  const poe = (chave: string, novas: Msg[]) => setConvs(c => ({ ...c, [chave]: [...(c[chave] ?? []), ...novas] }));

  async function enviar() {
    const pergunta = texto.trim();
    if (!pergunta || rodando) return;
    setErro(null); setTexto("");
    const chave = modo;
    poe(chave, [{ role: "user", content: pergunta }]);
    try {
      if (modo === "mesa") {
        const lista = participantes.filter(p => p !== "ceo");
        setRodando(`Consultando ${lista.length} agentes…`);
        const resp = await Promise.all(lista.map(async id => {
          try { return { id, texto: await chamar(id, pergunta + "\n\n(Responda de forma enxuta: máximo 220 palavras, com a sua recomendação do ponto de vista da sua área e o principal risco.)", []) }; }
          catch (e) { return { id, texto: "⚠️ Não respondeu: " + (e as Error).message }; }
        }));
        poe(chave, resp.map(r => ({ role: "assistant" as const, content: r.texto, agente: r.id, pergunta })));
        setRodando("CEO sintetizando…");
        const extra = resp.map(r => `### ${nomeDe(r.id)}\n${r.texto}`).join("\n\n");
        const ceo = await chamar("ceo", pergunta, [], extra);
        poe(chave, [{ role: "assistant", content: ceo, agente: "ceo", pergunta }]);
      } else {
        setRodando(`${nomeDe(modo)} analisando…`);
        const hist = (convs[chave] ?? []).map(m => ({ role: m.role, content: m.content }));
        const r = await chamar(modo, pergunta, hist);
        poe(chave, [{ role: "assistant", content: r, agente: modo, pergunta }]);
      }
    } catch (e) { setErro((e as Error).message + " (a função agente-especialista foi republicada no Supabase?)"); }
    setRodando(null);
  }

  async function salvarDecisao() {
    if (!form || !form.titulo.trim() || !form.decisao.trim()) return;
    const { error } = await supabase.from("estrategia_decisoes").insert({ titulo: form.titulo.trim(), decisao: form.decisao.trim(), responsavel: form.responsavel.trim() || null, prazo: form.prazo || null, origem: form.origem || null });
    if (error) { setErro("Não consegui salvar a decisão: " + error.message); return; }
    setForm(null); void carregar(); setAba("decisoes");
  }
  async function mudarStatus(d: Decisao, status: Decisao["status"]) { await supabase.from("estrategia_decisoes").update({ status }).eq("id", d.id); void carregar(); }

  const abertas = decisoes.filter(d => d.status === "aberta" || d.status === "em_andamento").length;

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 sm:p-5">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700"><Users className="h-6 w-6" /></span>
        <div><h1 className="text-xl font-bold text-gray-900">Sala de Estratégia</h1><p className="text-sm text-gray-500">Discuta com os agentes, decida e registre o que será feito</p></div>
      </div>
      {semTabela && <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">Falta rodar o SQL <strong>20270106_estrategia.sql</strong> no Supabase (para registrar decisões).</p>}

      <div className="flex gap-1.5">
        {([["conversa", "Conversa"], ["decisoes", `Decisões (${abertas} abertas)`]] as const).map(([k, l]) => (
          <button key={k} onClick={() => setAba(k)} className={cn("rounded-full px-3.5 py-1.5 text-xs font-semibold", aba === k ? "bg-gray-900 text-white" : "bg-gray-100 text-gray-600")}>{l}</button>
        ))}
      </div>

      {aba === "conversa" && (
        <>
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            <button onClick={() => setModo("mesa")} className={cn("shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold", modo === "mesa" ? "bg-[#1a6b2f] text-white" : "bg-emerald-50 text-emerald-800")}>🗣️ Mesa redonda</button>
            {AGENTES.map(a => <button key={a.id} onClick={() => setModo(a.id)} className={cn("shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold", modo === a.id ? "bg-gray-900 text-white" : "bg-gray-100 text-gray-600")}>{a.nome}</button>)}
          </div>
          {modo === "mesa" ? (
            <div className="space-y-2 rounded-xl bg-gray-50 p-3">
              <p className="text-xs text-gray-600"><b>Mesa redonda:</b> sua pergunta vai para os agentes marcados; o CEO lê todas as respostas, aponta conflitos e dá a diretriz final.</p>
              <div className="flex flex-wrap gap-1.5">
                {AGENTES.filter(a => a.id !== "ceo").map(a => {
                  const on = participantes.includes(a.id);
                  return <button key={a.id} onClick={() => setParticipantes(on ? participantes.filter(p => p !== a.id) : [...participantes, a.id])} className={cn("rounded-full border px-3 py-1 text-xs font-medium", on ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-gray-200 bg-white text-gray-400 line-through")}>{a.nome}</button>;
                })}
              </div>
            </div>
          ) : <p className="text-xs text-gray-500">{AGENTES.find(a => a.id === modo)?.papel}. Conversa individual: ele lembra do que vocês falaram nesta sessão.</p>}

          <section className="flex flex-col rounded-2xl border border-gray-200 bg-white">
            <div className="space-y-3 overflow-y-auto p-4" style={{ minHeight: 280, maxHeight: "58dvh" }}>
              {msgs.length === 0 && <p className="text-sm text-gray-400">Ex.: “Devo contratar o primeiro técnico CLT agora ou continuar com terceiros?” · “Qual a prioridade de 2027 para chegar à meta de faturamento?”</p>}
              {msgs.map((m, i) => (
                <div key={i} className={cn("flex gap-2", m.role === "user" && "justify-end")}>
                  {m.role === "assistant" && <Bot className="mt-1 h-4 w-4 shrink-0 text-emerald-600" />}
                  <div className={cn("max-w-[94%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed", m.role === "user" ? "bg-[#1a6b2f] text-white" : m.agente === "ceo" ? "border border-emerald-200 bg-emerald-50 text-gray-800" : "bg-gray-50 text-gray-800")}>
                    {m.agente && <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-emerald-700">{nomeDe(m.agente)}</p>}
                    <p className="whitespace-pre-wrap">{m.content}</p>
                    {m.role === "assistant" && m.agente && !m.content.startsWith("⚠️") && (
                      <button onClick={() => setForm({ titulo: (m.pergunta ?? "").slice(0, 90), decisao: "", responsavel: "", prazo: "", origem: m.agente === "ceo" && modo === "mesa" ? "Mesa redonda (CEO)" : nomeDe(m.agente ?? "") })} className="mt-2 flex items-center gap-1 text-[11px] font-semibold text-emerald-700"><ClipboardCheck className="h-3.5 w-3.5" />Registrar decisão</button>
                    )}
                  </div>
                </div>
              ))}
              {rodando && <p className="flex items-center gap-2 text-xs text-gray-500"><Loader2 className="h-4 w-4 animate-spin" />{rodando}</p>}
              {erro && <p className="rounded-lg bg-red-50 p-2 text-xs text-red-700">{erro}</p>}
              <div ref={fim} />
            </div>
            <form onSubmit={e => { e.preventDefault(); void enviar(); }} className="flex gap-2 border-t border-gray-100 p-3">
              <input value={texto} onChange={e => setTexto(e.target.value)} placeholder={modo === "mesa" ? "Pergunte à mesa…" : `Pergunte ao agente ${nomeDe(modo)}…`} className="min-w-0 flex-1 rounded-xl border border-gray-200 px-3 py-2.5 text-base text-gray-900 md:text-sm" />
              <button disabled={!!rodando || !texto.trim()} className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#1a6b2f] text-white disabled:opacity-40"><Send className="h-4 w-4" /></button>
            </form>
          </section>
        </>
      )}

      {aba === "decisoes" && (
        <section className="space-y-2">
          <button onClick={() => setForm({ titulo: "", decisao: "", responsavel: "", prazo: "", origem: "Manual" })} className="rounded-lg bg-[#1a6b2f] px-3 py-2 text-xs font-bold text-white">+ Nova decisão</button>
          <p className="text-xs text-gray-500">Os agentes leem as decisões abertas e passam a respeitá-las nas próximas conversas.</p>
          {decisoes.length === 0 && <p className="rounded-xl bg-gray-50 p-4 text-sm text-gray-500">Nenhuma decisão registrada ainda.</p>}
          {decisoes.map(d => (
            <div key={d.id} className={cn("rounded-2xl border bg-white p-4", d.status === "cancelada" || d.status === "concluida" ? "border-gray-100 opacity-60" : "border-gray-200")}>
              <div className="flex items-start gap-2">
                <div className="mr-auto min-w-0"><p className="text-sm font-bold text-gray-900">{d.titulo}</p>
                  <p className="text-[11px] text-gray-400">{dataBr(d.criado_em)}{d.origem ? ` · ${d.origem}` : ""}{d.responsavel ? ` · ${d.responsavel}` : ""}{d.prazo ? ` · prazo ${dataBr(d.prazo)}` : ""}</p></div>
                <select value={d.status} onChange={e => mudarStatus(d, e.target.value as Decisao["status"])} className="rounded-lg border border-gray-200 bg-white px-2 py-1 text-xs text-gray-700">{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                <button onClick={async () => { if (window.confirm("Excluir esta decisão?")) { await supabase.from("estrategia_decisoes").delete().eq("id", d.id); void carregar(); } }} className="p-1 text-gray-400 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
              </div>
              <p className="mt-2 whitespace-pre-wrap text-sm text-gray-700">{d.decisao}</p>
              {d.status === "concluida" && <p className="mt-1 flex items-center gap-1 text-xs text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" />Concluída</p>}
            </div>
          ))}
        </section>
      )}

      {form && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4" onClick={() => setForm(null)}>
          <div className="max-h-[92dvh] w-full max-w-lg space-y-3 overflow-y-auto rounded-t-3xl bg-white p-5 sm:rounded-3xl" onClick={e => e.stopPropagation()}>
            <h2 className="text-lg font-bold text-gray-900">Registrar decisão</h2>
            <input className={inp} placeholder="Título" value={form.titulo} onChange={e => setForm({ ...form, titulo: e.target.value })} />
            <textarea rows={4} className={inp} placeholder="O que foi decidido (escreva com as suas palavras)" value={form.decisao} onChange={e => setForm({ ...form, decisao: e.target.value })} />
            <div className="grid grid-cols-2 gap-2">
              <input className={inp} placeholder="Responsável" value={form.responsavel} onChange={e => setForm({ ...form, responsavel: e.target.value })} />
              <input type="date" className={inp} value={form.prazo} onChange={e => setForm({ ...form, prazo: e.target.value })} />
            </div>
            <div className="flex gap-2">
              <button onClick={salvarDecisao} className="rounded-lg bg-[#1a6b2f] px-4 py-2 text-sm font-bold text-white">Salvar</button>
              <button onClick={() => setForm(null)} className="rounded-lg bg-gray-100 px-4 py-2 text-sm font-semibold text-gray-600">Cancelar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
