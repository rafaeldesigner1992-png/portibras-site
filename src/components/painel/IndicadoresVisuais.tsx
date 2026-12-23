import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Eye, EyeOff, Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const MESES_CURTO = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];

/** Cartão escuro com brilho laranja, o visual de todos os indicadores. */
export function Escuro({ children, className, brilho = "laranja" }: { children: ReactNode; className?: string; brilho?: "laranja" | "verde" | "roxo" | "nenhum" }) {
  const cor = brilho === "verde" ? "bg-emerald-500/25" : brilho === "roxo" ? "bg-violet-500/25" : "bg-orange-500/30";
  return (
    <div className={cn("relative overflow-hidden rounded-3xl bg-[#0d0d11] p-5 text-white shadow-xl ring-1 ring-white/5", className)}>
      {brilho !== "nenhum" && <div className={cn("pointer-events-none absolute -top-24 left-1/2 h-52 w-80 -translate-x-1/2 rounded-full blur-3xl", cor)} />}
      <div className="relative">{children}</div>
    </div>
  );
}

// ── Anel de meta ─────────────────────────────────────────────────────────────
const CORES_ANEL = ["#e9e6ff", "#f0a6dc", "#a78bfa", "#fb923c", "#8b5cf6"];

export function Anel({ pct, rotulo, cor, sub }: { pct: number | null; rotulo: string; cor: string; sub?: string }) {
  const r = 38, c = 2 * Math.PI * r;
  const v = pct === null ? 0 : Math.min(Math.max(pct, 0), 100);
  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="relative h-24 w-24">
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
          <circle cx="50" cy="50" r={r} fill="none" stroke="rgba(255,255,255,0.09)" strokeWidth="9" />
          <circle cx="50" cy="50" r={r} fill="none" stroke={cor} strokeWidth="9" strokeLinecap="round" strokeDasharray={`${(v / 100) * c} ${c}`} style={{ transition: "stroke-dasharray .6s ease" }} />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="text-[17px] font-bold tabular-nums leading-none" style={{ color: cor }}>
            {pct === null ? "—" : pct.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}<span className="text-[10px] font-semibold opacity-80">%</span>
          </span>
        </div>
      </div>
      <span className="text-sm font-semibold" style={{ color: cor }}>{rotulo}</span>
      {sub && <span className="text-center text-[10.5px] leading-tight text-white/45">{sub}</span>}
    </div>
  );
}

export type Meta = { chave: string; rotulo: string; meta: number; feito: number; pct: number | null };

export function MetasAneis({ metas, oculto, origem, ano }: { metas: Meta[]; oculto: boolean; origem?: "planejamento" | "custos"; ano?: number }) {
  const v = (n: number) => (oculto ? "R$ ••••" : brl(n));
  return (
    <Escuro brilho="roxo">
      <div className="mb-4 flex items-center justify-between">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-white/50">Metas de faturamento</p>
        <p className="text-[11px] text-white/35">notas emitidas ÷ {origem === "planejamento" ? `meta do planejamento ${ano ?? ""}` : "meta pelos custos (sem planejamento do ano)"}</p>
      </div>
      <div className="grid grid-cols-2 gap-x-2 gap-y-5 sm:grid-cols-3 lg:grid-cols-5">
        {metas.map((m, i) => (
          <Anel key={m.chave} pct={m.pct} rotulo={m.rotulo} cor={CORES_ANEL[i % CORES_ANEL.length]} sub={`${v(m.feito)} de ${v(m.meta)}`} />
        ))}
      </div>
    </Escuro>
  );
}

// ── Saldo em conta: gráfico de área, 7D / 30D / 90D e conversão para dólar ──────
type Cambio = { taxa: number; em: string } | null;

