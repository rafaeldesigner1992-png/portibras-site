import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, Loader2, Send, RotateCcw, LifeBuoy, ClipboardList } from "lucide-react";
import { cn } from "@/lib/utils";
import { tocarAlerta } from "@/lib/somAlerta";
import { ponte } from "@/lib/portalPonte";

type Msg = { id: number; autor: "cliente" | "equipe" | "bot"; texto: string; criado_em: string; sistema?: boolean };
const hora = (d: string) => new Date(d).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

// Conversa do chat do portal (cliente x equipe). Usada na aba Conversas e dentro do card da logística.
export function ConversaPainel({ id, status, evolucao, protocolo, onMudou }: { id: string; status: string; evolucao?: string | null; protocolo?: string | null; onMudou?: () => void }) {
  const [prot, setProt] = useState<string | null>(protocolo ?? null);
  const [evo, setEvo] = useState<string | null>(evolucao ?? null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [st, setSt] = useState(status);
  const fim = useRef<HTMLDivElement>(null);
  const ultimo = useRef(0);

  const ultimaVista = useRef(0);
  const carregar = useCallback(async () => {
    const { data, error } = await ponte("mensagens", { id });
    if (!error) {
      const l = (data as Msg[]) ?? [];
      const maior = l.reduce((m, x) => (x.id > m ? x.id : m), 0);
      const novaDoCliente = l.some((x) => x.id > ultimaVista.current && x.autor === "cliente");
      if (ultimaVista.current > 0 && novaDoCliente) tocarAlerta("equipe");
      ultimaVista.current = maior;
      setMsgs(l);
      if (l.length && l[l.length - 1].id !== ultimo.current) {
        ultimo.current = l[l.length - 1].id;
        setTimeout(() => fim.current?.scrollIntoView({ behavior: "smooth", block: "end" }), 50);
      }
    }
    setCarregando(false);
  }, [id]);

  useEffect(() => {
    void carregar();
    const t = setInterval(() => { if (document.visibilityState === "visible") void carregar(); }, 6000);
    return () => clearInterval(t);
  }, [carregar]);
  useEffect(() => setSt(status), [status]);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    const t = texto.trim();
    if (!t) return;
    setEnviando(true); setErro(null);
    const { error } = await ponte("responder", { id, texto: t });
    setEnviando(false);
    if (error) { setErro(String((error as { message?: string }).message ?? "Falha ao enviar")); return; }
    setTexto(""); setSt("em_atendimento");
    await carregar(); onMudou?.();
  }

  async function evoluir(tipo: "chamado" | "solicitacao") {
    const rot = tipo === "chamado" ? "chamado" : "solicitação";
    if (!window.confirm(`Transformar esta conversa em ${rot}?\n\nO cliente recebe o protocolo na própria conversa e passa a acompanhar em Chamados.`)) return;
    setErro(null);
    const { data, error } = await ponte("evoluir", { id, tipo });
    if (error) { setErro(String((error as { message?: string }).message ?? "Falha")); return; }
    setProt((data as { protocolo: string }).protocolo); setEvo(tipo); setSt("em_atendimento");
    await carregar(); onMudou?.();
  }

  async function mudarStatus(novo: "encerrada" | "aguardando") {
    const { error } = await ponte("status_conversa", { id, status: novo });
    if (error) { setErro(String((error as { message?: string }).message ?? "Falha")); return; }
    setSt(novo); onMudou?.();
  }

  return (
    <div className="flex flex-col rounded-xl border border-gray-100 bg-gray-50">
      <div className="max-h-[340px] min-h-[120px] space-y-2 overflow-y-auto p-3">
        {carregando && <p className="flex items-center gap-2 text-xs text-gray-500"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Carregando…</p>}
        {msgs.map((m) => m.sistema ? (
          <p key={m.id} className="mx-auto max-w-[90%] rounded-full bg-white px-3 py-1 text-center text-[11px] text-gray-500 shadow-sm">{m.texto}</p>
        ) : (
          <div key={m.id} className={cn("flex", m.autor === "equipe" ? "justify-end" : "justify-start")}>
            <div className={cn("max-w-[85%] rounded-2xl px-3 py-2 text-sm",
              m.autor === "equipe" ? "bg-[#1a6b2f] text-white" : m.autor === "bot" ? "border border-dashed border-gray-300 bg-white text-gray-500" : "bg-white text-gray-900 shadow-sm")}>
              {m.autor === "bot" && <p className="mb-0.5 text-[10px] font-bold uppercase tracking-wide">Resposta automática</p>}
              <p className="whitespace-pre-wrap break-words">{m.texto}</p>
              <p className={cn("mt-1 text-[10px]", m.autor === "equipe" ? "text-white/70" : "text-gray-400")}>{m.autor === "cliente" ? "Cliente" : m.autor === "equipe" ? "Equipe" : "Bot"} · {hora(m.criado_em)}</p>
            </div>
          </div>
        ))}
        <div ref={fim} />
      </div>
      <form onSubmit={enviar} className="flex flex-col gap-2 border-t border-gray-100 bg-white p-3">
        <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={2} maxLength={4000} placeholder="Responder ao cliente…"
          onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void enviar(e as unknown as React.FormEvent); } }}
          className="w-full resize-none rounded-xl border border-gray-200 px-3 py-2 text-sm outline-none focus:border-[#1a6b2f]" />
        <div className="flex flex-wrap items-center gap-2">
          <button disabled={enviando || !texto.trim()} className="flex items-center gap-1.5 rounded-xl bg-[#1a6b2f] px-4 py-2 text-sm font-bold text-white hover:opacity-90 disabled:opacity-50">
            <Send className="h-4 w-4" /> {enviando ? "Enviando…" : "Enviar"}
          </button>
          {st !== "encerrada"
            ? <button type="button" onClick={() => mudarStatus("encerrada")} className="flex items-center gap-1.5 rounded-xl border border-gray-200 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"><CheckCircle2 className="h-4 w-4" /> Encerrar</button>
            : <button type="button" onClick={() => mudarStatus("aguardando")} className="flex items-center gap-1.5 rounded-xl border border-gray-200 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"><RotateCcw className="h-4 w-4" /> Reabrir</button>}
          {prot
            ? <span className="rounded-full bg-green-100 px-2.5 py-1 text-xs font-bold text-green-800">{evo === "chamado" ? "Chamado" : "Solicitação"} {prot}</span>
            : <>
                <button type="button" onClick={() => evoluir("chamado")} className="flex items-center gap-1.5 rounded-xl border border-gray-200 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"><LifeBuoy className="h-4 w-4" /> Virar chamado</button>
                <button type="button" onClick={() => evoluir("solicitacao")} className="flex items-center gap-1.5 rounded-xl border border-gray-200 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"><ClipboardList className="h-4 w-4" /> Virar solicitação</button>
              </>}
          <span className="ml-auto text-xs capitalize text-gray-500">{st.replace("_", " ")}</span>
        </div>
        {erro && <p className="text-xs text-red-600">{erro}</p>}
      </form>
    </div>
  );
}
