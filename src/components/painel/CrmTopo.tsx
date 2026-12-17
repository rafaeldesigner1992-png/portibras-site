import { useEffect, useState } from "react";
import { ArrowRight, ExternalLink, Search, Clock } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

export const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
/** 3.100 → "3,1 mil" · 1.250.000 → "1,25 mi" (cabe em botões estreitos) */
export function brlCurto(v: number) {
  if (v >= 1_000_000) return `R$ ${(v / 1_000_000).toFixed(2).replace(".", ",")} mi`;
  if (v >= 10_000) return `R$ ${Math.round(v / 1000)} mil`;
  if (v >= 1_000) return `R$ ${(v / 1000).toFixed(1).replace(".", ",")} mil`;
  return `R$ ${Math.round(v)}`;
}

// ─── Tempo do card ────────────────────────────────────────────────────────────
export function tempoDesde(iso: string, ate?: string | null) {
  const ms = (ate ? new Date(ate).getTime() : Date.now()) - new Date(iso).getTime();
  if (!isFinite(ms) || ms < 0) return "agora";
  const min = Math.floor(ms / 60000), h = Math.floor(min / 60), d = Math.floor(h / 24);
  if (d >= 1) return `${d} dia${d > 1 ? "s" : ""}`;
  if (h >= 1) return `${h} h`;
  return `${Math.max(min, 1)} min`;
}

/** Quando o card nasceu e há quanto tempo está em tratamento (base das métricas comerciais) */
export function TempoDoCard({ criadoEm, fechadoEm, etapa }: { criadoEm: string; fechadoEm?: string | null; etapa: string }) {
  const encerrado = etapa === "fechado" || etapa === "perdido";
  const fim = encerrado ? (fechadoEm ?? null) : null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-500">
      <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" />Criado em {new Date(criadoEm).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
      <span className="rounded-full bg-[#1a6b2f]/10 px-2 py-0.5 font-semibold text-[#1a6b2f]">
        {encerrado ? (fim ? `Tratado em ${tempoDesde(criadoEm, fim)}` : "Encerrado") : `Em tratamento há ${tempoDesde(criadoEm)}`}
      </span>
    </div>
  );
}

// ─── Campo de busca em pílula com brilho ──────────────────────────────────────
export function CampoBusca({ valor, onChange, placeholder = "Buscar cliente…" }: { valor: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <label className="crm-busca group relative flex h-12 min-w-0 flex-1 items-center rounded-full px-5">
      <input type="text" value={valor} onChange={e => onChange(e.target.value)} placeholder={placeholder}
        className="min-w-0 flex-1 text-[15px] font-medium outline-none" />
      <Search className="h-5 w-5 flex-shrink-0" style={{ color: "#374151" }} />
    </label>
  );
}

// ─── Barra de etapas em segmentos ─────────────────────────────────────────────
export interface SegEtapa { id: string; nome: string; qtd: number; orc: number; man: number; ponto: string }
export function BarraEtapas({ etapas, ativa, onEscolher }: { etapas: SegEtapa[]; ativa: string; onEscolher: (id: string) => void }) {
  return (
    <div className="crm-segmentos flex items-stretch gap-1 overflow-x-auto rounded-full p-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {etapas.map(e => {
        const on = ativa === e.id;
        return (
          <button key={e.id} type="button" onClick={() => onEscolher(on ? "todas" : e.id)}
            className={cn("crm-seg flex min-w-[8.5rem] flex-col justify-center rounded-full px-4 py-2 text-left transition-all duration-300",
              on ? "crm-seg-on flex-[1.7]" : "flex-1 hover:bg-black/5")}>
            <span className="flex items-center gap-2 whitespace-nowrap text-[13px] font-bold leading-tight">
              <span className="h-2 w-2 flex-shrink-0 rounded-full" style={{ background: on ? "#fff" : e.ponto }} />
              <span className="tabular-nums">{e.qtd}</span><span className="opacity-60">-</span><span>{e.nome}</span>
            </span>
            <span className={cn("mt-0.5 whitespace-nowrap text-[10px] tabular-nums", on ? "text-white/85" : "text-gray-400")}>
              {e.orc > 0 || e.man > 0 ? <>ORC {e.orc > 0 ? brlCurto(e.orc) : "—"} · Manut. {e.man > 0 ? brlCurto(e.man) : "—"}</> : "ORC — · Manut. —"}
            </span>
          </button>
        );
      })}
      <button type="button" onClick={() => onEscolher("todas")} title="Mostrar todas as etapas" aria-label="Mostrar todas as etapas"
        className={cn("flex w-11 flex-shrink-0 items-center justify-center rounded-full text-gray-700 transition hover:bg-black/5", ativa === "todas" && "opacity-40")}>
        <ArrowRight className="h-5 w-5" />
      </button>
    </div>
  );
}

