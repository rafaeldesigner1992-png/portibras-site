import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "@tanstack/react-router";
import { Bell, CheckCheck, LifeBuoy, MessageCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { horaLista, useConversas } from "@/portal/conversas";

type Aba = "todos" | "respostas" | "chamados";

// Sino de avisos: mostra o que a equipe respondeu (ou atualizou num chamado) e ainda não foi lido.
export function Sino() {
  const { lista, naoLidas, marcarTodas } = useConversas();
  const [aberto, setAberto] = useState(false);
  const [aba, setAba] = useState<Aba>("todos");
  const nav = useNavigate();

  useEffect(() => {
    if (!aberto) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setAberto(false); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [aberto]);

  const pend = lista.filter((c) => c.nao_lidas > 0);
  const respostas = pend.filter((c) => c.nao_lidas - c.nao_lidas_sistema > 0);
  const chamados = pend.filter((c) => c.nao_lidas_sistema > 0);
  const itens = aba === "todos" ? pend : aba === "respostas" ? respostas : chamados;
  const abas: [Aba, string, number][] = [["todos", "Todos", pend.length], ["respostas", "Respostas", respostas.length], ["chamados", "Chamados", chamados.length]];

  function abrir(id: string) {
    setAberto(false);
    nav({ to: "/portal/conversas", search: { c: id } });
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setAberto((v) => !v)}
        aria-label={naoLidas > 0 ? `Avisos: ${naoLidas} não lidos` : "Avisos"}
        aria-expanded={aberto}
        className="relative flex h-9 w-9 items-center justify-center rounded-full text-gray-600 transition hover:bg-gray-100 hover:text-gray-900"
      >
        <Bell className={cn("h-[18px] w-[18px]", naoLidas > 0 && "pt-sino")} />
        {naoLidas > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white dark:ring-[#0a110c]">
            {naoLidas > 9 ? "9+" : naoLidas}
          </span>
        )}
      </button>

      {aberto && createPortal(
        <>
          <div className="fixed inset-0 z-[60] bg-black/40 backdrop-blur-sm" onClick={() => setAberto(false)} />
          <div className="pt-pop fixed inset-x-3 top-[calc(env(safe-area-inset-top)+4.5rem)] z-[61] overflow-hidden rounded-3xl border border-white/10 bg-[#0b120d] text-white shadow-2xl md:inset-x-auto md:right-6 md:top-16 md:w-[24rem]">
            <div className="flex items-center justify-between px-5 pb-2 pt-4">
              <p className="text-base font-bold">Avisos</p>
              {pend.length > 0 && (
                <button type="button" onClick={() => void marcarTodas()} className="flex items-center gap-1 text-xs font-medium text-[#5eea8a] hover:underline">
                  <CheckCheck className="h-3.5 w-3.5" /> Marcar tudo como lido
                </button>
              )}
            </div>
            <div className="flex gap-1.5 px-4 pb-3">
              {abas.map(([k, rot, n]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setAba(k)}
                  className={cn("rounded-full px-3 py-1.5 text-xs font-semibold transition", aba === k ? "bg-white text-gray-900" : "bg-white/10 text-white/70 hover:bg-white/15")}
                >
                  {rot}{n > 0 && <span className={cn("ml-1.5", aba === k ? "text-[#1a6b2f]" : "text-[#5eea8a]")}>{n}</span>}
                </button>
              ))}
            </div>
            <div className="max-h-[22rem] overflow-y-auto border-t border-white/10">
              {itens.length === 0 ? (
                <div className="px-6 py-10 text-center">
                  <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-white/10"><CheckCheck className="h-5 w-5 text-[#5eea8a]" /></span>
                  <p className="text-sm font-semibold">Tudo em dia</p>
                  <p className="mt-1 text-xs text-white/60">Quando a equipe responder, o aviso aparece aqui.</p>
                </div>
              ) : (
                itens.map((c) => {
                  const sistema = c.nao_lidas_sistema > 0 && c.nao_lidas - c.nao_lidas_sistema === 0;
                  return (
                    <button key={c.id} type="button" onClick={() => abrir(c.id)} className="flex w-full items-start gap-3 border-b border-white/5 px-5 py-3.5 text-left transition hover:bg-white/5">
                      <span className={cn("mt-0.5 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full", sistema ? "bg-purple-500/25 text-purple-200" : "bg-[#1a6b2f]/40 text-[#5eea8a]")}>
                        {sistema ? <LifeBuoy className="h-4 w-4" /> : <MessageCircle className="h-4 w-4" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="truncate text-sm font-semibold">{c.assunto}</span>
                          {c.protocolo && <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-white/80">{c.protocolo}</span>}
                        </span>
                        <span className="mt-0.5 line-clamp-2 text-xs text-white/70">{c.ultimo_texto}</span>
                        <span className="mt-1 block text-[11px] text-white/40">{horaLista(c.ultimo_em)}</span>
                      </span>
                      <span className="mt-1 flex h-5 min-w-5 flex-shrink-0 items-center justify-center rounded-full bg-[#1a6b2f] px-1.5 text-[10px] font-bold">{c.nao_lidas}</span>
                    </button>
                  );
                })
              )}
            </div>
            <button type="button" onClick={() => { setAberto(false); nav({ to: "/portal/conversas", search: { c: undefined } }); }} className="w-full border-t border-white/10 px-5 py-3 text-center text-xs font-semibold text-[#5eea8a] hover:bg-white/5">
              Abrir todas as conversas
            </button>
          </div>
        </>,
        document.body,
      )}
    </div>
  );
}
