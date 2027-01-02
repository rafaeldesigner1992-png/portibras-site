import { useCallback, useEffect, useRef, useState } from "react";
import { Check, CheckCircle2, Circle, MessageCircle } from "lucide-react";
import { ponteCaixaCompartilhada } from "@/lib/portalPonte";
import { cn } from "@/lib/utils";

// ─── Sinal de conversa ativa nos cards ────────────────────────────────────────
// Vermelho = o cliente escreveu e a equipe ainda não respondeu. Laranja = conversa em atendimento.
export type Sinal = { nivel: "vermelho" | "laranja"; total: number };
type ConvCaixa = { id: string; cnpj: string | null; status: string; card_origem_id: string | null; atualizado_em: string };
const soDigitos = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "");

export function useSinaisConversa(ativo: boolean) {
  const [convs, setConvs] = useState<ConvCaixa[]>([]);
  const vivo = useRef(true);

  const recarregar = useCallback(async () => {
    const { data, error } = await ponteCaixaCompartilhada();
    if (!vivo.current || error) return; // não-admin ou portal fora do ar: simplesmente sem sinal
    setConvs(((data as ConvCaixa[]) ?? []).filter(c => c.status !== "encerrada"));
  }, []);

  useEffect(() => {
    vivo.current = true;
    if (!ativo) return;
    void recarregar();
    const t = setInterval(() => { if (document.visibilityState === "visible") void recarregar(); }, 60_000);
    return () => { vivo.current = false; clearInterval(t); };
  }, [ativo, recarregar]);

  /** Conversas ativas deste card: as ligadas a ele ou, se não ligadas a nenhum card, as do mesmo CNPJ. */
  const sinalDe = useCallback((pedidoId: string, cnpj?: string | null): Sinal | null => {
    const d = soDigitos(cnpj);
    const minhas = convs.filter(c => (c.card_origem_id ? c.card_origem_id === pedidoId : !!d && soDigitos(c.cnpj) === d));
    if (!minhas.length) return null;
    return { nivel: minhas.some(c => c.status === "aguardando") ? "vermelho" : "laranja", total: minhas.length };
  }, [convs]);

  return { sinalDe, recarregar };
}

export function SinalConversa({ sinal, className, grande }: { sinal: Sinal | null; className?: string; grande?: boolean }) {
  if (!sinal) return null;
  const vermelho = sinal.nivel === "vermelho";
  const texto = vermelho ? "Cliente aguardando resposta" : "Conversa em atendimento";
  return (
    <span title={texto}
      className={cn("relative inline-flex shrink-0 items-center gap-1 rounded-full font-bold text-white shadow-sm",
        grande ? "px-2.5 py-1 text-[11px]" : "px-1.5 py-0.5 text-[9px]", vermelho ? "bg-red-500" : "bg-orange-500", className)}>
      {vermelho && <span className="absolute inset-0 animate-ping rounded-full bg-red-500/50" />}
      <MessageCircle className={cn("relative", grande ? "h-3.5 w-3.5" : "h-2.5 w-2.5")} strokeWidth={2.6} />
      <span className="relative">{grande ? texto : vermelho ? "Responder" : "Conversa"}</span>
    </span>
  );
}

// ─── Pílula de progresso (como no cartão do kanban de referência) ─────────────
export function PilulaProgresso({ feitas, total, pct, className }: { feitas: number; total: number; pct: number; className?: string }) {
  const cor = pct >= 100 ? "bg-emerald-500" : pct >= 50 ? "bg-blue-500" : "bg-orange-400";
  return (
    <div className={cn("flex items-center gap-2 rounded-full border border-gray-200 bg-white px-2.5 py-1 text-[11px] text-gray-600", className)}>
      {pct >= 100 ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> : <Circle className="h-3.5 w-3.5 text-gray-300" />}
      <span className="whitespace-nowrap tabular-nums">{feitas} de {total}</span>
      <span className="h-1.5 min-w-8 flex-1 overflow-hidden rounded-full bg-gray-200"><span className={cn("block h-full rounded-full transition-all", cor)} style={{ width: `${pct}%` }} /></span>
      <span className="font-semibold tabular-nums text-gray-700">{pct}%</span>
    </div>
  );
}

