import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Clock, Loader2, Send } from "lucide-react";
import { portal } from "@/lib/portalClient";
import { avisarEquipe } from "@/portal/alerta";
import { cn } from "@/lib/utils";

type Msg = { id: number; autor: "cliente" | "equipe" | "bot"; texto: string; criado_em: string };

const ATALHOS = [
  ["documentos", "Onde encontro meus documentos?"],
  ["visita", "Quero pedir uma visita"],
  ["problema", "Uma porta está com problema"],
  ["dados", "Quero atualizar meus dados"],
  ["humano", "Quero falar com a equipe"],
] as const;

const hora = (d: string) => new Date(d).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export function ChatCliente({ id, titulo, onVoltar, onMudou }: { id: string; titulo: string; onVoltar: () => void; onMudou: () => void }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const fim = useRef<HTMLDivElement>(null);
  const ultimo = useRef(0);

  const carregar = useCallback(async () => {
    if (!portal) return;
    const { data } = await portal.from("mensagens").select("id,autor,texto,criado_em").eq("conversa_id", id).order("id", { ascending: true });
    const l = (data as Msg[]) ?? [];
    setMsgs(l);
    if (l.length && l[l.length - 1].id !== ultimo.current) {
      ultimo.current = l[l.length - 1].id;
      setTimeout(() => fim.current?.scrollIntoView({ behavior: "smooth", block: "end" }), 50);
    }
    setCarregando(false);
  }, [id]);

  useEffect(() => {
    void carregar();
    const t = setInterval(() => { if (document.visibilityState === "visible") void carregar(); }, 5000);
    return () => clearInterval(t);
  }, [carregar]);

  const msgErro = (e: { message?: string } | null) =>
    String(e?.message ?? "").includes("muitas") ? "Muitas mensagens seguidas. Aguarde um pouco e tente de novo." : "Não foi possível enviar agora. Tente novamente.";

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    const t = texto.trim();
    if (!t || !portal) return;
    setEnviando(true); setErro(null);
    const { error } = await portal.rpc("enviar_mensagem", { p_conversa: id, p_texto: t });
    setEnviando(false);
    if (error) { setErro(msgErro(error as { message?: string })); return; }
    setTexto(""); avisarEquipe(); await carregar(); onMudou();
  }

  async function atalho(op: string) {
    if (!portal) return;
    setErro(null);
    const { error } = await portal.rpc("bot_opcao", { p_conversa: id, p_opcao: op });
    if (error) { setErro(msgErro(error as { message?: string })); return; }
    if (op === "humano") avisarEquipe();
    await carregar(); onMudou();
  }

  const temBot = msgs.some((m) => m.autor === "bot");

  return (
    <div className="flex flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white">
      <div className="flex items-center gap-3 border-b border-gray-100 px-4 py-3">
        <button onClick={onVoltar} aria-label="Voltar" className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100"><ArrowLeft className="h-4 w-4" /></button>
        <p className="min-w-0 flex-1 truncate text-sm font-semibold text-gray-900">{titulo}</p>
      </div>
      <div className="flex items-center gap-2 bg-gray-50 px-4 py-1.5 text-xs text-gray-500">
        <Clock className="h-3.5 w-3.5" /> Atendimento da equipe: segunda a sexta, das 9h às 17h.
      </div>
      <div className="h-[48vh] min-h-[260px] space-y-2 overflow-y-auto p-4">
        {carregando && <p className="flex items-center gap-2 text-xs text-gray-500"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Carregando…</p>}
        {msgs.map((m) => (
          <div key={m.id} className={cn("flex", m.autor === "cliente" ? "justify-end" : "justify-start")}>
            <div className={cn("max-w-[85%] rounded-2xl px-3.5 py-2 text-sm",
              m.autor === "cliente" ? "bg-[#1a6b2f] text-white" : m.autor === "bot" ? "border border-dashed border-gray-300 bg-gray-50 text-gray-600" : "bg-gray-100 text-gray-900")}>
              {m.autor === "bot" && <p className="mb-0.5 text-[10px] font-bold uppercase tracking-wide">Resposta automática</p>}
              {m.autor === "equipe" && <p className="mb-0.5 text-[10px] font-bold uppercase tracking-wide text-[#1a6b2f]">Equipe Portibras</p>}
              <p className="whitespace-pre-wrap break-words">{m.texto}</p>
              <p className={cn("mt-1 text-[10px]", m.autor === "cliente" ? "text-white/70" : "text-gray-400")}>{hora(m.criado_em)}</p>
            </div>
          </div>
        ))}
        <div ref={fim} />
      </div>
      {temBot && (
        <div className="flex flex-wrap gap-2 border-t border-gray-100 px-4 py-3">
          {ATALHOS.map(([k, rot]) => (
            <button key={k} onClick={() => atalho(k)} className="rounded-full border border-[#1a6b2f]/40 px-3 py-1.5 text-xs font-medium text-[#1a6b2f] hover:bg-[#1a6b2f]/10">{rot}</button>
          ))}
        </div>
      )}
      <form onSubmit={enviar} className="flex items-end gap-2 border-t border-gray-100 p-3">
        <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={2} maxLength={4000} placeholder="Escreva sua mensagem…"
          className="input-field min-h-0 flex-1 resize-none" />
        <button disabled={enviando || !texto.trim()} aria-label="Enviar"
          className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-[#1a6b2f] text-white hover:bg-[#218a3a] disabled:opacity-50"><Send className="h-4 w-4" /></button>
      </form>
      {erro && <p className="px-4 pb-3 text-xs text-red-500">{erro}</p>}
    </div>
  );
}
