import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, ChevronLeft, ChevronRight, Settings2, Check } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

// Agenda do ano: a meta de vendas com peças cai sozinha conforme os contratos aumentam.
// Nenhum valor financeiro fica no código: tudo vem das tabelas plano_agenda_* (restritas ao admin).
export type Premissas = { ano: number; margem_pecas: number; imposto: number; margem_inclui_imposto: boolean; ticket: number; fechamento: number; avulsa: number; margem_avulsa: number; contrato_valor: number; custo_contrato: number; contratos_base: number; valor_base: number; prosp_dia: number };
export type Mes = { ano: number; mes: number; casa: number; dividas: number; tecnico: number; reserva: number; contratos_meta: number; contratos_real: number | null; vendido: number | null; das_valor: number | null; das_pago: boolean };
type Dia = { data: string; voce: string | null; comercial: string | null; marco: string | null; feito: boolean; vistorias: number | null; prospeccoes: number | null };

const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const ler = (t: string) => { const s = t.trim(); if (!s) return null; const v = Number(s.replace(/\./g, "").replace(",", ".")); return Number.isFinite(v) ? v : null; };
const diaSemana = (iso: string) => new Date(`${iso}T12:00:00`).getDay();
const hojeIso = () => new Date().toLocaleDateString("en-CA");

export function calcular(p: Premissas, m: Mes) {
  const contratos = m.contratos_real ?? m.contratos_meta;
  const liquidoNovo = p.contrato_valor * (1 - p.imposto) - p.custo_contrato;
  const liquidoContratos = p.valor_base * (1 - p.imposto) - p.contratos_base * p.custo_contrato + (contratos - p.contratos_base) * liquidoNovo;
  const margem = p.margem_pecas - (p.margem_inclui_imposto ? 0 : p.imposto);
  const precisa = m.casa + m.dividas + m.tecnico + m.reserva;
  const meta = margem > 0 ? Math.round(Math.max(0, precisa - liquidoContratos - p.avulsa * p.margem_avulsa) / margem / 100) * 100 : 0;
  const servicos = p.ticket > 0 ? Math.ceil(meta / p.ticket) : 0;
  const vistorias = p.fechamento > 0 ? Math.ceil(servicos / p.fechamento) : 0;
  const receita = meta + p.avulsa + p.valor_base + (contratos - p.contratos_base) * p.contrato_valor;
  return { contratos, meta, servicos, vistorias, dasPrevisto: receita * p.imposto, cadaContrato: margem > 0 ? liquidoNovo / margem : 0 };
}