// ─── Medidor de entrega do serviço ────────────────────────────────────────────
const corTique = (t: number) => {
  // laranja → amarelo → verde da marca
  const stops: [number, [number, number, number]][] = [[0, [249, 115, 22]], [0.5, [234, 179, 8]], [1, [26, 160, 70]]];
  const [a, b] = t <= 0.5 ? [stops[0], stops[1]] : [stops[1], stops[2]];
  const k = (t - a[0]) / (b[0] - a[0]);
  const c = a[1].map((v, i) => Math.round(v + (b[1][i] - v) * k));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
};

export function MedidorEntrega({ pct, feitas, total, rotulo, className }: { pct: number; feitas: number; total: number; rotulo?: string; className?: string }) {
  const N = 44, cx = 150, cy = 140, r1 = 96, r2 = 122;
  const acesos = Math.round((pct / 100) * N);
  const tiques = Array.from({ length: N }, (_, i) => {
    const t = i / (N - 1);
    const ang = Math.PI * (1 - t); // 180° → 0°
    const grande = i % 11 === 0 || i === N - 1;
    const ra = grande ? r1 - 6 : r1;
    return { x1: cx + ra * Math.cos(ang), y1: cy - ra * Math.sin(ang), x2: cx + r2 * Math.cos(ang), y2: cy - r2 * Math.sin(ang), on: i < acesos, cor: corTique(t), grande };
  });
  return (
    <div className={cn("relative mx-auto w-full max-w-[300px]", className)}>
      <svg viewBox="0 0 300 168" className="w-full">
        {tiques.map((t, i) => (
          <line key={i} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} strokeLinecap="round" strokeWidth={t.grande ? 4 : 3.2}
            className={t.on ? undefined : "gauge-tick-off"} stroke={t.on ? t.cor : undefined} />
        ))}
        <text x={36} y={160} textAnchor="middle" className="fill-gray-400 text-[11px]">0%</text>
        <text x={150} y={46} textAnchor="middle" className="fill-gray-400 text-[11px]" opacity=".0">50%</text>
        <text x={264} y={160} textAnchor="middle" className="fill-gray-400 text-[11px]">100%</text>
      </svg>
      <div className="pointer-events-none absolute inset-x-0 bottom-3 flex flex-col items-center">
        <p className="leading-none text-gray-900"><span className="text-5xl font-extrabold tabular-nums tracking-tight">{pct}</span><span className="ml-0.5 text-lg font-semibold text-gray-400">%</span></p>
        <p className="mt-1 text-[11px] font-medium uppercase tracking-wider text-gray-400">{rotulo ?? "da entrega"}</p>
        <p className="text-xs text-gray-500 tabular-nums">{feitas} de {total} etapas</p>
      </div>
    </div>
  );
}

// ─── Etapas: o que já foi feito e o que falta ─────────────────────────────────
export interface PassoEntrega {
  id: string; titulo: string; detalhe?: string;
  /** 0 a 1. 1 = feito */
  fracao: number;
  /** Aba do painel onde se resolve este passo */
  aba?: string;
  /** Subitens (ex.: as tarefas do serviço) */
  itens?: { texto: string; feito: boolean }[];
}

