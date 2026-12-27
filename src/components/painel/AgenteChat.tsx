import { useEffect, useRef, useState } from "react";
import { Bot, Loader2, Save, Send, User } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

type Msg = { role: "user" | "assistant"; content: string };

/** Chat com um agente especializado (edge function `agente-especialista`). */
export function AgenteChat({ agente, titulo, sugestoes, salvarParecer }: { agente: "contabilidade" | "juridico"; titulo: string; sugestoes: string[]; salvarParecer?: boolean }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [salvo, setSalvo] = useState<number | null>(null);
  const fim = useRef<HTMLDivElement>(null);
  useEffect(() => { fim.current?.scrollIntoView({ block: "end" }); }, [msgs, enviando]);

  async function enviar(t?: string) {
    const mensagem = (t ?? texto).trim();
    if (!mensagem || enviando) return;
    setErro(null); setTexto(""); setEnviando(true);
    const hist = msgs;
    setMsgs([...hist, { role: "user", content: mensagem }]);
    const { data, error } = await supabase.functions.invoke("agente-especialista", { body: { agente, mensagem, historico: hist } });
    setEnviando(false);
    const msgErro = error ? (error.message || "Falha ao falar com o agente.") : (data as { error?: string } | null)?.error;
    if (msgErro) { setErro(msgErro + " (a função agente-especialista foi publicada no Supabase?)"); return; }
    setMsgs(m => [...m, { role: "assistant", content: (data as { resposta: string }).resposta }]);
  }

  async function guardar(i: number) {
    const resp = msgs[i]; const pergunta = [...msgs.slice(0, i)].reverse().find(m => m.role === "user")?.content ?? "Parecer";
    const { error } = await supabase.from("agente_pareceres").insert({ agente, titulo: pergunta.slice(0, 90), conteudo: resp.content });
    if (error) setErro("Não consegui salvar o parecer: " + error.message); else setSalvo(i);
  }

  return (
    <section className="flex min-h-[420px] flex-col rounded-2xl border border-gray-200 bg-white">
      <div className="flex items-center gap-2 border-b border-gray-100 px-4 py-3">
        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700"><Bot className="h-4 w-4" /></span>
        <div><p className="text-sm font-bold text-gray-900">{titulo}</p><p className="text-[11px] text-gray-500">Usa os dados da empresa cadastrados nesta página. Não substitui o profissional responsável.</p></div>
      </div>
      <div className="flex-1 space-y-3 overflow-y-auto p-4" style={{ maxHeight: "60dvh" }}>
        {msgs.length === 0 && (
          <div className="space-y-2">
            <p className="text-xs text-gray-500">Comece por uma destas perguntas ou escreva a sua:</p>
            <div className="flex flex-wrap gap-2">{sugestoes.map(s => <button key={s} onClick={() => enviar(s)} className="rounded-full bg-gray-100 px-3 py-1.5 text-left text-xs font-medium text-gray-700 hover:bg-gray-200">{s}</button>)}</div>
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={cn("flex gap-2", m.role === "user" && "justify-end")}>
            {m.role === "assistant" && <Bot className="mt-1 h-4 w-4 shrink-0 text-emerald-600" />}
            <div className={cn("max-w-[92%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed", m.role === "user" ? "bg-[#1a6b2f] text-white" : "bg-gray-50 text-gray-800")}>
              {m.content}
              {m.role === "assistant" && salvarParecer && (
                <button onClick={() => guardar(i)} disabled={salvo === i} className="mt-2 flex items-center gap-1 text-[11px] font-semibold text-emerald-700 disabled:text-gray-400"><Save className="h-3 w-3" />{salvo === i ? "Parecer salvo — o Jurídico já enxerga" : "Salvar como parecer (o Jurídico passa a considerar)"}</button>
              )}
            </div>
            {m.role === "user" && <User className="mt-1 h-4 w-4 shrink-0 text-gray-400" />}
          </div>
        ))}
        {enviando && <p className="flex items-center gap-2 text-xs text-gray-500"><Loader2 className="h-4 w-4 animate-spin" />Analisando…</p>}
        {erro && <p className="rounded-lg bg-red-50 p-2 text-xs text-red-700">{erro}</p>}
        <div ref={fim} />
      </div>
      <form onSubmit={e => { e.preventDefault(); void enviar(); }} className="flex gap-2 border-t border-gray-100 p-3">
        <input value={texto} onChange={e => setTexto(e.target.value)} placeholder="Pergunte ao agente…" className="min-w-0 flex-1 rounded-xl border border-gray-200 px-3 py-2.5 text-base text-gray-900 md:text-sm" />
        <button disabled={enviando || !texto.trim()} className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#1a6b2f] text-white disabled:opacity-40"><Send className="h-4 w-4" /></button>
      </form>
    </section>
  );
}
