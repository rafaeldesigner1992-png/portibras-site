import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { casarContas } from "@/lib/conferenciaPagar";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const curto = (n: number) => (Math.abs(n) >= 1000 ? `${(n / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}k` : Math.round(n).toLocaleString("pt-BR"));
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

type Evento = { id: string; dia: string; tipo: "entrada" | "saida"; origem: string; descricao: string; valor: number; atrasado?: boolean; estimado?: boolean; compraId?: string };
const FECHADO = /cancel|pago|paid|quitad|liquid|acquit|settled|conclu/i;

export function CalendarioEconomico() {
  const hoje = useMemo(() => ymd(new Date()), []);
  const [mes, setMes] = useState(hoje.slice(0, 7));
  const [carregando, setCarregando] = useState(true);
  const [saldo, setSaldo] = useState(0);
  const [base, setBase] = useState<Evento[]>([]);
  const [fixos, setFixos] = useState<{ nome: string; valor: number }[]>([]);
  const [dividas, setDividas] = useState<{ credor: string; valor: number; dia: number }[]>([]);
  const [combustivel, setCombustivel] = useState(0);
  const [pedagio, setPedagio] = useState(0);
  const [roteiro, setRoteiro] = useState<string[]>([]);
  const [dist, setDist] = useState<{ nome: string; valor: number }[]>([]);
  const [usarFixos, setUsarFixos] = useState(false);
  const [usarDividas, setUsarDividas] = useState(false);
  const [usarDist, setUsarDist] = useState(false);
  const [dia, setDia] = useState<string | null>(hoje);
  const [aberto, setAberto] = useState<"divida" | "receber" | null>(null);
  const [sincronizando, setSincronizando] = useState(false);

  const carregar = useCallback(async () => {
    setCarregando(true);
    const limite = ymd(new Date(Date.now() + 200 * 86400000));
    const [sal, pag, rec, comp, cf, dv, at] = await Promise.all([
      supabase.from("ca_saldos").select("saldo, ativo").limit(100),
      supabase.from("ca_contas_pagar").select("id, descricao, fornecedor_nome, valor, valor_pago, vencimento, pago_em, status").is("pago_em", null).lte("vencimento", limite).limit(3000),
      supabase.from("ca_cobrancas").select("id, descricao, cliente_nome, valor, valor_pago, vencimento, pago_em, status").is("pago_em", null).lte("vencimento", limite).limit(3000),
      supabase.from("financeiro_compras_pagar").select("id, descricao, fornecedor, valor, valor_pago, vencimento, status").eq("status", "pendente").lte("vencimento", limite).limit(3000),
      supabase.from("financeiro_custos_fixos").select("nome, categoria, valor_mensal, ativo").limit(500),
      supabase.from("financeiro_dividas").select("credor, parcela_mensal, vencimento_dia, valor_total, valor_pago, ativo").limit(500),
      supabase.from("atendimentos").select("data_agendada, classificacao, status").gte("data_agendada", hoje).in("status", ["Programado", "Em andamento"]).in("classificacao", ["Serviço", "Vistoria", "Retorno"]).limit(3000),
    ]);
    setRoteiro([...new Set(((at.data ?? []) as { data_agendada: string | null }[]).map((a) => a.data_agendada).filter((d): d is string => !!d))].sort());
    setSaldo((sal.data ?? []).filter((s: { ativo: boolean }) => s.ativo !== false).reduce((t, s: { saldo: number }) => t + (Number(s.saldo) || 0), 0));
    const ev: Evento[] = [];
    for (const c of (pag.data ?? []) as { id: string; descricao: string; fornecedor_nome: string | null; valor: number; valor_pago: number | null; vencimento: string | null; status: string | null }[]) {
      if (!c.vencimento || FECHADO.test(c.status ?? "")) continue;
      ev.push({ id: `p${c.id}`, dia: c.vencimento, tipo: "saida", origem: "Conta Azul", descricao: [c.descricao, c.fornecedor_nome].filter(Boolean).join(" · "), valor: Math.max((Number(c.valor) || 0) - (Number(c.valor_pago) || 0), 0), atrasado: c.vencimento < hoje });
    }
    for (const c of (rec.data ?? []) as { id: string; descricao: string; cliente_nome: string | null; valor: number; valor_pago: number | null; vencimento: string | null; status: string | null }[]) {
      if (!c.vencimento || /cancel|pago|paid|recebid|quitad|liquid|acquit|settled|conclu/i.test(c.status ?? "")) continue;
      ev.push({ id: `r${c.id}`, dia: c.vencimento, tipo: "entrada", origem: "Conta Azul", descricao: [c.descricao, c.cliente_nome].filter(Boolean).join(" · "), valor: Math.max((Number(c.valor) || 0) - (Number(c.valor_pago) || 0), 0), atrasado: c.vencimento < hoje });
    }
    // boleto que já existe no Conta Azul não entra duas vezes
    const compLista = (comp.data ?? []) as { id: string; descricao: string; fornecedor: string | null; valor: number; valor_pago: number | null; vencimento: string | null }[];
    const jaNoCA = casarContas(compLista.map((c) => ({ id: String(c.id), valor: Number(c.valor) || 0, vencimento: c.vencimento })), ((pag.data ?? []) as { id: string; valor: number; vencimento: string | null }[]).map((c) => ({ id: String(c.id), valor: Number(c.valor) || 0, vencimento: c.vencimento })));
    for (const c of compLista) {
      if (!c.vencimento || jaNoCA.has(String(c.id))) continue;
      ev.push({ id: `c${c.id}`, dia: c.vencimento, tipo: "saida", origem: "Compras", compraId: String(c.id), descricao: [c.descricao, c.fornecedor].filter(Boolean).join(" · "), valor: Math.max((Number(c.valor) || 0) - (Number(c.valor_pago) || 0), 0), atrasado: c.vencimento < hoje });
    }
    setBase(ev.filter((e) => e.valor > 0).map((e) => ({ ...e, dia: e.dia.slice(0, 10), atrasado: e.dia.slice(0, 10) < hoje })));
    const cfs = ((cf.data ?? []) as { nome: string; categoria: string | null; valor_mensal: number; ativo: boolean }[]).filter((c) => c.ativo);
    setCombustivel(cfs.filter((c) => /combust/i.test(c.nome)).reduce((t, c) => t + (Number(c.valor_mensal) || 0), 0));
    setPedagio(cfs.filter((c) => /ped[aá]gio/i.test(c.nome)).reduce((t, c) => t + (Number(c.valor_mensal) || 0), 0));
    const ehEsp = (c: { nome: string }) => /combust|ped[aá]gio/i.test(c.nome);
    const ehDist = (c: { nome: string; categoria: string | null }) => /pessoal/i.test(c.categoria ?? "") || /pr[oó][- ]?labore|adiantamento|distribui/i.test(c.nome);
    setFixos(cfs.filter((c) => !ehDist(c) && !ehEsp(c)).map((c) => ({ nome: c.nome, valor: Number(c.valor_mensal) || 0 })));
    setDist(cfs.filter(ehDist).map((c) => ({ nome: c.nome, valor: Number(c.valor_mensal) || 0 })));
    setDividas(((dv.data ?? []) as { credor: string; parcela_mensal: number; vencimento_dia: number | null; valor_total: number; valor_pago: number; ativo: boolean }[])
      .filter((d) => d.ativo && Number(d.valor_pago) < Number(d.valor_total)).map((d) => ({ credor: d.credor, valor: Number(d.parcela_mensal) || 0, dia: Math.min(Math.max(Number(d.vencimento_dia) || 10, 1), 28) })));
    setCarregando(false);
  }, [hoje]);

  useEffect(() => { carregar(); }, [carregar]);

  // eventos de todos os meses desde hoje até o fim do mês exibido, para a projeção acumular certo
  const eventos = useMemo(() => {
    const todos = base.filter((e) => !e.atrasado);
    const meses: string[] = [];
    for (let m = hoje.slice(0, 7); m <= mes; ) { meses.push(m); const [y, mm] = m.split("-").map(Number); m = new Date(Date.UTC(y, mm, 1)).toISOString().slice(0, 7); }
    const adicionar = (m: string, d: number, e: Omit<Evento, "dia" | "id">) => { const dia = `${m}-${String(d).padStart(2, "0")}`; if (dia >= hoje) todos.push({ ...e, dia, id: `${e.origem}${e.descricao}${dia}`, estimado: true }); };
    for (const m of meses) {
      if (usarFixos) for (const f of fixos) adicionar(m, 10, { tipo: "saida", origem: "Custo fixo (dia 10 estimado)", descricao: f.nome, valor: f.valor });
      if (usarFixos && pedagio > 0) adicionar(m, 25, { tipo: "saida", origem: "Custo fixo (dia 25)", descricao: "Pedágios", valor: pedagio });
      if (usarFixos && combustivel > 0) for (const d of roteiro) if (d.startsWith(m)) adicionar(m, Number(d.slice(8)), { tipo: "saida", origem: "Combustível (dia de roteiro)", descricao: "Combustível do roteiro", valor: Math.round((combustivel / 20) * 100) / 100 });
      if (usarDividas) for (const d of dividas) adicionar(m, d.dia, { tipo: "saida", origem: "Dívida", descricao: d.credor, valor: d.valor });
      if (usarDist) for (const d of dist) adicionar(m, 5, { tipo: "saida", origem: "Pró-labore/adiantamento (dia 5 estimado)", descricao: d.nome, valor: d.valor });
    }
    return todos;
  }, [base, fixos, combustivel, pedagio, roteiro, dividas, dist, usarFixos, usarDividas, usarDist, mes, hoje]);

  const porDia = useMemo(() => {
    const m = new Map<string, Evento[]>();
    for (const e of eventos) { const k = e.dia; m.set(k, [...(m.get(k) ?? []), e]); } // vencidos caem hoje
    return m;
  }, [eventos, hoje]);

  // saldo projetado ao fim de cada dia
  const projetado = useMemo(() => {
    const fim = new Date(`${mes}-01T12:00:00Z`); fim.setUTCMonth(fim.getUTCMonth() + 1, 0);
    const out = new Map<string, number>();
    let s = saldo;
    for (let d = new Date(`${hoje}T12:00:00Z`); d <= fim; d.setUTCDate(d.getUTCDate() + 1)) {
      const k = ymd(d);
      for (const e of porDia.get(k) ?? []) s += e.tipo === "entrada" ? e.valor : -e.valor;
      out.set(k, Math.round(s * 100) / 100);
    }
    return out;
  }, [porDia, saldo, mes, hoje]);

  const primeiro = new Date(`${mes}-01T12:00:00Z`);
  const diasNoMes = new Date(Date.UTC(primeiro.getUTCFullYear(), primeiro.getUTCMonth() + 1, 0)).getUTCDate();
  const celulas = [...Array(primeiro.getUTCDay()).fill(null), ...Array.from({ length: diasNoMes }, (_, i) => `${mes}-${String(i + 1).padStart(2, "0")}`)];
  const mover = (k: number) => { const [y, m] = mes.split("-").map(Number); setMes(new Date(Date.UTC(y, m - 1 + k, 1)).toISOString().slice(0, 7)); };
  const titulo = primeiro.toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });
  const soma = (l: Evento[], t: Evento["tipo"]) => l.filter((e) => e.tipo === t).reduce((s, e) => s + e.valor, 0);
  const vencidos = useMemo(() => base.filter((e) => e.atrasado).sort((a, b) => (a.dia < b.dia ? -1 : 1)), [base]);
  const dividas_ = vencidos.filter((e) => e.tipo === "saida");
  const areceber_ = vencidos.filter((e) => e.tipo === "entrada");
  const idade = (d: string) => Math.max(0, Math.round((new Date(`${hoje}T12:00:00Z`).getTime() - new Date(`${d}T12:00:00Z`).getTime()) / 86400000));
  async function sincronizar() {
    setSincronizando(true);
    const { error } = await supabase.functions.invoke("sync-conta-azul");
    if (error) alert("O Conta Azul não respondeu: " + (error.message ?? "erro desconhecido"));
    await carregar();
    setSincronizando(false);
  }
  async function pagarCompra(e: Evento) {
    if (!e.compraId || !confirm(`Marcar como pago?\n${e.descricao}\n${brl(e.valor)}`)) return;
    await supabase.from("financeiro_compras_pagar").update({ status: "pago", pago_em: hoje, valor_pago: e.valor, atualizado_em: new Date().toISOString() }).eq("id", e.compraId);
    setBase((l) => l.filter((x) => x.id !== e.id));
  }
  const doDia = dia ? porDia.get(dia) ?? [] : [];
  const doMes = [...porDia.entries()].filter(([k]) => k.startsWith(mes)).flatMap(([, l]) => l);
  const menor = [...projetado.entries()].filter(([k]) => k.startsWith(mes)).reduce<[string, number] | null>((m, e) => (!m || e[1] < m[1] ? e : m), null);

  if (carregando) return <div className="flex items-center gap-2 p-6 text-sm text-gray-500"><Loader2 className="h-4 w-4 animate-spin" /> Montando o calendário…</div>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button onClick={() => mover(-1)} className="rounded-lg border border-gray-200 p-1.5 hover:bg-gray-50"><ChevronLeft className="h-4 w-4" /></button>
          <h3 className="min-w-[10rem] text-center text-base font-semibold capitalize text-gray-900">{titulo}</h3>
          <button onClick={() => mover(1)} className="rounded-lg border border-gray-200 p-1.5 hover:bg-gray-50"><ChevronRight className="h-4 w-4" /></button>
        </div>
        <div className="flex flex-wrap gap-3 text-xs text-gray-600">
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={usarDividas} onChange={(e) => setUsarDividas(e.target.checked)} /> Parcelas das dívidas</label>
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={usarFixos} onChange={(e) => setUsarFixos(e.target.checked)} /> Custos fixos (dia 10 · pedágio dia 25 · combustível nos dias de roteiro)</label>
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={usarDist} onChange={(e) => setUsarDist(e.target.checked)} /> Pró-labore e adiantamento (dia 5)</label>
        </div>
      </div>
      <p className="text-xs text-gray-500">O saldo projetado parte do saldo de hoje ({brl(saldo)}) e soma só o que tem data: contas a pagar e a receber do Conta Azul e compras. Marque as caixas só se esses itens ainda não estiverem lançados como contas a pagar, para não contar em dobro. Contas vencidas não entram no saldo projetado (ficam nos cartões de atraso).</p>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-gray-500">Contas a pagar e a receber vêm do Conta Azul (e os boletos das compras do sistema). O que venceu e não foi pago/recebido sai do calendário e vira dívida ou saldo a receber, abaixo.</p>
        <button onClick={sincronizar} disabled={sincronizando} className="rounded-lg border border-sky-300 bg-sky-50 px-3 py-1.5 text-xs font-medium text-sky-800 hover:bg-sky-100 disabled:opacity-60">{sincronizando ? "Sincronizando…" : "↻ Sincronizar com Conta Azul"}</button>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {([["divida", "Dívidas em atraso", "a pagar vencido", dividas_, "red"], ["receber", "A receber em atraso", "recebimento vencido", areceber_, "emerald"]] as const).map(([k, tit, sub, l, cor]) => (
          <button key={k} onClick={() => setAberto(aberto === k ? null : k)} className={cn("rounded-xl border p-3 text-left transition", cor === "red" ? "border-red-300 bg-red-50/60 hover:bg-red-50" : "border-emerald-300 bg-emerald-50/60 hover:bg-emerald-50", aberto === k && "ring-1 ring-inset ring-gray-400")}>
            <p className="flex items-center justify-between text-[11px] uppercase text-gray-500"><span>{tit}</span><span>{aberto === k ? "▲ fechar" : "▼ ver"}</span></p>
            <p className={cn("text-xl font-bold tabular-nums", cor === "red" ? "text-red-600" : "text-emerald-700")}>{brl(l.reduce((t, e) => t + e.valor, 0))}</p>
            <p className="text-[11px] text-gray-500">{l.length} conta(s) · {sub}</p>
          </button>
        ))}
      </div>
      {aberto && (() => {
        const l = aberto === "divida" ? dividas_ : areceber_;
        const faixas: [string, (d: number) => boolean][] = [["Até 30 dias", (d) => d <= 30], ["31 a 90 dias", (d) => d > 30 && d <= 90], ["Mais de 90 dias", (d) => d > 90]];
        return (
          <div className="rounded-2xl border border-gray-200 bg-white p-4">
            <p className="mb-2 text-sm font-semibold text-gray-900">{aberto === "divida" ? "Dívidas em atraso (contas a pagar vencidas)" : "A receber em atraso (cobranças vencidas)"}</p>
            {l.length === 0 ? <p className="text-sm text-gray-500">Nada em atraso.</p> : faixas.map(([nome, f]) => {
              const g = l.filter((e) => f(idade(e.dia)));
              if (!g.length) return null;
              return (
                <div key={nome} className="mb-3">
                  <p className="mb-1 flex justify-between text-xs font-semibold text-gray-500"><span>{nome} · {g.length}</span><span className="tabular-nums">{brl(g.reduce((t, e) => t + e.valor, 0))}</span></p>
                  <ul className="divide-y divide-gray-100 text-sm">{g.map((e) => (
                    <li key={e.id} className="flex items-center gap-3 py-1.5">
                      <span className="w-20 shrink-0 text-xs text-gray-500">{e.dia.slice(8, 10)}/{e.dia.slice(5, 7)}/{e.dia.slice(2, 4)}</span>
                      <span className="min-w-0 flex-1"><span className="block truncate">{e.descricao || "Sem descrição"}</span><span className="text-[11px] text-gray-400">{e.origem} · {idade(e.dia)} dias de atraso</span></span>
                      <b className={cn("tabular-nums", aberto === "divida" ? "text-red-600" : "text-emerald-700")}>{brl(e.valor)}</b>
                      {e.compraId && <button onClick={() => pagarCompra(e)} className="rounded-lg bg-emerald-600 px-2 py-1 text-xs text-white hover:bg-emerald-700">Marcar pago</button>}
                    </li>))}</ul>
                </div>
              );
            })}
            <p className="text-[11px] text-gray-400">Se uma conta aqui já foi paga/recebida, dê a baixa no Conta Azul e clique em "Sincronizar com Conta Azul".</p>
          </div>
        );
      })()}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-gray-200 bg-white p-3"><p className="text-[11px] uppercase text-gray-400">Saldo em caixa hoje</p><p className="font-bold tabular-nums text-gray-900">{brl(saldo)}</p></div>
        <div className="rounded-xl border border-gray-200 bg-white p-3"><p className="text-[11px] uppercase text-gray-400">Entra no mês</p><p className="font-bold tabular-nums text-emerald-700">{brl(soma(doMes, "entrada"))}</p></div>
        <div className="rounded-xl border border-gray-200 bg-white p-3"><p className="text-[11px] uppercase text-gray-400">Sai no mês</p><p className="font-bold tabular-nums text-red-600">{brl(soma(doMes, "saida"))}</p></div>
        <div className="rounded-xl border border-gray-200 bg-white p-3"><p className="text-[11px] uppercase text-gray-400">Pior saldo do mês</p><p className={cn("font-bold tabular-nums", menor && menor[1] < 0 ? "text-red-600" : "text-gray-900")}>{menor ? brl(menor[1]) : "—"}</p>{menor && <p className="text-[11px] text-gray-400">em {new Date(`${menor[0]}T12:00:00Z`).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "UTC" })}</p>}</div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
        <div className="grid grid-cols-7 border-b border-gray-100 bg-gray-50 text-center text-[11px] font-semibold uppercase text-gray-400">{SEMANA.map((d) => <div key={d} className="py-1.5">{d}</div>)}</div>
        <div className="grid grid-cols-7">
          {celulas.map((k, i) => {
            if (!k) return <div key={`v${i}`} className="min-h-[76px] border-b border-r border-gray-50 bg-gray-50/40" />;
            const lista = porDia.get(k) ?? [];
            const ent = soma(lista, "entrada"), sai = soma(lista, "saida"), proj = projetado.get(k);
            return (
              <button key={k} onClick={() => setDia(k)} className={cn("min-h-[76px] border-b border-r border-gray-100 p-1.5 text-left align-top hover:bg-emerald-50/40", dia === k && "bg-emerald-50 ring-1 ring-inset ring-emerald-400")}>
                <span className={cn("text-xs font-semibold", k === hoje ? "rounded-full bg-[#1a6b2f] px-1.5 text-white" : "text-gray-700")}>{Number(k.slice(8))}</span>
                {ent > 0 && <p className="mt-0.5 text-[11px] font-medium tabular-nums text-emerald-700">+{curto(ent)}</p>}
                {sai > 0 && <p className="text-[11px] font-medium tabular-nums text-red-600">−{curto(sai)}</p>}
                {proj !== undefined && <p className={cn("mt-0.5 text-[10px] tabular-nums", proj < 0 ? "font-semibold text-red-600" : (ent > 0 || sai > 0) ? "text-gray-500" : "text-gray-300")}>saldo {curto(proj)}</p>}
              </button>
            );
          })}
        </div>
      </div>


      {dia && (
        <div className="rounded-2xl border border-gray-200 bg-white p-4">
          <p className="text-sm font-semibold text-gray-900">{new Date(`${dia}T12:00:00Z`).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long", timeZone: "UTC" })}</p>
          {doDia.length === 0 ? <p className="mt-2 text-sm text-gray-500">Nada com data neste dia.</p> : (
            <ul className="mt-2 divide-y divide-gray-100 text-sm">
              {doDia.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 py-2">
                  <div className="min-w-0"><p className="truncate">{e.descricao || "Sem descrição"}</p><p className={cn("text-xs", e.atrasado ? "text-red-600" : "text-gray-400")}>{e.origem}{e.atrasado ? " · vencida" : ""}{e.estimado ? " · estimado" : ""}</p></div>
                  <div className="flex shrink-0 items-center gap-2"><b className={cn("tabular-nums", e.tipo === "entrada" ? "text-emerald-700" : "text-red-600")}>{e.tipo === "entrada" ? "+" : "−"}{brl(e.valor)}</b>{e.compraId && <button onClick={() => pagarCompra(e)} className="rounded-lg bg-emerald-600 px-2 py-1 text-xs text-white hover:bg-emerald-700">Marcar pago</button>}</div>
                </li>
              ))}
            </ul>
          )}
          {projetado.get(dia) !== undefined && <p className="mt-2 text-xs text-gray-500">Saldo projetado ao fim do dia: <b className={cn(projetado.get(dia)! < 0 && "text-red-600")}>{brl(projetado.get(dia)!)}</b></p>}
        </div>
      )}
    </div>
  );
}