export function EtapasEntrega({ passos, onAbrir }: { passos: PassoEntrega[]; onAbrir?: (aba: string) => void }) {
  const proximo = passos.find(p => p.fracao < 1)?.id;
  return (
    <ol className="relative space-y-0.5">
      <span className="absolute bottom-3 left-[13px] top-3 w-px bg-gray-200" aria-hidden />
      {passos.map(p => {
        const feito = p.fracao >= 1;
        const parcial = !feito && p.fracao > 0;
        const ehProximo = p.id === proximo;
        return (
          <li key={p.id} className="relative">
            <button type="button" disabled={!p.aba || !onAbrir} onClick={() => p.aba && onAbrir?.(p.aba)}
              className={cn("flex w-full items-start gap-3 rounded-lg px-1 py-1.5 text-left transition-colors", p.aba && onAbrir && "hover:bg-gray-50")}>
              <span className={cn("relative z-10 mt-0.5 flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full border-2 bg-white",
                feito ? "border-emerald-500 bg-emerald-500 text-white" : parcial ? "border-blue-400 text-blue-500" : ehProximo ? "border-orange-400 text-orange-500" : "border-gray-300 text-gray-300")}>
                {feito ? <Check className="h-3.5 w-3.5" strokeWidth={3.5} /> : <span className="text-[10px] font-bold tabular-nums">{parcial ? Math.round(p.fracao * 100) : ""}</span>}
              </span>
              <span className="min-w-0 flex-1">
                <span className={cn("flex flex-wrap items-center gap-2 text-sm", feito ? "text-gray-500" : "font-medium text-gray-900")}>
                  <span className={feito ? "line-through decoration-gray-300" : ""}>{p.titulo}</span>
                  {ehProximo && <span className="rounded-full bg-orange-100 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-orange-700">Próximo</span>}
                </span>
                {p.detalhe && <span className="block text-xs text-gray-400">{p.detalhe}</span>}
              </span>
            </button>
            {p.itens && p.itens.length > 0 && !feito && (
              <ul className="mb-1 ml-[38px] space-y-0.5 border-l border-gray-100 pl-3">
                {p.itens.slice(0, 8).map((it, i) => (
                  <li key={i} className="flex items-start gap-1.5 text-xs">
                    {it.feito ? <Check className="mt-0.5 h-3 w-3 shrink-0 text-emerald-500" strokeWidth={3} /> : <Circle className="mt-0.5 h-3 w-3 shrink-0 text-gray-300" />}
                    <span className={it.feito ? "text-gray-400 line-through" : "text-gray-600"}>{it.texto}</span>
                  </li>
                ))}
                {p.itens.length > 8 && <li className="text-[11px] text-gray-400">+{p.itens.length - 8} na aba Tarefas</li>}
              </ul>
            )}
          </li>
        );
      })}
    </ol>
  );
}

// ─── Cor do card conforme o percentual de entrega ─────────────────────────────
// 0% = tom quente (laranja/vermelho) → 50% = âmbar → 100% = verde. Mudança sutil: só um véu no topo e na borda.
export function corDaEntrega(pct: number) {
  const t = Math.max(0, Math.min(100, pct)) / 100;
  const h = Math.round(14 + t * 136); // 14 (laranja-avermelhado) → 150 (verde)
  return {
    h,
    fundo: `radial-gradient(520px 300px at 85% -6%, hsla(${h},75%,48%,.20), transparent 70%), linear-gradient(180deg, hsla(${h},70%,42%,.13) 0%, hsla(${h},70%,42%,.05) 34%, transparent 62%)`,
    borda: `hsla(${h},60%,55%,.38)`,
    texto: `hsl(${h},70%,62%)`,
  };
}

// ─── Tile estilo bento (botão clicável com número grande) ─────────────────────
export function TileDado({ titulo, valor, sub, destaque, onClick, className }: { titulo: string; valor: string; sub?: string; destaque?: string; onClick?: () => void; className?: string }) {
  const Comp = onClick ? "button" : "div";
  return (
    <Comp type={onClick ? "button" : undefined} onClick={onClick}
      className={cn("flex flex-col justify-between rounded-3xl border border-gray-100 bg-gray-50 p-4 text-left transition-colors", onClick && "hover:border-gray-300 hover:bg-gray-100", className)}>
      <span className="text-[10px] font-semibold uppercase tracking-widest text-gray-400">{titulo}</span>
      <span className="mt-2 block">
        <span className="block text-xl font-extrabold leading-none tabular-nums text-gray-900" style={destaque ? { color: destaque } : undefined}>{valor}</span>
        {sub && <span className="mt-1 block text-[11px] text-gray-400">{sub}</span>}
      </span>
    </Comp>
  );
}