export function AgendaAnual({ ano }: { ano: number }) {
  const [premissas, setPremissas] = useState<Premissas | null>(null);
  const [meses, setMeses] = useState<Mes[]>([]);
  const [dias, setDias] = useState<Dia[]>([]);
  const [mes, setMes] = useState(() => (new Date().getFullYear() === ano ? new Date().getMonth() + 1 : 1));
  const [carregando, setCarregando] = useState(true);
  const [falta, setFalta] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [ajustes, setAjustes] = useState(false);

  const carregar = useCallback(async () => {
    setCarregando(true); setErro(null);
    const [p, m, d] = await Promise.all([
      supabase.from("plano_agenda_premissas").select("*").eq("ano", ano).maybeSingle(),
      supabase.from("plano_agenda_meses").select("*").eq("ano", ano).order("mes"),
      supabase.from("plano_agenda_dias").select("*").gte("data", `${ano}-01-01`).lte("data", `${ano}-12-31`).order("data"),
    ]);
    const e = p.error ?? m.error ?? d.error;
    if (e && !/plano_agenda|schema cache/i.test(e.message)) setErro(e.message);
    setFalta(!!e || !p.data);
    const num = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v])) as T;
    setPremissas(p.data ? num(p.data as Premissas) : null);
    setMeses(((m.data ?? []) as Mes[]).map(num));
    setDias((d.data ?? []) as Dia[]);
    setCarregando(false);
  }, [ano]);
  useEffect(() => { carregar(); }, [carregar]);

  async function gravarDia(data: string, campos: Partial<Dia>) {
    setDias((l) => l.map((x) => (x.data === data ? { ...x, ...campos } : x)));
    const r = await supabase.from("plano_agenda_dias").update(campos).eq("data", data);
    if (r.error) { setErro(r.error.message); carregar(); }
  }
  async function gravarMes(n: number, campos: Partial<Mes>) {
    setMeses((l) => l.map((x) => (x.mes === n ? { ...x, ...campos } : x)));
    const r = await supabase.from("plano_agenda_meses").update(campos).eq("ano", ano).eq("mes", n);
    if (r.error) { setErro(r.error.message); carregar(); }
  }
  async function gravarPremissas(campos: Partial<Premissas>) {
    setPremissas((x) => (x ? { ...x, ...campos } : x));
    const r = await supabase.from("plano_agenda_premissas").update(campos).eq("ano", ano);
    if (r.error) { setErro(r.error.message); carregar(); }
  }

  const calc = useMemo(() => (premissas ? meses.map((m) => ({ m, c: calcular(premissas, m) })) : []), [premissas, meses]);
  const atual = calc.find((x) => x.m.mes === mes);
  const doMes = dias.filter((d) => Number(d.data.slice(5, 7)) === mes);

  // Distribui a meta de vistorias do mês entre segundas, quartas e quintas.
  const vistoriaDoDia = useMemo(() => {
    const alvo = atual?.c.vistorias ?? 0;
    const uteis = doMes.filter((d) => [1, 3, 4].includes(diaSemana(d.data)));
    const mapa: Record<string, number> = {};
    uteis.forEach((d, i) => { mapa[d.data] = Math.round((alvo * (i + 1)) / uteis.length) - Math.round((alvo * i) / uteis.length); });
    return mapa;
  }, [atual?.c.vistorias, doMes]);

  if (carregando) return <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-gray-400" /></div>;
  if (falta || !premissas || !atual) return <div className="rounded-xl bg-amber-50 p-4 text-sm text-amber-800">{erro ?? <>Falta carregar a agenda de {ano}. No Supabase, abra <b>SQL Editor</b> → <b>New query</b>, cole o arquivo <b>agenda {ano} no sistema.sql</b> e clique em <b>Run</b>. Depois atualize esta página.</>}</div>;

  const { m, c } = atual;
  const feitas = doMes.reduce((s, d) => s + (d.vistorias ?? 0), 0);
  const prosp = doMes.reduce((s, d) => s + (d.prospeccoes ?? 0), 0);
  const diasFeitos = doMes.filter((d) => d.feito).length;
  const vendido = m.vendido ?? 0;
  const hoje = hojeIso();

  return (
    <div className="space-y-4">
      {erro && <div className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{erro}</div>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button aria-label="Mês anterior" onClick={() => setMes((x) => Math.max(1, x - 1))} className="rounded-lg border border-gray-200 bg-white p-2"><ChevronLeft className="h-4 w-4" /></button>
          <select value={mes} onChange={(e) => setMes(Number(e.target.value))} className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-semibold">
            {MESES.map((n, i) => <option key={n} value={i + 1}>{n} {ano}</option>)}
          </select>
          <button aria-label="Próximo mês" onClick={() => setMes((x) => Math.min(12, x + 1))} className="rounded-lg border border-gray-200 bg-white p-2"><ChevronRight className="h-4 w-4" /></button>
        </div>
        <button onClick={() => setAjustes((v) => !v)} className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm"><Settings2 className="h-4 w-4" /> Ajustar premissas</button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Cartao titulo="Vendas com peças" valor={brl(c.meta)} sub={`vendido ${brl(vendido)} · falta ${brl(Math.max(0, c.meta - vendido))}`} pct={c.meta ? vendido / c.meta : 1} />
        <Cartao titulo="Vistorias" valor={String(c.vistorias)} sub={`feitas ${feitas} · ${c.servicos} serviços a fechar`} pct={c.vistorias ? feitas / c.vistorias : 1} />
        <Cartao titulo="Contratos ativos" valor={`${m.contratos_real ?? "—"} / ${m.contratos_meta}`} sub={`cada contrato novo tira ${brl(c.cadaContrato)} da meta`} pct={m.contratos_meta ? (m.contratos_real ?? 0) / m.contratos_meta : 0} />
        <Cartao titulo="Dias concluídos" valor={`${diasFeitos} / ${doMes.length}`} sub={`${prosp} prospecções registradas`} pct={doMes.length ? diasFeitos / doMes.length : 0} />
      </div>

      <div className="grid gap-3 rounded-2xl border border-gray-200 bg-white p-4 text-sm shadow-sm sm:grid-cols-4">
        <Campo rotulo="Vendido no mês (R$)" valor={m.vendido} salvar={(v) => gravarMes(mes, { vendido: v })} />
        <Campo rotulo="Contratos ativos hoje" valor={m.contratos_real} salvar={(v) => gravarMes(mes, { contratos_real: v })} />
        <Campo rotulo="DAS do mês anterior (valor da guia)" valor={m.das_valor} salvar={(v) => gravarMes(mes, { das_valor: v })} />
        <label className="flex items-end gap-2 pb-2"><input type="checkbox" className="h-4 w-4" checked={m.das_pago} onChange={(e) => gravarMes(mes, { das_pago: e.target.checked })} /> DAS pago neste mês</label>
        {mes > 1 && <p className="text-xs text-gray-500 sm:col-span-4">Imposto previsto para pagar neste mês, pela meta do mês anterior: <b>{brl(calc[mes - 2]?.c.dasPrevisto ?? 0)}</b>. Vale a guia emitida pelo contador.</p>}
      </div>

      {ajustes && (
        <div className="grid gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm sm:grid-cols-4">
          <Campo rotulo="Margem das vendas com peças (%)" valor={premissas.margem_pecas * 100} salvar={(v) => gravarPremissas({ margem_pecas: (v ?? 0) / 100 })} />
          <Campo rotulo="Imposto (%)" valor={Math.round(premissas.imposto * 10000) / 100} salvar={(v) => gravarPremissas({ imposto: (v ?? 0) / 100 })} />
          <Campo rotulo="Valor médio por serviço (R$)" valor={premissas.ticket} salvar={(v) => gravarPremissas({ ticket: v ?? 0 })} />
          <Campo rotulo="Vistorias que fecham (%)" valor={premissas.fechamento * 100} salvar={(v) => gravarPremissas({ fechamento: (v ?? 0) / 100 })} />
          <Campo rotulo="Manutenção avulsa por mês (R$)" valor={premissas.avulsa} salvar={(v) => gravarPremissas({ avulsa: v ?? 0 })} />
          <Campo rotulo="Valor de um contrato novo (R$)" valor={premissas.contrato_valor} salvar={(v) => gravarPremissas({ contrato_valor: v ?? 0 })} />
          <label className="flex items-end gap-2 pb-2 sm:col-span-2"><input type="checkbox" className="h-4 w-4" checked={premissas.margem_inclui_imposto} onChange={(e) => gravarPremissas({ margem_inclui_imposto: e.target.checked })} /> A margem das peças já desconta o imposto</label>
          <Campo rotulo={`Casa em ${MESES[mes - 1]} (R$)`} valor={m.casa} salvar={(v) => gravarMes(mes, { casa: v ?? 0 })} />
          <Campo rotulo="Dívidas do mês (R$)" valor={m.dividas} salvar={(v) => gravarMes(mes, { dividas: v ?? 0 })} />
          <Campo rotulo="Técnico no mês (R$)" valor={m.tecnico} salvar={(v) => gravarMes(mes, { tecnico: v ?? 0 })} />
          <Campo rotulo="Guardar para reserva (R$)" valor={m.reserva} salvar={(v) => gravarMes(mes, { reserva: v ?? 0 })} />
          <Campo rotulo="Meta de contratos no fim do mês" valor={m.contratos_meta} salvar={(v) => gravarMes(mes, { contratos_meta: Math.round(v ?? 0) })} />
        </div>
      )}

      <ul className="space-y-2">
        {doMes.map((d) => (
          <li key={d.data} className={cn("rounded-xl border bg-white p-3 shadow-sm", d.data === hoje ? "border-orange-400 ring-1 ring-orange-200" : "border-gray-200", d.feito && "opacity-60")}>
            <div className="flex items-start gap-3">
              <button aria-label="Marcar dia como feito" onClick={() => gravarDia(d.data, { feito: !d.feito })} className={cn("mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border", d.feito ? "border-emerald-500 bg-emerald-500 text-white" : "border-gray-300")}>{d.feito && <Check className="h-4 w-4" />}</button>
              <div className="min-w-0 flex-1 space-y-1.5">
                <p className="text-sm font-bold text-gray-900">{SEMANA[diaSemana(d.data)]} {d.data.slice(8)}/{d.data.slice(5, 7)}{vistoriaDoDia[d.data] ? <span className="ml-2 rounded-full bg-orange-100 px-2 py-0.5 text-xs font-semibold text-orange-700">{vistoriaDoDia[d.data]} vistoria(s)</span> : null}</p>
                <TextoDia rotulo="Marco" valor={d.marco} salvar={(v) => gravarDia(d.data, { marco: v })} destaque />
                <TextoDia rotulo="Rafael" valor={d.voce} salvar={(v) => gravarDia(d.data, { voce: v })} />
                <TextoDia rotulo="Marília" valor={d.comercial} salvar={(v) => gravarDia(d.data, { comercial: v })} />
                <div className="flex flex-wrap gap-3 text-xs text-gray-600">
                  <Numero rotulo="Vistorias feitas" valor={d.vistorias} salvar={(v) => gravarDia(d.data, { vistorias: v })} />
                  <Numero rotulo={`Prospecções (meta ${diaSemana(d.data) === 6 ? 0 : premissas.prosp_dia})`} valor={d.prospeccoes} salvar={(v) => gravarDia(d.data, { prospeccoes: v })} />
                </div>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Cartao({ titulo, valor, sub, pct }: { titulo: string; valor: string; sub: string; pct: number }) {
  return (
    <div className="rounded-2xl bg-[#0d0d11] p-4 text-white">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-white/50">{titulo}</p>
      <p className="mt-1 text-2xl font-bold">{valor}</p>
      <div className="mt-2 h-1.5 rounded-full bg-white/10"><div className="h-full rounded-full bg-orange-500" style={{ width: `${Math.min(100, Math.max(0, pct * 100))}%` }} /></div>
      <p className="mt-2 text-xs text-white/60">{sub}</p>
    </div>
  );
}

function Campo({ rotulo, valor, salvar }: { rotulo: string; valor: number | null; salvar: (v: number | null) => void }) {
  const texto = valor === null ? "" : String(valor).replace(".", ",");
  return <label className="block text-xs text-gray-600">{rotulo}<input key={texto} defaultValue={texto} inputMode="decimal" onBlur={(e) => { if (e.target.value !== texto) salvar(ler(e.target.value)); }} className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900" /></label>;
}

function Numero({ rotulo, valor, salvar }: { rotulo: string; valor: number | null; salvar: (v: number | null) => void }) {
  const texto = valor === null ? "" : String(valor);
  return <label className="flex items-center gap-1.5">{rotulo}<input key={texto} defaultValue={texto} inputMode="numeric" onBlur={(e) => { if (e.target.value !== texto) { const v = ler(e.target.value); salvar(v === null ? null : Math.round(v)); } }} className="w-14 rounded-md border border-gray-200 px-2 py-1 text-sm text-gray-900" /></label>;
}

function TextoDia({ rotulo, valor, salvar, destaque }: { rotulo: string; valor: string | null; salvar: (v: string | null) => void; destaque?: boolean }) {
  return (
    <label className="flex items-start gap-2 text-sm">
      <span className="w-14 shrink-0 pt-1 text-[11px] font-semibold uppercase text-gray-400">{rotulo}</span>
      <textarea key={valor ?? ""} defaultValue={valor ?? ""} rows={1} placeholder="—" onBlur={(e) => { if (e.target.value !== (valor ?? "")) salvar(e.target.value.trim() || null); }} className={cn("w-full resize-y rounded-md border border-transparent px-2 py-1 [field-sizing:content] hover:border-gray-200 focus:border-gray-300", destaque && valor ? "bg-amber-50 font-semibold text-amber-900" : "text-gray-700")} />
    </label>
  );
}
