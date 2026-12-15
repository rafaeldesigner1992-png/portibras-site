import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Clock, Loader2, Send, Sparkles } from "lucide-react";
import { portal } from "@/lib/portalClient";
import { avisarEquipe } from "@/portal/alerta";
import { usePortalDados } from "@/portal/dadosReais";
import { diaDe, equipeOnline, horaSP, rotuloDia, useConversas, type ConversaResumo } from "@/portal/conversas";
import { cn } from "@/lib/utils";
import { tocarAlerta } from "@/lib/somAlerta";

export type Sala = { chave: string; id: string | null; assunto: string };
type Msg = { id: number; autor: "cliente" | "equipe" | "bot"; texto: string; criado_em: string; sistema?: boolean };

const ATALHOS = [
  ["documentos", "Onde encontro meus documentos?"],
  ["visita", "Quero pedir uma visita"],
  ["problema", "Uma porta está com problema"],
  ["dados", "Quero atualizar meus dados"],
  ["humano", "Quero falar com a equipe"],
] as const;

const SUGESTOES: Record<string, string[]> = {
  "Conversa com a equipe": ["Olá! Preciso de ajuda.", "Quero falar sobre um serviço.", "Tenho uma dúvida."],
  "Pedido de visita": ["Gostaria de agendar uma visita técnica.", "Preciso de manutenção preventiva.", "Quero um orçamento."],
  "Problema em porta": ["A porta não fecha sozinha.", "A porta está emperrando.", "Preciso trocar uma porta."],
  "Financeiro": ["Preciso da segunda via de um boleto.", "Quero a nota fiscal de um serviço.", "Tenho dúvida sobre uma cobrança."],
  "Atualização de dados": ["Quero atualizar o e-mail de contato.", "Houve troca de síndico.", "Mudou o telefone do condomínio."],
};

