import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Bell, MessageCircle } from "lucide-react";
import { enviarAvisosPendentes, ponte } from "@/lib/portalPonte";
import { cn } from "@/lib/utils";
import { tocarAlerta } from "@/lib/somAlerta";

type Conversa = { id: string; cliente_nome: string | null; cnpj: string; assunto?: string; status: string; protocolo?: string | null; ultima_msg: string | null; ultimo_autor: string | null; atualizado_em: string };

const hora = (d: string) => {
  const dt = new Date(d); const hoje = new Date();
  return dt.toDateString() === hoje.toDateString()
    ? dt.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
    : dt.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
};

// Faixa fixa no alto de todas as telas do sistema interno: avisa quando há cliente falando com a equipe.
export function TopoPainel() {
  const nav = useNavigate();
  const [lista, setLista] = useState<Conversa[]>([]);
  const [permitido, setPermitido] = useState(true);
  const [aberto, setAberto] = useState(false);
  const antes = useRef<number | null>(null);
  const [novo, setNovo] = useState(false);

  const carregar = useCallback(async () => {
    const { data, error, status } = await ponte("caixa");
    if (error) { if (status === 403 || status === 503) setPermitido(false); return; }
    const l = ((data as Conversa[]) ?? []).filter((c) => c.status === "aguardando");
    setLista(l);
    if (antes.current !== null && l.length > antes.current) { setNovo(true); tocarAlerta("equipe"); setTimeout(() => setNovo(false), 6000); }
    antes.current = l.length;
    if (l.length > 0) enviarAvisosPendentes();
  }, []);

  useEffect(() => {
    void carregar();
    const t = setInterval(() => { if (document.visibilityState === "visible") void carregar(); }, 30000);
    const vis = () => { if (document.visibilityState === "visible") void carregar(); };
    document.addEventListener("visibilitychange", vis);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", vis); };
  }, [carregar]);

  // Mantém o cadastro dos clientes no portal igual ao da Base de Clientes: ao abrir e a cada 10 min.
  useEffect(() => {
    if (!permitido) return;
    const sinc = () => { if (document.visibilityState === "visible") void ponte("sincronizar"); };
    const t0 = setTimeout(sinc, 4000);
    const t = setInterval(sinc, 10 * 60 * 1000);
    return () => { clearTimeout(t0); clearInterval(t); };
  }, [permitido]);

  // número no título da aba
  useEffect(() => {
    const base = document.title.replace(/^\(\d+\)\s/, "");
    document.title = lista.length > 0 ? `(${lista.length}) ${base}` : base;
    return () => { document.title = base; };
  }, [lista.length]);

  if (!permitido) return null;
  const n = lista.length;

  function abrirConversas() {
    setAberto(false);
    nav({ to: "/painel/portal", search: { aba: "conversas" } });
  }

  return (
    <div className="relative z-40 flex h-10 flex-shrink-0 items-center justify-end gap-3 border-b border-white/10 bg-black/30 px-3 backdrop-blur-xl md:px-5">
      {n > 0 && (
        <button type="button" onClick={abrirConversas}
          className={cn("flex min-w-0 items-center gap-2 rounded-full bg-amber-400/15 px-3 py-1 text-xs font-semibold text-amber-300", novo && "animate-pulse")}>
          <span className="relative flex h-2 w-2 flex-shrink-0"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-75" /><span className="relative inline-flex h-2 w-2 rounded-full bg-amber-400" /></span>
          <span className="truncate">{n === 1 ? "1 cliente aguardando atendimento" : `${n} clientes aguardando atendimento`}</span>
        </button>
      )}
      <button type="button" onClick={() => setAberto((v) => !v)} aria-label={n ? `${n} clientes aguardando` : "Avisos de clientes"} aria-expanded={aberto}
        className="relative flex h-8 w-8 items-center justify-center rounded-full text-gray-600 transition hover:bg-white/10">
        <Bell className={cn("h-[18px] w-[18px]", n > 0 && "text-amber-300")} />
        {n > 0 && <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">{n > 9 ? "9+" : n}</span>}
      </button>

      {aberto && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setAberto(false)} />
          <div className="absolute right-2 top-11 z-50 w-[min(24rem,calc(100vw-1rem))] overflow-hidden rounded-2xl border border-white/10 bg-[#101612]/95 text-white shadow-2xl backdrop-blur-xl">
            <p className="px-4 pb-2 pt-3 text-sm font-bold">Clientes falando conosco</p>
            <div className="max-h-[22rem] overflow-y-auto border-t border-white/10">
              {n === 0 ? (
                <p className="px-5 py-8 text-center text-sm text-white/60">Nenhum cliente aguardando. Tudo em dia.</p>
              ) : lista.map((c) => (
                <button key={c.id} type="button" onClick={abrirConversas} className="flex w-full items-start gap-3 border-b border-white/5 px-4 py-3 text-left hover:bg-white/5">
                  <span className="mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-amber-400/20 text-amber-300"><MessageCircle className="h-4 w-4" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-sm font-semibold">{c.cliente_nome ?? c.cnpj}</span>
                      <span className="flex-shrink-0 text-[11px] text-white/40">{hora(c.atualizado_em)}</span>
                    </span>
                    {c.assunto && c.assunto !== "Conversa com a equipe" && <span className="block text-[11px] font-medium text-[#5eea8a]">{c.assunto}</span>}
                    <span className="mt-0.5 line-clamp-2 text-xs text-white/65">{c.ultimo_autor === "bot" ? "Bot: " : ""}{c.ultima_msg}</span>
                  </span>
                </button>
              ))}
            </div>
            <button type="button" onClick={abrirConversas} className="w-full border-t border-white/10 px-4 py-2.5 text-center text-xs font-semibold text-[#5eea8a] hover:bg-white/5">Abrir Conversas do portal</button>
          </div>
        </>
      )}
    </div>
  );
}