export function useCambio() {
  const [cambio, setCambio] = useState<Cambio>(null);
  const [falhou, setFalhou] = useState(false);
  useEffect(() => {
    let vivo = true;
    (async () => {
      const fontes: [string, (j: any) => number][] = [
        ["https://economia.awesomeapi.com.br/last/USD-BRL", (j) => Number(j?.USDBRL?.bid)],
        ["https://api.frankfurter.app/latest?from=USD&to=BRL", (j) => Number(j?.rates?.BRL)],
      ];
      for (const [url, ler] of fontes) {
        try {
          const r = await fetch(url);
          if (!r.ok) continue;
          const t = ler(await r.json());
          if (t > 0 && vivo) { setCambio({ taxa: t, em: new Date().toISOString() }); return; }
        } catch { /* tenta a próxima fonte */ }
      }
      if (vivo) setFalhou(true);
    })();
    return () => { vivo = false; };
  }, []);
  return { cambio, falhou };
}

const fmtMoeda = (n: number, moeda: "BRL" | "USD") => n.toLocaleString(moeda === "BRL" ? "pt-BR" : "en-US", { style: "currency", currency: moeda });

export function SaldoCard({ saldo, serie, oculto, setOculto }: { saldo: number; serie: { dia: string; saldo: number }[]; oculto: boolean; setOculto: (v: boolean) => void }) {
  const { cambio, falhou } = useCambio();
  const [moeda, setMoeda] = useState<"BRL" | "USD">("BRL");
  const [aberto, setAberto] = useState(false);
  const [dias, setDias] = useState<7 | 30 | 90>(30);
  const fator = moeda === "USD" && cambio ? 1 / cambio.taxa : 1;
  const usd = moeda === "USD" && !!cambio;
  const m: "BRL" | "USD" = usd ? "USD" : "BRL";
  const fatia = serie.slice(-(dias + 1));
  const ini = fatia[0]?.saldo ?? saldo, fim = fatia[fatia.length - 1]?.saldo ?? saldo;
  const delta = fim - ini;
  const deltaPct = ini !== 0 ? (delta / Math.abs(ini)) * 100 : null;
  const sobe = delta >= 0;
  const cor = sobe ? "#34d399" : "#f87171";
  const W = 320, H = 110;
  const valores = fatia.map((p) => p.saldo);
  const lo = Math.min(...valores), hi = Math.max(...valores);
  const pad = (hi - lo) * 0.12 || 1;
  const x = (i: number) => (i / Math.max(fatia.length - 1, 1)) * W;
  const y = (v: number) => H - ((v - (lo - pad)) / (hi - lo + pad * 2)) * H;
  const linha = fatia.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.saldo).toFixed(1)}`).join(" ");
  const area = `${linha} L${W},${H} L0,${H} Z`;
  const [hover, setHover] = useState<number | null>(null);
  const hp = hover !== null ? fatia[hover] : null;
  const txt = (n: number) => (oculto ? "••••••" : fmtMoeda(n * fator, m));
  const partes = useMemo(() => { const t = fmtMoeda(Math.abs(saldo) * fator, m); const sim = t.match(/^[^\d]+/)?.[0] ?? ""; return { sim, num: t.slice(sim.length) }; }, [saldo, fator, m]);
  return (
    <Escuro brilho="verde" className="h-full">
      <div className="flex items-start justify-between">
        <div>
          <p className="flex items-center gap-2 text-sm text-white/55">Saldo em contas
            <button onClick={() => setOculto(!oculto)} className="text-white/45 hover:text-white" aria-label={oculto ? "Mostrar valores" : "Ocultar valores"}>{oculto ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
          </p>
          <p className="mt-1 text-4xl font-bold tabular-nums tracking-tight">
            {oculto ? "••••••" : <><span className="text-white/55">{saldo < 0 ? "−" : ""}{partes.sim}</span>{partes.num}</>}
          </p>
          <div className="mt-2 flex items-center gap-2 text-sm">
            <span style={{ color: cor }} className="font-semibold tabular-nums">{oculto ? "••••" : `${sobe ? "+" : "−"}${fmtMoeda(Math.abs(delta) * fator, m)}`}</span>
            {deltaPct !== null && <span className="rounded-full px-2 py-0.5 text-xs font-semibold" style={{ color: cor, background: sobe ? "rgba(52,211,153,.14)" : "rgba(248,113,113,.14)" }}>{sobe ? "▲" : "▼"} {Math.abs(deltaPct).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%</span>}
          </div>
        </div>
        <div className="relative">
          <button onClick={() => setAberto(!aberto)} className="flex items-center gap-1.5 rounded-2xl bg-white/10 px-3.5 py-2 text-sm font-semibold hover:bg-white/15">{m}<ChevronDown className="h-3.5 w-3.5 text-white/60" /></button>
          {aberto && (
            <div className="absolute right-0 z-10 mt-1 w-40 overflow-hidden rounded-xl bg-[#1b1b22] shadow-2xl ring-1 ring-white/10">
              {(["BRL", "USD"] as const).map((k) => (
                <button key={k} disabled={k === "USD" && !cambio} onClick={() => { setMoeda(k); setAberto(false); }} className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-white/10 disabled:opacity-40">
                  {k === "BRL" ? "Real (BRL)" : "Dólar (USD)"} {moeda === k && <Check className="h-3.5 w-3.5 text-emerald-400" />}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="relative mt-3" onMouseLeave={() => setHover(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} className="h-28 w-full" preserveAspectRatio="none"
          onMouseMove={(e) => { const b = e.currentTarget.getBoundingClientRect(); setHover(Math.min(Math.max(Math.round(((e.clientX - b.left) / b.width) * (fatia.length - 1)), 0), fatia.length - 1)); }}>
          <defs><linearGradient id="areaSaldo" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor={cor} stopOpacity=".45" /><stop offset="100%" stopColor={cor} stopOpacity="0" /></linearGradient></defs>
          <path d={area} fill="url(#areaSaldo)" />
          <path d={linha} fill="none" stroke={cor} strokeWidth="2.2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          {hover !== null && <line x1={x(hover)} x2={x(hover)} y1="0" y2={H} stroke="rgba(255,255,255,.35)" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />}
        </svg>
        {hp && <div className="pointer-events-none absolute -top-1 rounded-lg bg-black/80 px-2 py-1 text-[11px] tabular-nums ring-1 ring-white/10" style={{ left: `${(hover! / Math.max(fatia.length - 1, 1)) * 100}%`, transform: "translateX(-50%)" }}>{new Date(`${hp.dia}T12:00:00Z`).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "UTC" })} · {txt(hp.saldo)}</div>}
      </div>
      <div className="mt-2 flex items-center justify-between">
        <div className="flex rounded-2xl bg-white/5 p-1">
          {([7, 30, 90] as const).map((d) => (
            <button key={d} onClick={() => setDias(d)} className={cn("rounded-xl px-3.5 py-1.5 text-xs font-semibold", dias === d ? "bg-white/15 text-white" : "text-white/45 hover:text-white")}>{d}D</button>
          ))}
        </div>
        <p className="text-right text-[10.5px] text-white/35">
          {usd && cambio ? `1 US$ = ${cambio.taxa.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4 })} R$ · cotação de agora` : falhou ? "Cotação do dólar indisponível agora" : "Histórico reconstruído pelos pagamentos e recebimentos"}
        </p>
      </div>
    </Escuro>
  );
}

// ── Faturamento por mês: barra em destaque com linha e balão ─────────────────────
export function FluxoFaturamento({ ano, porMes, oculto }: { ano: string; porMes: { mes: string; valor: number }[]; oculto: boolean }) {
  const mesAtual = new Date().getMonth();
  const [sel, setSel] = useState(mesAtual);
  const max = Math.max(...porMes.map((m) => m.valor), 1);
  const melhor = porMes.reduce((b, m) => (m.valor > b.valor ? m : b), porMes[0]);
  const atual = porMes[sel];
  const v = (n: number) => (oculto ? "R$ ••••" : brl(n));
  const total = porMes.reduce((s, m) => s + m.valor, 0);
  return (
    <Escuro className="h-full">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-sm text-white/55">Fluxo de faturamento</p>
          <p className="mt-1 text-4xl font-bold tabular-nums tracking-tight">{v(atual?.valor ?? 0)}</p>
          <p className="mt-1 text-xs text-white/40">{MESES[sel]} de {ano} · total do ano {v(total)}</p>
        </div>
        <span className="flex items-center gap-1.5 rounded-full bg-orange-500 px-3.5 py-1.5 text-xs font-bold"><span className="h-1.5 w-1.5 rounded-full bg-white" /> Mensal</span>
      </div>
      <div className="relative mt-4 flex h-44 items-stretch gap-2">
        {porMes.map((m, i) => {
          const ativo = i === sel;
          const h = m.valor > 0 ? Math.max((m.valor / max) * 100, 5) : 0;
          return (
            <button key={m.mes} onClick={() => setSel(i)} onMouseEnter={() => setSel(i)} className="group relative flex min-w-0 flex-1 flex-col items-center focus:outline-none" aria-label={`${MESES[i]}: ${v(m.valor)}`}>
              <div className="relative flex w-full flex-1 items-end">
                {ativo && <div className="absolute bottom-0 left-1/2 top-0 w-px -translate-x-1/2 bg-white/80" />}
                <div className={cn("relative w-full rounded-t-xl transition-all", ativo ? "bg-gradient-to-t from-orange-700 to-orange-400 shadow-[0_0_30px_rgba(251,146,60,.45)]" : "bg-white/12 group-hover:bg-white/20")} style={{ height: `${h}%`, minHeight: m.valor > 0 ? 6 : 2 }}>
                  {ativo && <span className="absolute -top-2.5 left-1/2 flex h-5 w-5 -translate-x-1/2 items-center justify-center rounded-full bg-orange-500 ring-2 ring-white"><Check className="h-3 w-3" /></span>}
                </div>
              </div>
              <span className={cn("mt-2 text-[10px] font-semibold tracking-wide", ativo ? "text-orange-400" : "text-white/40")}>{MESES_CURTO[i]}</span>
            </button>
          );
        })}
        {atual && (
          <div className="pointer-events-none absolute top-0 z-10 w-44 rounded-2xl bg-[#1c1c23]/95 p-3 text-xs shadow-2xl ring-1 ring-white/10 backdrop-blur"
            style={{ left: `${Math.min(Math.max(((sel + 0.5) / 12) * 100, 20), 80)}%`, transform: "translateX(-50%)" }}>
            <p className="font-semibold">{MESES[sel]}, {ano}</p>
            <p className="mt-1.5 flex justify-between"><span className="text-white/50">Faturado</span><b className="tabular-nums">{v(atual.valor)}</b></p>
            <p className="flex justify-between"><span className="text-white/50">Melhor mês</span><b className="tabular-nums">{v(melhor?.valor ?? 0)}</b></p>
          </div>
        )}
      </div>
    </Escuro>
  );
}

// ── Indicador compacto (custos, margens, equilíbrio) ──────────────────────────────
export function Indicador({ titulo, valor, sub, pct, cor = "#fb923c", brilho = "laranja" }: { titulo: string; valor: string; sub?: string; pct?: number | null; cor?: string; brilho?: "laranja" | "verde" | "roxo" | "nenhum" }) {
  const r = 22, c = 2 * Math.PI * r;
  const p = pct === null || pct === undefined ? null : Math.min(Math.max(pct, 0), 100);
  return (
    <Escuro brilho={brilho} className="h-full">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-white/50">{titulo}</p>
          <p className="mt-1.5 truncate text-[26px] font-bold tabular-nums leading-tight">{valor}</p>
          {sub && <p className="mt-1 text-xs leading-snug text-white/45">{sub}</p>}
        </div>
        {p !== null && (
          <svg viewBox="0 0 56 56" className="h-14 w-14 shrink-0 -rotate-90">
            <circle cx="28" cy="28" r={r} fill="none" stroke="rgba(255,255,255,.1)" strokeWidth="6" />
            <circle cx="28" cy="28" r={r} fill="none" stroke={cor} strokeWidth="6" strokeLinecap="round" strokeDasharray={`${(p / 100) * c} ${c}`} />
          </svg>
        )}
      </div>
    </Escuro>
  );
}
