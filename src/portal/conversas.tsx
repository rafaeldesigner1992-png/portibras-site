import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { MessageCircle, X } from "lucide-react";
import { portal } from "@/lib/portalClient";
import { useAuthPortal } from "@/portal/auth";
import { tocarAlerta } from "@/lib/somAlerta";

// Conversas do cliente com a equipe + avisos do sino.
// "Não lida" = mensagem da equipe (ou aviso do sistema) mais nova que a última leitura do cliente nessa conversa.
export type ConversaResumo = {
  id: string;
  assunto: string;
  status: "aguardando" | "em_atendimento" | "encerrada";
  evolucao: "chamado" | "solicitacao" | null;
  protocolo: string | null;
  criado_em: string;
  atualizado_em: string;
  ultimo_texto: string | null;
  ultimo_autor: "cliente" | "equipe" | "bot" | null;
  ultimo_em: string | null;
  nao_lidas: number;
  nao_lidas_sistema: number;
};

type Aviso = { id: string; titulo: string; texto: string };

type Valor = {
  lista: ConversaResumo[];
  naoLidas: number;
  carregando: boolean;
  recarregar: () => Promise<void>;
  marcarTodas: () => Promise<void>;
  /** A sala informa qual conversa está aberta, para não avisar do que o cliente já está vendo. */
  abrirSala: (id: string | null) => void;
};

const VAZIO: Valor = { lista: [], naoLidas: 0, carregando: false, recarregar: async () => {}, marcarTodas: async () => {}, abrirSala: () => {} };
const Ctx = createContext<Valor>(VAZIO);
export const useConversas = () => useContext(Ctx);

export function ConversasProvider({ children }: { children: React.ReactNode }) {
  const { session, aprovados } = useAuthPortal();
  const cnpj = aprovados[0]?.cnpj ?? null;
  const ativo = !!portal && !!session && !!cnpj;
  const nav = useNavigate();
  const [lista, setLista] = useState<ConversaResumo[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const salaAberta = useRef<string | null>(null);
  const anterior = useRef<Map<string, number> | null>(null);

  const recarregar = useCallback(async () => {
    if (!portal || !cnpj) return;
    const { data, error } = await portal.rpc("resumo_conversas", { p_cnpj: cnpj });
    if (error) { setCarregando(false); return; }
    const l = ((data as ConversaResumo[]) ?? []).map((c) => ({ ...c, nao_lidas: Number(c.nao_lidas), nao_lidas_sistema: Number(c.nao_lidas_sistema) }));
    if (anterior.current) {
      for (const c of l) {
        const antes = anterior.current.get(c.id) ?? 0;
        if (c.nao_lidas > antes && c.id !== salaAberta.current) {
          tocarAlerta("portal");
          setAviso({ id: c.id, titulo: c.protocolo ? `${c.assunto} · ${c.protocolo}` : c.assunto, texto: c.ultimo_texto ?? "" });
          break;
        }
      }
    }
    anterior.current = new Map(l.map((c) => [c.id, c.nao_lidas]));
    setLista(l);
    setCarregando(false);
  }, [cnpj]);

  useEffect(() => {
    if (!ativo) { setCarregando(false); return; }
    anterior.current = null;
    void recarregar();
    const t = setInterval(() => { if (document.visibilityState === "visible") void recarregar(); }, 20000);
    const vis = () => { if (document.visibilityState === "visible") void recarregar(); };
    document.addEventListener("visibilitychange", vis);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", vis); };
  }, [ativo, recarregar]);

  const naoLidas = useMemo(() => lista.reduce((n, c) => n + c.nao_lidas, 0), [lista]);

  // Número no título da aba e no ícone do app instalado
  useEffect(() => {
    const base = "Portal do Cliente · PORTIBRAS";
    document.title = naoLidas > 0 ? `(${naoLidas}) ${base}` : base;
    try {
      const n = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
      if (naoLidas > 0) void n.setAppBadge?.(naoLidas); else void n.clearAppBadge?.();
    } catch { /* sem suporte */ }
  }, [naoLidas]);

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 7000);
    return () => clearTimeout(t);
  }, [aviso]);

  const marcarTodas = useCallback(async () => {
    if (!portal) return;
    const pend = lista.filter((c) => c.nao_lidas > 0);
    await Promise.all(pend.map((c) => portal!.rpc("marcar_lida", { p_conversa: c.id })));
    await recarregar();
  }, [lista, recarregar]);

  const abrirSala = useCallback((id: string | null) => { salaAberta.current = id; }, []);

  const valor = useMemo<Valor>(() => ({ lista, naoLidas, carregando, recarregar, marcarTodas, abrirSala }), [lista, naoLidas, carregando, recarregar, marcarTodas, abrirSala]);

  return (
    <Ctx.Provider value={ativo ? valor : VAZIO}>
      {children}
      {aviso && (
        <div className="pt-pop fixed inset-x-3 top-3 z-[70] md:left-auto md:right-6 md:top-5 md:w-96">
          <button
            type="button"
            onClick={() => { const id = aviso.id; setAviso(null); nav({ to: "/portal/conversas", search: { c: id } }); }}
            className="flex w-full items-start gap-3 glass-dark relative rounded-2xl p-3.5 text-left text-white"
          >
            <span className="mt-0.5 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-[#1a6b2f]"><MessageCircle className="h-4 w-4" /></span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs font-semibold text-[#5eea8a]">Equipe Portibras respondeu</span>
              <span className="block truncate text-sm font-semibold">{aviso.titulo}</span>
              <span className="mt-0.5 line-clamp-2 text-xs text-white/70">{aviso.texto}</span>
            </span>
            <span role="button" aria-label="Fechar" onClick={(e) => { e.stopPropagation(); setAviso(null); }} className="rounded-full p-1 text-white/50 hover:bg-white/10 hover:text-white"><X className="h-4 w-4" /></span>
          </button>
        </div>
      )}
    </Ctx.Provider>
  );
}

export const horaSP = (d: string | Date) =>
  new Date(d).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

const chaveDia = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

export function rotuloDia(d: string | Date): string {
  const data = new Date(d);
  const k = chaveDia(data);
  if (k === chaveDia(new Date())) return "Hoje";
  if (k === chaveDia(new Date(Date.now() - 86400000))) return "Ontem";
  return data.toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric", timeZone: "America/Sao_Paulo" });
}

export const diaDe = (d: string | Date) => chaveDia(new Date(d));

/** Hora curta para a lista: hoje = 14:32, ontem = "Ontem", antes = 03/12 */
export function horaLista(d: string | null): string {
  if (!d) return "";
  const data = new Date(d);
  const k = chaveDia(data);
  if (k === chaveDia(new Date())) return horaSP(data);
  if (k === chaveDia(new Date(Date.now() - 86400000))) return "Ontem";
  return data.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" });
}

/** Equipe presente: segunda a sexta, 9h às 17h (horário de Brasília). */
export function equipeOnline(agora = new Date()): boolean {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", weekday: "short", hour: "numeric", hour12: false }).formatToParts(agora);
  const dia = p.find((x) => x.type === "weekday")?.value ?? "";
  const h = Number(p.find((x) => x.type === "hour")?.value ?? 0) % 24;
  return !["Sat", "Sun"].includes(dia) && h >= 9 && h < 17;
}