export function SalaConversa({ sala, resumo, onVoltar, onCriada }: {
  sala: Sala; resumo?: ConversaResumo; onVoltar: () => void; onCriada: (id: string) => void;
}) {
  const dados = usePortalDados();
  const { recarregar, abrirSala } = useConversas();
  const [id, setId] = useState<string | null>(sala.id);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [carregando, setCarregando] = useState(!!sala.id);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [online, setOnline] = useState(equipeOnline());
  const fim = useRef<HTMLDivElement>(null);
  const campo = useRef<HTMLTextAreaElement>(null);
  const marcada = useRef(0);
  const vistaAte = useRef(0);
  const ultimoVisto = useRef(0);

  const assunto = resumo?.assunto ?? sala.assunto;
  const encerrada = resumo?.status === "encerrada";

  useEffect(() => {
    const t = setInterval(() => setOnline(equipeOnline()), 60000);
    return () => clearInterval(t);
  }, []);

  const carregar = useCallback(async () => {
    if (!portal || !id) return;
    const { data } = await portal.from("mensagens").select("id,autor,texto,criado_em,sistema").eq("conversa_id", id).order("id", { ascending: true });
    const l = (data as Msg[]) ?? [];
    const nova = l.some((x) => x.id > vistaAte.current && x.autor === "equipe");
    if (vistaAte.current > 0 && nova) tocarAlerta("portal");
    vistaAte.current = l.reduce((m, x) => (x.id > m ? x.id : m), 0);
    setMsgs(l);
    setCarregando(false);
    const maxEquipe = l.reduce((m, x) => (x.autor === "equipe" && x.id > m ? x.id : m), 0);
    if (maxEquipe > marcada.current) {
      marcada.current = maxEquipe;
      await portal.rpc("marcar_lida", { p_conversa: id });
      void recarregar();
    }
  }, [id, recarregar]);

  useEffect(() => {
    if (!id) return;
    abrirSala(id);
    return () => abrirSala(null);
  }, [id, abrirSala]);

  useEffect(() => {
    void carregar();
    const t = setInterval(() => { if (document.visibilityState === "visible") void carregar(); }, 5000);
    return () => clearInterval(t);
  }, [carregar]);

  useEffect(() => {
    const ultimo = msgs[msgs.length - 1]?.id ?? 0;
    if (ultimo !== ultimoVisto.current) {
      ultimoVisto.current = ultimo;
      setTimeout(() => fim.current?.scrollIntoView({ behavior: "smooth", block: "end" }), 60);
    }
  }, [msgs]);

  // campo de texto cresce com o conteúdo
  useEffect(() => {
    const el = campo.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [texto]);

  const msgErro = (e: { message?: string } | null) => {
    const m = String(e?.message ?? "");
    return m.includes("muitas") || m.includes("limite") ? "Muitas mensagens seguidas. Aguarde um pouco e tente de novo." : "Não foi possível enviar agora. Tente novamente.";
  };

  async function enviar() {
    const t = texto.trim();
    if (!t || !portal || enviando) return;
    setEnviando(true); setErro(null);
    if (!id) {
      if (!dados.cnpj) { setEnviando(false); setErro("Não foi possível identificar o seu condomínio."); return; }
      const { data, error } = await portal.rpc("iniciar_conversa", { p_cnpj: dados.cnpj, p_assunto: sala.assunto, p_texto: t });
      setEnviando(false);
      if (error || typeof data !== "string") { setErro(msgErro(error as { message?: string } | null)); return; }
      setTexto(""); setId(data); onCriada(data); avisarEquipe(); void recarregar();
      return;
    }
    const { error } = await portal.rpc("enviar_mensagem", { p_conversa: id, p_texto: t });
    setEnviando(false);
    if (error) { setErro(msgErro(error as { message?: string })); return; }
    setTexto(""); avisarEquipe(); await carregar(); void recarregar();
  }

  async function atalho(op: string) {
    if (!portal || !id) return;
    setErro(null);
    const { error } = await portal.rpc("bot_opcao", { p_conversa: id, p_opcao: op });
    if (error) { setErro(msgErro(error as { message?: string })); return; }
    if (op === "humano") avisarEquipe();
    await carregar(); void recarregar();
  }

  const teclado = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const fino = typeof window !== "undefined" && window.matchMedia?.("(pointer: fine)").matches;
    if (e.key === "Enter" && !e.shiftKey && fino) { e.preventDefault(); void enviar(); }
  };

  // Mensagens agrupadas por dia (Hoje / Ontem / data)
  const blocos = useMemo(() => {
    const out: ({ tipo: "dia"; rotulo: string; k: string } | { tipo: "msg"; m: Msg })[] = [];
    let atual = "";
    for (const m of msgs) {
      const d = diaDe(m.criado_em);
      if (d !== atual) { atual = d; out.push({ tipo: "dia", rotulo: rotuloDia(m.criado_em), k: d }); }
      out.push({ tipo: "msg", m });
    }
    return out;
  }, [msgs]);

  const ultimaBot = msgs.length > 0 && msgs[msgs.length - 1].autor === "bot";
  const nova = !id;

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Cabeçalho da sala */}
      <header className="flex items-center gap-3 border-b border-white/30 bg-white/40 px-3 py-3 backdrop-blur-2xl dark:border-white/10 dark:bg-white/5 pt-[max(0.75rem,env(safe-area-inset-top))] md:pt-3">
        <button type="button" onClick={onVoltar} aria-label="Voltar às conversas" className="rounded-full p-2 text-gray-600 hover:bg-gray-100 md:hidden">
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="relative flex-shrink-0">
          <img src="/icons/portal-icon-192.png" alt="" className="h-10 w-10 rounded-full" />
          <span className={cn("absolute bottom-0 right-0 h-3 w-3 rounded-full ring-2 ring-white dark:ring-[#0a110c]", online ? "bg-green-500" : "bg-gray-400")} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold text-gray-900">Equipe Portibras</p>
          <p className="truncate text-xs text-gray-500">
            <span className={online ? "font-medium text-green-600 dark:text-[#5eea8a]" : ""}>{online ? "Online agora" : "Fora do expediente"}</span> · {assunto}
          </p>
        </div>
        {resumo?.protocolo && (
          <span className="flex-shrink-0 rounded-full bg-[#1a6b2f]/15 px-2.5 py-1 text-[11px] font-bold text-[#1a6b2f] dark:text-[#5eea8a]">{resumo.protocolo}</span>
        )}
      </header>

      {!online && (
        <div className="flex items-center gap-2 bg-amber-400/15 px-4 py-1.5 text-[11px] text-amber-800 dark:text-amber-300">
          <Clock className="h-3.5 w-3.5 flex-shrink-0" />
          Equipe: segunda a sexta, das 9h às 17h. Nosso assistente responde agora e a equipe retorna no próximo dia útil.
        </div>
      )}

      {/* Mensagens */}
      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-4 md:px-6">
        {carregando && <p className="flex items-center justify-center gap-2 text-xs text-gray-500"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Carregando…</p>}

        {nova && (
          <div className="mx-auto mt-6 max-w-sm text-center">
            <img src="/icons/portal-icon-192.png" alt="" className="mx-auto h-16 w-16 rounded-2xl shadow-lg" />
            <p className="mt-4 text-base font-bold text-gray-900">Fale com a Portibras</p>
            <p className="mt-1 text-sm text-gray-500">Escreva sua mensagem. Respondemos aqui mesmo e você recebe um aviso no sino.</p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {(SUGESTOES[sala.assunto] ?? SUGESTOES["Conversa com a equipe"]).map((s) => (
                <button key={s} type="button" onClick={() => { setTexto(s); campo.current?.focus(); }}
                  className="rounded-full border border-[#1a6b2f]/30 bg-white px-3.5 py-2 text-xs font-medium text-[#1a6b2f] shadow-sm transition hover:bg-[#1a6b2f]/10 dark:bg-white/10 dark:text-[#5eea8a]">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="mx-auto max-w-2xl space-y-1.5">
          {blocos.map((b) =>
            b.tipo === "dia" ? (
              <div key={`d${b.k}`} className="flex justify-center py-2">
                <span className="rounded-full bg-white/90 px-3 py-1 text-[11px] font-medium text-gray-500 shadow-sm dark:bg-white/10">{b.rotulo}</span>
              </div>
            ) : b.m.sistema ? (
              <div key={b.m.id} className="pt-msg flex justify-center py-1.5">
                <p className="max-w-[88%] rounded-2xl bg-white px-4 py-2 text-center text-xs text-gray-600 shadow-sm ring-1 ring-[#1a6b2f]/20 dark:bg-white/10 dark:text-gray-300">
                  <Sparkles className="mr-1 inline h-3.5 w-3.5 text-[#1a6b2f] dark:text-[#5eea8a]" />{b.m.texto}
                </p>
              </div>
            ) : b.m.autor === "bot" ? (
              <div key={b.m.id} className="pt-msg flex justify-start">
                <div className="max-w-[85%] rounded-2xl rounded-bl-md border border-dashed border-gray-300 bg-white/70 px-3.5 py-2 text-sm text-gray-600 dark:border-white/20 dark:bg-white/5">
                  <p className="mb-0.5 text-[10px] font-bold uppercase tracking-wide text-gray-400">Resposta automática</p>
                  <p className="whitespace-pre-wrap break-words">{b.m.texto}</p>
                  <p className="mt-1 text-right text-[10px] text-gray-400">{horaSP(b.m.criado_em)}</p>
                </div>
              </div>
            ) : (
              <div key={b.m.id} className={cn("pt-msg flex", b.m.autor === "cliente" ? "justify-end" : "justify-start")}>
                <div className={cn("max-w-[85%] px-3.5 py-2 text-sm shadow-sm",
                  b.m.autor === "cliente"
                    ? "rounded-2xl rounded-br-md bg-gradient-to-br from-[#1f7a36] to-[#1a6b2f] text-white"
                    : "rounded-2xl rounded-bl-md glass relative text-gray-900")}>
                  {b.m.autor === "equipe" && <p className="mb-0.5 text-[10px] font-bold uppercase tracking-wide text-[#1a6b2f] dark:text-[#5eea8a]">Equipe Portibras</p>}
                  <p className="whitespace-pre-wrap break-words">{b.m.texto}</p>
                  <p className={cn("mt-1 text-right text-[10px]", b.m.autor === "cliente" ? "text-white/70" : "text-gray-400")}>{horaSP(b.m.criado_em)}</p>
                </div>
              </div>
            ),
          )}
          <div ref={fim} />
        </div>
      </div>

      {ultimaBot && (
        <div className="flex gap-2 overflow-x-auto border-t border-gray-200 bg-white px-3 py-2.5">
          {ATALHOS.map(([k, rot]) => (
            <button key={k} type="button" onClick={() => void atalho(k)}
              className="flex-shrink-0 rounded-full border border-[#1a6b2f]/40 px-3 py-1.5 text-xs font-medium text-[#1a6b2f] hover:bg-[#1a6b2f]/10 dark:text-[#5eea8a]">{rot}</button>
          ))}
        </div>
      )}

      {/* Campo de mensagem */}
      <div className="border-t border-white/30 bg-white/40 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2.5 backdrop-blur-2xl dark:border-white/10 dark:bg-white/5">
        {encerrada && <p className="mb-2 text-center text-[11px] text-gray-500">Este atendimento foi encerrado. Se escrever, ele é reaberto.</p>}
        {erro && <p className="mb-2 text-center text-xs text-red-500">{erro}</p>}
        <div className="mx-auto flex max-w-2xl items-end gap-2">
          <textarea
            ref={campo}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={teclado}
            rows={1}
            maxLength={4000}
            placeholder="Escreva sua mensagem"
            className="max-h-36 min-h-[44px] flex-1 resize-none glass rounded-3xl px-4 py-3 text-sm text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-[#1a6b2f]"
          />
          <button
            type="button"
            onClick={() => void enviar()}
            disabled={enviando || !texto.trim()}
            aria-label="Enviar"
            className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full bg-[#1a6b2f] text-white shadow-md transition hover:bg-[#218a3a] disabled:opacity-40"
          >
            {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </div>
  );
}