// ─── Mostrador de eficiência comercial ────────────────────────────────────────
export interface PartesEficiencia { meta: number | null; conversao: number | null; velocidade: number | null }
export function calcularEficiencia(p: PartesEficiencia) {
  const itens = [{ v: p.meta, w: 50 }, { v: p.conversao, w: 30 }, { v: p.velocidade, w: 20 }].filter(i => i.v !== null) as { v: number; w: number }[];
  if (!itens.length) return null;
  const pesoTotal = itens.reduce((s, i) => s + i.w, 0);
  return Math.round(itens.reduce((s, i) => s + i.v * i.w, 0) / pesoTotal);
}

export function MostradorEficiencia({ pct, partes }: { pct: number | null; partes: PartesEficiencia }) {
  const v = pct ?? 0;
  const cor = v >= 75 ? "52,211,120" : v >= 50 ? "250,190,40" : v >= 30 ? "255,130,40" : "255,70,50";
  const estado = pct === null ? "Sem dados" : v >= 75 ? "Excelente" : v >= 50 ? "Boa" : v >= 30 ? "Atenção" : "Crítica";
  const N = 48, cx = 60, cy = 68, r1 = 39, r2 = 46, ini = -135, fim = 135;
  const acesos = Math.round((v / 100) * N);
  const ang = (i: number) => ((ini + (i / (N - 1)) * (fim - ini)) * Math.PI) / 180;
  const agulha = ((ini + (v / 100) * (fim - ini)) * Math.PI) / 180;
  const dica = `Eficiência comercial = 50% meta do mês (${partes.meta === null ? "sem dado" : Math.round(partes.meta) + "%"}) + 30% taxa de fechamento (${partes.conversao === null ? "sem dado" : Math.round(partes.conversao) + "%"}) + 20% rapidez de tratamento (${partes.velocidade === null ? "sem dado" : Math.round(partes.velocidade) + "%"})`;
  return (
    <div title={dica} className="relative h-[118px] w-[118px] flex-shrink-0 overflow-hidden rounded-[30px] bg-[#09090b] text-white shadow-xl ring-1 ring-white/10"
      style={{ backgroundImage: `radial-gradient(120% 62% at 50% 118%, rgba(${cor},.95) 0%, rgba(${cor},.35) 38%, transparent 70%)` }}>
      <p className="absolute inset-x-0 top-1.5 text-center text-[8px] font-semibold uppercase tracking-[.22em] text-white/80">Eficiência</p>
      <svg viewBox="0 0 120 120" className="absolute inset-0 h-full w-full">
        {Array.from({ length: N }, (_, i) => {
          const a = ang(i), maior = i % 8 === 0;
          const ra = maior ? r1 - 3 : r1 + 1;
          return <line key={i} x1={cx + ra * Math.sin(a)} y1={cy - ra * Math.cos(a)} x2={cx + r2 * Math.sin(a)} y2={cy - r2 * Math.cos(a)}
            stroke={i < acesos ? `rgb(${cor})` : "rgba(255,255,255,.22)"} strokeWidth={maior ? 1.6 : 1} strokeLinecap="round" />;
        })}
        {pct !== null && <line x1={cx + 27 * Math.sin(agulha)} y1={cy - 27 * Math.cos(agulha)} x2={cx + 37 * Math.sin(agulha)} y2={cy - 37 * Math.cos(agulha)} stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center pt-2.5">
        <p className="leading-none"><span className="text-[28px] font-extrabold tabular-nums tracking-tight">{pct === null ? "—" : v}</span>{pct !== null && <span className="ml-0.5 align-top text-sm font-semibold text-white/70">%</span>}</p>
      </div>
      <p className="absolute inset-x-0 bottom-1.5 text-center text-[9px] font-semibold uppercase tracking-widest text-white/90">{estado}</p>
    </div>
  );
}

// ─── Orçamentos em aberto no Conta Azul ───────────────────────────────────────
export const URL_ORCAMENTOS_CA = "https://pro.contaazul.com/#/ca/vendas/servicos/orcamentos";
type VendaCA = { valor_total: number | null; status: string | null; data_emissao: string | null };
const statusDe = (s: string | null) => {
  if (!s) return { nome: "", desc: "" };
  try { const j = JSON.parse(s); return { nome: String(j.NOME ?? j.nome ?? "").toUpperCase(), desc: String(j.DESCRICAO ?? j.descricao ?? "").toUpperCase() }; }
  catch { return { nome: s.toUpperCase(), desc: "" }; }
};

export function OrcamentosAbertosCA() {
  const [dados, setDados] = useState<{ antN: number; antV: number; mesN: number; mesV: number } | null>(null);
  const [erro, setErro] = useState(false);

  useEffect(() => {
    let vivo = true;
    (async () => {
      const todas: VendaCA[] = [];
      for (let de = 0; de < 10000; de += 1000) {
        const { data, error } = await supabase.from("ca_vendas").select("valor_total, status, data_emissao").ilike("status", "%ORCAMENTO%").range(de, de + 999);
        if (error) { if (vivo) setErro(true); return; }
        todas.push(...((data ?? []) as VendaCA[]));
        if (!data || data.length < 1000) break;
      }
      const inicioMes = new Date().toISOString().slice(0, 8) + "01";
      const r = { antN: 0, antV: 0, mesN: 0, mesV: 0 };
      for (const v of todas) {
        const s = statusDe(v.status);
        if (s.nome !== "ORCAMENTO" || /CANCEL|REJEIT|RECUS|PERDID|APROVAD|CONVERT|EXPIRAD|VENCID/.test(s.desc)) continue;
        const doMes = (v.data_emissao ?? "") >= inicioMes;
        if (doMes) { r.mesN++; r.mesV += v.valor_total ?? 0; } else { r.antN++; r.antV += v.valor_total ?? 0; }
      }
      if (vivo) setDados(r);
    })();
    return () => { vivo = false; };
  }, []);

  if (erro) return null;
  return (
    <a href={URL_ORCAMENTOS_CA} target="_blank" rel="noopener noreferrer" title="Abrir os orçamentos no Conta Azul"
      className="group inline-flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border border-gray-100 bg-white px-4 py-1.5 text-xs shadow-sm transition hover:border-[#1a6b2f]/40">
      <span className="font-semibold uppercase tracking-wider text-gray-400">Orçamentos em aberto · Conta Azul</span>
      {dados ? (
        <span className="flex flex-wrap items-center gap-x-2 text-gray-700">
          <span>Meses anteriores <b className="tabular-nums text-gray-900">{brl(dados.antV)}</b> <span className="text-gray-400">({dados.antN})</span></span>
          <span className="text-gray-300">-</span>
          <span>Neste mês <b className="tabular-nums text-gray-900">{brl(dados.mesV)}</b> <span className="text-gray-400">({dados.mesN})</span></span>
        </span>
      ) : <span className="text-gray-400">carregando…</span>}
      <ExternalLink className="h-3.5 w-3.5 text-[#1a6b2f] transition group-hover:translate-x-0.5" />
    </a>
  );
}

/** Festa de venda fechada: confete caindo + faixa de parabéns (some sozinha em ~6s) */
export function Comemoracao({ nome, valor, onFim }: { nome: string; valor?: number | null; onFim: () => void }) {
  useEffect(() => { const t = setTimeout(onFim, 6500); return () => clearTimeout(t); }, [onFim]);
  const cores = ["#34d399", "#fbbf24", "#f472b6", "#60a5fa", "#a78bfa", "#fb923c", "#f87171"];
  const [pecas] = useState(() => Array.from({ length: 90 }, (_, i) => ({
    i, cor: cores[i % cores.length], x: Math.random() * 100, atraso: Math.random() * 1.2, dur: 2.6 + Math.random() * 2.2,
    larg: 6 + Math.random() * 7, alt: 8 + Math.random() * 10, giro: Math.random() * 720 - 360, deriva: Math.random() * 160 - 80,
    redondo: i % 4 === 0,
  })));
  const primeiro = (nome || "").trim().split(/\s+/)[0];
  return (
    <div className="pointer-events-none fixed inset-0 z-[90] overflow-hidden" aria-live="polite">
      {pecas.map(p => (
        <span key={p.i} className="confete" style={{
          left: `${p.x}%`, width: p.larg, height: p.redondo ? p.larg : p.alt, background: p.cor, borderRadius: p.redondo ? 999 : 2,
          animationDelay: `${p.atraso}s`, animationDuration: `${p.dur}s`,
          ["--giro" as string]: `${p.giro}deg`, ["--deriva" as string]: `${p.deriva}px`,
        }} />
      ))}
      <div className="festa-faixa absolute left-1/2 top-24 -translate-x-1/2 rounded-3xl border border-emerald-300 bg-white/95 px-8 py-5 text-center shadow-2xl backdrop-blur">
        <div className="text-4xl">🎉🥳🎊</div>
        <div className="mt-1 text-xl font-extrabold text-[#14532d]">Parabéns{primeiro ? `, ${primeiro}` : ""}!</div>
        <div className="text-sm font-semibold text-emerald-700">Venda fechada{valor ? ` — ${brl(valor)}` : ""} 🚀</div>
      </div>
    </div>
  );
}

export type VendaFaturada = { id: string; numero: string | null; cliente_nome: string; valor_total: number; data_emissao: string | null; situacao?: string };
export type VendaFechada = { id: string; nome: string; empresa: string | null; valor: number; data: string };

/** Realizado do mês: vendas do Conta Azul emitidas neste mês (faturadas, aprovadas e parcelas de contrato), sem orçamentos/cancelados */
export function useFaturadoDoMes(recarregarEm?: unknown) {
  const [lista, setLista] = useState<VendaFaturada[] | null>(null);
  useEffect(() => {
    let vivo = true;
    (async () => {
      const d = new Date();
      // O Conta Azul grava a data da venda à meia-noite UTC: o corte do mês precisa ser em UTC, senão as vendas do dia 1 ficam de fora
      const inicio = new Date(Date.UTC(d.getFullYear(), d.getMonth(), 1)).toISOString();
      const fim = new Date(Date.UTC(d.getFullYear(), d.getMonth() + 1, 1)).toISOString();
      const acc: VendaFaturada[] = [];
      for (let de = 0; de < 5000; de += 1000) {
        const { data, error } = await supabase.from("ca_vendas").select("id, numero, cliente_nome, valor_total, status, data_emissao")
          .gte("data_emissao", inicio).lt("data_emissao", fim).order("data_emissao", { ascending: false }).range(de, de + 999);
        if (error) { if (vivo) setLista([]); return; }
        for (const v of (data ?? []) as (VendaFaturada & { status: string | null })[]) {
          const s = statusDe(v.status);
          // conta toda venda do mês que não seja orçamento, cancelada, prevista ou recusada (faturadas, aprovadas e parcelas de contrato)
          if (!s.nome || /ORCAMENTO|ORÇAMENTO|CANCEL|PREVIST|REJEIT|RECUS|PERDID|EXPIRAD/.test(`${s.nome} ${s.desc}`)) continue;
          acc.push({ id: v.id, numero: v.numero, cliente_nome: v.cliente_nome, valor_total: Number(v.valor_total) || 0, data_emissao: v.data_emissao, situacao: [s.nome, s.desc].filter(Boolean).join(" · ") });
        }
        if (!data || data.length < 1000) break;
      }
      if (vivo) setLista(acc);
    })();
    return () => { vivo = false; };
  }, [recarregarEm]);
  return lista;
}

/** Pop-up com as vendas do mês: faturadas (Conta Azul) e vendidas (cards fechados no CRM) */
export function ModalVendasMes({ aba, onAba, faturadas, vendidas, onFechar }: {
  aba: "faturado" | "vendido"; onAba: (a: "faturado" | "vendido") => void;
  faturadas: VendaFaturada[]; vendidas: VendaFechada[]; onFechar: () => void;
}) {
  const totF = faturadas.reduce((a, v) => a + v.valor_total, 0);
  const totV = vendidas.reduce((a, v) => a + v.valor, 0);
  const mes = new Date().toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  const dia = (iso: string | null) => iso ? new Date(iso).toLocaleDateString("pt-BR") : "—";
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4" onClick={onFechar}>
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
          <div>
            <h3 className="text-base font-bold capitalize text-gray-900">Vendas de {mes}</h3>
            <p className="text-xs text-gray-400">Faturado = vendas do mês no Conta Azul · Vendido = cards fechados no CRM</p>
          </div>
          <button onClick={onFechar} className="rounded-lg p-2 text-gray-400 hover:bg-gray-100" aria-label="Fechar">✕</button>
        </div>
        <div className="flex gap-2 px-5 pt-3">
          {([["faturado", "Faturado", totF, faturadas.length], ["vendido", "Vendido", totV, vendidas.length]] as const).map(([k, rot, tot, n]) => (
            <button key={k} onClick={() => onAba(k)}
              className={cn("flex-1 rounded-2xl border px-4 py-2 text-left transition", aba === k ? "border-[#1a6b2f] bg-green-50" : "border-gray-200 hover:bg-gray-50")}>
              <p className="text-[10px] font-semibold uppercase tracking-widest text-gray-400">{rot} · {n}</p>
              <p className="text-lg font-bold tabular-nums text-[#1a6b2f]">{brl(tot)}</p>
            </button>
          ))}
        </div>
        <ul className="mt-3 flex-1 divide-y divide-gray-100 overflow-y-auto px-5 pb-4">
          {aba === "faturado" ? (faturadas.length ? faturadas.map(v => (
            <li key={v.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <div className="min-w-0"><p className="truncate font-medium text-gray-800">{v.cliente_nome || "—"}</p>
                <p className="text-xs text-gray-400">Venda nº {v.numero ?? "—"} · {dia(v.data_emissao)}{v.situacao ? ` · ${v.situacao.toLowerCase()}` : ""}</p></div>
              <span className="shrink-0 font-bold tabular-nums text-emerald-600">{brl(v.valor_total)}</span>
            </li>)) : <li className="py-8 text-center text-sm text-gray-400">Nenhuma venda faturada neste mês ainda.</li>)
          : (vendidas.length ? vendidas.map(v => (
            <li key={v.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <div className="min-w-0"><p className="truncate font-medium text-gray-800">{v.empresa || v.nome}</p>
                <p className="text-xs text-gray-400">{v.empresa ? `${v.nome} · ` : ""}fechado em {dia(v.data)}</p></div>
              <span className="shrink-0 font-bold tabular-nums text-emerald-600">{v.valor ? brl(v.valor) : "—"}</span>
            </li>)) : <li className="py-8 text-center text-sm text-gray-400">Nenhum card fechado neste mês ainda.</li>)}
        </ul>
      </div>
    </div>
  );
}
