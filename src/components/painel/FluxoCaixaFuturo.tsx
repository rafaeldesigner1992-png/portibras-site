import { Fragment, useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { casarContas } from "@/lib/conferenciaPagar";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const ymd = (d: Date) => d.toISOString().slice(0, 10);
type Ev = { id: string; dia: string; tipo: "entrada" | "saida"; origem: string; descricao: string; valor: number };
type Visao = "mes" | "trimestre" | "ano";
type Sim = { id: string; tipo: "entrada" | "saida"; valor: number; dia: string; descricao: string; repete: boolean };
const addDias = (d: string, n: number) => ymd(new Date(new Date(`${d}T12:00:00Z`).getTime() + n * 86400000));
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const dmy = (d: string) => d.split("-").reverse().join("/");

// Fluxo de caixa futuro: parte do saldo de hoje e soma o que tem data (Conta Azul a receber e a pagar, boletos das compras)
// e, se marcado, os gastos que se repetem todo mês (custos fixos, dívidas, pró-labore).
export function FluxoCaixaFuturo() {
  const [carregando, setCarregando] = useState(true);
  const [saldo, setSaldo] = useState(0);
  const [base, setBase] = useState<Ev[]>([]);
  type Item = { key: string; nome: string; detalhe: string; valor: number };
  const [fixosL, setFixosL] = useState<Item[]>([]);
  const [dividasL, setDividasL] = useState<Item[]>([]);
  const [distL, setDistL] = useState<Item[]>([]);
  // itens desmarcados dentro de cada grupo (ficam fora do cálculo)
  const [excl, setExcl] = useState<Set<string>>(new Set());
  const [popup, setPopup] = useState<"fixos" | "dividas" | "dist" | null>(null);
  const somar = (l: Item[]) => l.filter((i) => !excl.has(i.key)).reduce((t, i) => t + i.valor, 0);
  const fixos = useMemo(() => somar(fixosL), [fixosL, excl]); // eslint-disable-line react-hooks/exhaustive-deps
  const dividas = useMemo(() => somar(dividasL), [dividasL, excl]); // eslint-disable-line react-hooks/exhaustive-deps
  const dist = useMemo(() => somar(distL), [distL, excl]); // eslint-disable-line react-hooks/exhaustive-deps
  const [usarFixos, setUsarFixos] = useState(true);
  const [usarDividas, setUsarDividas] = useState(true);
  const [usarDist, setUsarDist] = useState(true);
  const [visao, setVisao] = useState<Visao>("mes");
  const [off, setOff] = useState(0);
  const [todosDias, setTodosDias] = useState(false);
  // Simulador: lançamentos hipotéticos (não são gravados)
  const [sims, setSims] = useState<Sim[]>([]);
  const [fTipo, setFTipo] = useState<"entrada" | "saida">("entrada");
  const [fValor, setFValor] = useState("");
  const [fDia, setFDia] = useState("");
  const [fDesc, setFDesc] = useState("");
  const [fRepete, setFRepete] = useState(false);
  const [verEm, setVerEm] = useState("");
  const hoje = useMemo(() => ymd(new Date()), []);
  // Em atraso fica FORA do fluxo; só entra o que for marcado aqui (e conta no dia de hoje)
  const [incluidos, setIncluidos] = useState<Set<string>>(new Set());
  const [abrirAtraso, setAbrirAtraso] = useState<"saida" | "entrada" | null>(null);
  const atrasados = useMemo(() => base.filter((e) => e.dia < hoje).sort((a, b) => (a.dia < b.dia ? -1 : 1)), [base, hoje]);
  const alternar = (id: string) => setIncluidos((s0) => { const n = new Set(s0); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  useEffect(() => {
    void (async () => {
      const limite = ymd(new Date(Date.now() + 1100 * 86400000));
      const [sal, pag, rec, comp, cf, dv] = await Promise.all([
        supabase.from("ca_saldos").select("saldo, ativo").limit(100),
        supabase.from("ca_contas_pagar").select("id, descricao, fornecedor_nome, valor, valor_pago, vencimento, pago_em, status").is("pago_em", null).lte("vencimento", limite).limit(5000),
        supabase.from("ca_cobrancas").select("id, descricao, cliente_nome, valor, valor_pago, vencimento, pago_em, status").is("pago_em", null).lte("vencimento", limite).limit(5000),
        supabase.from("financeiro_compras_pagar").select("id, descricao, fornecedor, valor, valor_pago, vencimento, status").eq("status", "pendente").lte("vencimento", limite).limit(5000),
        supabase.from("financeiro_custos_fixos").select("nome, categoria, valor_mensal, ativo").limit(500),
        supabase.from("financeiro_dividas").select("credor, parcela_mensal, valor_total, valor_pago, ativo").limit(500),
      ]);
      setSaldo((sal.data ?? []).filter((s: { ativo: boolean }) => s.ativo !== false).reduce((t, s: { saldo: number }) => t + (Number(s.saldo) || 0), 0));
      const ev: Ev[] = [];
      type L = { id: string; descricao?: string | null; fornecedor_nome?: string | null; cliente_nome?: string | null; fornecedor?: string | null; valor: number; valor_pago?: number | null; vencimento: string | null; status?: string | null };
      const pagL = (pag.data ?? []) as L[];
      for (const c of pagL) { if (c.vencimento && !/cancel|pago|paid/i.test(c.status ?? "")) ev.push({ id: `p${c.id}`, descricao: [c.descricao, c.fornecedor_nome].filter(Boolean).join(" · "), dia: c.vencimento.slice(0, 10), tipo: "saida", origem: "Contas a pagar (Conta Azul)", valor: Math.max((Number(c.valor) || 0) - (Number(c.valor_pago) || 0), 0) }); }
      for (const c of (rec.data ?? []) as L[]) { if (c.vencimento && !/cancel|pago|paid|recebid/i.test(c.status ?? "")) ev.push({ id: `r${c.id}`, descricao: [c.descricao, c.cliente_nome].filter(Boolean).join(" · "), dia: c.vencimento.slice(0, 10), tipo: "entrada", origem: "A receber (Conta Azul)", valor: Math.max((Number(c.valor) || 0) - (Number(c.valor_pago) || 0), 0) }); }
      const compL = (comp.data ?? []) as L[];
      const jaNoCA = casarContas(compL.map((c) => ({ id: String(c.id), valor: Number(c.valor) || 0, vencimento: c.vencimento })), pagL.map((c) => ({ id: String(c.id), valor: Number(c.valor) || 0, vencimento: c.vencimento })));
      for (const c of compL) { if (c.vencimento && !jaNoCA.has(String(c.id))) ev.push({ id: `c${c.id}`, descricao: [c.descricao, c.fornecedor].filter(Boolean).join(" · "), dia: c.vencimento.slice(0, 10), tipo: "saida", origem: "Boletos de compras (só no sistema)", valor: Math.max((Number(c.valor) || 0) - (Number(c.valor_pago) || 0), 0) }); }
      setBase(ev.filter((e) => e.valor > 0));
      const cfs = ((cf.data ?? []) as { nome: string; categoria: string | null; valor_mensal: number; ativo: boolean }[]).filter((c) => c.ativo);
      const ehDist = (c: { nome: string; categoria: string | null }) => /pessoal/i.test(c.categoria ?? "") || /pr[oó][- ]?labore|adiantamento|distribui/i.test(c.nome);
      const toItem = (c: { nome: string; categoria: string | null; valor_mensal: number }, i: number): Item => ({ key: `f${i}${c.nome}`, nome: c.nome, detalhe: c.categoria ?? "", valor: Number(c.valor_mensal) || 0 });
      setFixosL(cfs.filter((c) => !ehDist(c)).map(toItem));
      setDistL(cfs.filter(ehDist).map(toItem).map((i) => ({ ...i, key: `d${i.key}` })));
      setDividasL(((dv.data ?? []) as { credor?: string | null; parcela_mensal: number; valor_total: number; valor_pago: number; ativo: boolean }[]).filter((d) => d.ativo && Number(d.valor_pago) < Number(d.valor_total)).map((d, i) => ({ key: `v${i}${d.credor ?? ""}`, nome: d.credor ?? "Dívida", detalhe: `falta ${brl(Math.max(Number(d.valor_total) - Number(d.valor_pago), 0))}`, valor: Number(d.parcela_mensal) || 0 })));
      setCarregando(false);
    })();
  }, []);

  // Ajustes feitos direto no valor de um dia: itens desconsiderados e valores alterados (valem só para aquele lançamento/dia)
  const [ign, setIgn] = useState<Set<string>>(new Set());
  const [alt, setAlt] = useState<Record<string, number>>({});
  const [diaPop, setDiaPop] = useState<{ dia: string; col: "ent" | "sai" | "fixos" } | null>(null);

  // Todos os lançamentos individuais (com data) de hoje até 3 anos à frente
  const eventos = useMemo(() => {
    const fim = addDias(hoje, 1095);
    const out: { key: string; dia: string; col: "ent" | "sai" | "fixos"; nome: string; detalhe: string; valor: number }[] = [];
    for (const e of base) {
      if (e.dia < hoje && !incluidos.has(e.id)) continue;
      const d = e.dia < hoje ? hoje : e.dia; if (d > fim) continue;
      out.push({ key: e.id, dia: d, col: e.tipo === "entrada" ? "ent" : "sai", nome: e.descricao || e.origem, detalhe: e.origem + (e.dia < hoje ? ` · venceu em ${dmy(e.dia)}` : ""), valor: e.valor });
    }
    const grupos: [boolean, Item[], string][] = [[usarFixos, fixosL, "Custo fixo"], [usarDividas, dividasL, "Dívida"], [usarDist, distL, "Pró-labore/adiantamento"]];
    let m = hoje.slice(0, 7);
    while (m <= fim.slice(0, 7)) {
      const dia = m === hoje.slice(0, 7) ? (hoje > `${m}-10` ? hoje : `${m}-10`) : `${m}-10`;
      if (dia <= fim) for (const [on, lista, rot] of grupos) if (on) for (const i of lista) if (!excl.has(i.key) && i.valor > 0) out.push({ key: `${i.key}@${dia}`, dia, col: "fixos", nome: i.nome, detalhe: [rot, i.detalhe].filter(Boolean).join(" · "), valor: i.valor });
      const [y, mm] = m.split("-").map(Number); m = new Date(Date.UTC(y, mm, 1)).toISOString().slice(0, 7);
    }
    return out;
  }, [base, hoje, incluidos, usarFixos, usarDividas, usarDist, fixosL, dividasL, distL, excl]);

  // Série diária de hoje até 3 anos à frente: saldo real e saldo com a simulação
  const serie = useMemo(() => {
    const fim = addDias(hoje, 1095);
    const mapa = new Map<string, { ent: number; sai: number; fixos: number; sim: number }>();
    const get = (d: string) => { if (!mapa.has(d)) mapa.set(d, { ent: 0, sai: 0, fixos: 0, sim: 0 }); return mapa.get(d)!; };
    for (const ev of eventos) { if (ign.has(ev.key)) continue; get(ev.dia)[ev.col] += alt[ev.key] ?? ev.valor; }
    for (const sm of sims) {
      const alvo = sm.dia < hoje ? hoje : sm.dia;
      const sinal = sm.tipo === "entrada" ? 1 : -1;
      if (!sm.repete) { if (alvo <= fim) get(alvo).sim += sinal * sm.valor; continue; }
      const dd = Number(alvo.slice(8));
      let [y, mm] = alvo.slice(0, 7).split("-").map(Number);
      for (let i = 0; i < 40; i++) {
        const ult = new Date(Date.UTC(y, mm, 0)).getUTCDate();
        const dia = `${y}-${String(mm).padStart(2, "0")}-${String(Math.min(dd, ult)).padStart(2, "0")}`;
        if (dia > fim) break;
        if (dia >= hoje) get(dia).sim += sinal * sm.valor;
        mm += 1; if (mm > 12) { mm = 1; y += 1; }
      }
    }
    let acc = saldo, accSim = saldo;
    const out: { dia: string; ent: number; sai: number; fixos: number; sim: number; saldo: number; saldoSim: number }[] = [];
    for (let d = hoje; d <= fim; d = addDias(d, 1)) {
      const v = mapa.get(d) ?? { ent: 0, sai: 0, fixos: 0, sim: 0 };
      acc += v.ent - v.sai - v.fixos; accSim += v.ent - v.sai - v.fixos + v.sim;
      out.push({ dia: d, ...v, saldo: acc, saldoSim: accSim });
    }
    return out;
  }, [eventos, ign, alt, saldo, hoje, sims]);

  // Janela exibida: mês, trimestre ou ano (calendário), navegando para frente a partir do atual
  const janela = useMemo(() => {
    const [y0, m0] = [Number(hoje.slice(0, 4)), Number(hoje.slice(5, 7)) - 1];
    let ini: string, fimJ: string, rot: string;
    if (visao === "mes") {
      const idx = y0 * 12 + m0 + off, y = Math.floor(idx / 12), m = idx % 12;
      ini = `${y}-${String(m + 1).padStart(2, "0")}-01`; fimJ = ymd(new Date(Date.UTC(y, m + 1, 0))); rot = `${MESES[m]} de ${y}`;
    } else if (visao === "trimestre") {
      const idx = y0 * 4 + Math.floor(m0 / 3) + off, y = Math.floor(idx / 4), q = idx % 4;
      ini = `${y}-${String(q * 3 + 1).padStart(2, "0")}-01`; fimJ = ymd(new Date(Date.UTC(y, q * 3 + 3, 0))); rot = `${q + 1}º trimestre de ${y} (${MESES[q * 3].slice(0, 3)} a ${MESES[q * 3 + 2].slice(0, 3)})`;
    } else {
      const y = y0 + off; ini = `${y}-01-01`; fimJ = `${y}-12-31`; rot = String(y);
    }
    return { ini: ini < hoje ? hoje : ini, fim: fimJ, rot };
  }, [visao, off, hoje]);

  const linhasJanela = useMemo(() => serie.filter((r) => r.dia >= janela.ini && r.dia <= janela.fim), [serie, janela]);
  const comSim = sims.length > 0;
  const diasComItem = useMemo(() => new Set(eventos.map((e) => e.dia)), [eventos]);
  const linhas = todosDias ? linhasJanela : linhasJanela.filter((r) => r.ent || r.sai || r.fixos || r.sim || diasComItem.has(r.dia));
  const meses = useMemo(() => {
    const g: { mes: string; rows: typeof linhas; ent: number; sai: number; fixos: number; sim: number; saldo: number; saldoSim: number }[] = [];
    for (const r of linhas) {
      const mes = r.dia.slice(0, 7);
      let m = g[g.length - 1];
      if (!m || m.mes !== mes) { m = { mes, rows: [], ent: 0, sai: 0, fixos: 0, sim: 0, saldo: 0, saldoSim: 0 }; g.push(m); }
      m.rows.push(r); m.ent += r.ent; m.sai += r.sai; m.fixos += r.fixos; m.sim += r.sim;
    }
    for (const m of g) { const ult = [...linhasJanela].reverse().find((r) => r.dia.slice(0, 7) === m.mes); m.saldo = ult?.saldo ?? 0; m.saldoSim = ult?.saldoSim ?? 0; }
    return g;
  }, [linhas, linhasJanela]);

  const totEnt = linhasJanela.reduce((t, r) => t + r.ent, 0), totSai = linhasJanela.reduce((t, r) => t + r.sai + r.fixos, 0), totSim = linhasJanela.reduce((t, r) => t + r.sim, 0);
  const pior = linhasJanela.reduce<{ dia: string; saldo: number } | null>((m, r) => { const v = comSim ? r.saldoSim : r.saldo; return !m || v < m.saldo ? { dia: r.dia, saldo: v } : m; }, null);
  const max = Math.max(1, ...linhasJanela.map((r) => Math.abs(comSim ? r.saldoSim : r.saldo)));
  const nomeMes = (k: string) => `${MESES[Number(k.slice(5)) - 1]} de ${k.slice(0, 4)}`;
  const ultimoDia = serie[serie.length - 1]?.dia ?? hoje;
  const pontoVerEm = verEm && verEm >= hoje && verEm <= ultimoDia ? serie.find((r) => r.dia === verEm) : undefined;

  function adicionarSim() {
    const v = Number(fValor.replace(/\./g, "").replace(",", "."));
    if (!(v > 0) || !fDia) return alert("Informe um valor maior que zero e a data.");
    setSims((l) => [...l, { id: `${Date.now()}${l.length}`, tipo: fTipo, valor: v, dia: fDia, descricao: fDesc.trim(), repete: fRepete }]);
    setFValor(""); setFDesc(""); setFRepete(false);
  }

  if (carregando) return <div className="flex items-center gap-2 p-6 text-sm text-gray-500"><Loader2 className="h-4 w-4 animate-spin" /> Montando o fluxo de caixa…</div>;
  const celula = (dia: string, col: "ent" | "sai" | "fixos", v: number) => {
    const itens = eventos.filter((e) => e.dia === dia && e.col === col);
    if (itens.length === 0) return v ? brl(v) : "—";
    const mexido = itens.some((e) => ign.has(e.key) || alt[e.key] !== undefined);
    return <button onClick={() => setDiaPop({ dia, col })} title="Clique para ver o que compõe este valor" className={cn("rounded px-1 underline decoration-dotted underline-offset-2 hover:bg-black/5", mexido && "bg-yellow-100/60")}>{v ? brl(v) : "R$ 0,00"}{mexido ? " ✎" : ""}</button>;
  };
  const lb = (v: number, cls = "") => <span className={cn("tabular-nums", v < 0 ? "text-red-600" : cls || "text-gray-900")}>{brl(v)}</span>;
  return (
    <div className="space-y-4">
      {/* Simulador: antes de tudo */}
      <div className="rounded-2xl border border-blue-200 bg-blue-50/60 p-4">
        <p className="text-sm font-semibold text-blue-900">Simulador — como ficaria o caixa se…</p>
        <p className="mb-3 text-xs text-blue-800">Lance qualquer entrada ou retirada para ver o efeito em cada dia. Nada é gravado: some ao sair da tela.</p>
        <div className="flex flex-wrap items-end gap-2">
          <select value={fTipo} onChange={(e) => setFTipo(e.target.value as "entrada" | "saida")} className="rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-sm">
            <option value="entrada">Entrada</option><option value="saida">Retirada</option>
          </select>
          <input value={fValor} onChange={(e) => setFValor(e.target.value)} inputMode="decimal" placeholder="Valor (ex.: 5.000,00)" className="w-40 rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-sm" />
          <input type="date" value={fDia} min={hoje} onChange={(e) => setFDia(e.target.value)} className="rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-sm" />
          <input value={fDesc} onChange={(e) => setFDesc(e.target.value)} placeholder="Descrição (opcional)" className="min-w-[160px] flex-1 rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-sm" />
          <label className="flex items-center gap-1.5 text-xs text-gray-700"><input type="checkbox" checked={fRepete} onChange={(e) => setFRepete(e.target.checked)} /> Repetir todo mês</label>
          <button onClick={adicionarSim} className="rounded-lg bg-blue-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-800">Adicionar</button>
        </div>
        {sims.length > 0 && (
          <div className="mt-3 space-y-1">
            {sims.map((sm) => (
              <div key={sm.id} className="flex items-center gap-2 rounded-lg bg-white px-2 py-1 text-xs">
                <span className={cn("w-16 font-semibold", sm.tipo === "entrada" ? "text-emerald-700" : "text-red-600")}>{sm.tipo === "entrada" ? "Entrada" : "Retirada"}</span>
                <span className="tabular-nums font-semibold">{brl(sm.valor)}</span>
                <span className="text-gray-500">{dmy(sm.dia)}{sm.repete ? " e todo mês" : ""}</span>
                <span className="min-w-0 flex-1 truncate text-gray-600">{sm.descricao}</span>
                <button onClick={() => setSims((l) => l.filter((x) => x.id !== sm.id))} className="text-gray-400 hover:text-red-600">remover</button>
              </div>
            ))}
            <button onClick={() => setSims([])} className="text-xs text-blue-700 underline">Limpar simulação</button>
          </div>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-blue-100 pt-3 text-sm">
          <span className="text-gray-700">Ver o saldo em</span>
          <input type="date" value={verEm} min={hoje} max={ultimoDia} onChange={(e) => setVerEm(e.target.value)} className="rounded-lg border border-gray-300 bg-white px-2 py-1 text-sm" />
          {pontoVerEm ? (
            <span className="text-gray-700">Real: <strong>{lb(pontoVerEm.saldo)}</strong>{comSim && <> · Com a simulação: <strong>{lb(pontoVerEm.saldoSim)}</strong> ({brl(pontoVerEm.saldoSim - pontoVerEm.saldo)})</>}</span>
          ) : <span className="text-xs text-gray-500">Escolha uma data de hoje até {dmy(ultimoDia)}.</span>}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {(["mes", "trimestre", "ano"] as Visao[]).map((v) => <button key={v} onClick={() => { setVisao(v); setOff(0); }} className={cn("rounded-full border px-3 py-1.5 text-xs font-semibold", visao === v ? "border-[#1a6b2f] bg-[#1a6b2f] text-white" : "border-gray-200 bg-white text-gray-600")}>{v === "mes" ? "Mês" : v === "trimestre" ? "Trimestre" : "Ano"}</button>)}
          <button disabled={off <= 0} onClick={() => setOff((o) => o - 1)} className="rounded-full border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-gray-600 disabled:opacity-30">‹</button>
          <span className="text-sm font-semibold capitalize text-gray-800">{janela.rot}</span>
          <button disabled={janela.fim >= ultimoDia} onClick={() => setOff((o) => o + 1)} className="rounded-full border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-gray-600 disabled:opacity-30">›</button>
          <label className="ml-2 flex items-center gap-1.5 text-xs text-gray-600"><input type="checkbox" checked={todosDias} onChange={(e) => setTodosDias(e.target.checked)} /> Mostrar dias sem movimento</label>
        </div>
        <div className="flex flex-wrap gap-3 text-xs text-gray-600">
          {([["fixos", "Custos fixos", usarFixos, setUsarFixos, fixos, fixosL], ["dividas", "Dívidas", usarDividas, setUsarDividas, dividas, dividasL], ["dist", "Pró-labore e adiantamento", usarDist, setUsarDist, dist, distL]] as const).map(([k, nome, on, setOn, val, lista]) => (
            <span key={k} className="flex items-center gap-1.5">
              <input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} />
              <button onClick={() => setPopup(k)} className="underline decoration-dotted underline-offset-2 hover:text-gray-900" title="Ver o que está incluído">{nome} ({brl(val)}/mês · {lista.filter((i) => !excl.has(i.key)).length}/{lista.length})</button>
            </span>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-gray-200 bg-white p-3"><p className="text-[11px] uppercase text-gray-400">Saldo hoje</p><p className="font-bold tabular-nums text-gray-900">{brl(saldo)}</p></div>
        <div className="rounded-xl border border-gray-200 bg-white p-3"><p className="text-[11px] uppercase text-gray-400">Entra no período</p><p className="font-bold tabular-nums text-emerald-700">{brl(totEnt)}</p>{totSim > 0 && <p className="text-[10px] text-blue-600">+ simulação</p>}</div>
        <div className="rounded-xl border border-gray-200 bg-white p-3"><p className="text-[11px] uppercase text-gray-400">Sai no período</p><p className="font-bold tabular-nums text-red-600">{brl(totSai)}</p></div>
        <div className="rounded-xl border border-gray-200 bg-white p-3"><p className="text-[11px] uppercase text-gray-400">Pior saldo{comSim ? " (simulado)" : ""}</p><p className={cn("font-bold tabular-nums", pior && pior.saldo < 0 ? "text-red-600" : "text-gray-900")}>{pior ? brl(pior.saldo) : "—"}</p>{pior && <p className="text-[10px] text-gray-400">em {dmy(pior.dia)}</p>}</div>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {(["saida", "entrada"] as const).map((tp) => {
          const lista = atrasados.filter((e) => e.tipo === tp);
          const total = lista.reduce((t, e) => t + e.valor, 0);
          const sel = lista.filter((e) => incluidos.has(e.id)).reduce((t, e) => t + e.valor, 0);
          const aberto = abrirAtraso === tp;
          return (
            <div key={tp} className="rounded-xl border border-gray-200 bg-white">
              <button onClick={() => setAbrirAtraso(aberto ? null : tp)} className="flex w-full items-center justify-between p-3 text-left">
                <span>
                  <span className="block text-[11px] uppercase text-gray-400">{tp === "saida" ? "Dívidas em atraso (fora do fluxo)" : "A receber em atraso (fora do fluxo)"}</span>
                  <span className={cn("font-bold tabular-nums", tp === "saida" ? "text-red-600" : "text-emerald-700")}>{brl(total)}</span>
                  <span className="ml-2 text-[11px] text-gray-400">{lista.length} lançamento(s){sel > 0 ? ` · ${brl(sel)} incluído no cálculo` : ""}</span>
                </span>
                <span className="text-xs text-gray-400">{aberto ? "recolher" : "ver e escolher"}</span>
              </button>
              {aberto && (
                <div className="max-h-72 overflow-y-auto border-t border-gray-100 p-2">
                  <p className="px-1 pb-2 text-[11px] text-gray-500">Marque só o que você quer que entre no cálculo do fluxo (conta como hoje).</p>
                  {lista.length === 0 ? <p className="px-1 py-3 text-xs text-gray-400">Nada em atraso.</p> : lista.map((e) => (
                    <label key={e.id} className="flex cursor-pointer items-center gap-2 rounded-lg px-1 py-1.5 text-xs hover:bg-gray-50">
                      <input type="checkbox" checked={incluidos.has(e.id)} onChange={() => alternar(e.id)} />
                      <span className="w-20 shrink-0 text-gray-400">{e.dia.split("-").reverse().join("/")}</span>
                      <span className="min-w-0 flex-1 truncate text-gray-700">{e.descricao || e.origem}</span>
                      <span className="shrink-0 font-semibold tabular-nums text-gray-900">{brl(e.valor)}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white">
        <table className="w-full text-sm">
          <thead><tr className="border-b border-gray-100 bg-gray-50 text-left text-[11px] uppercase text-gray-400"><th className="px-3 py-2">Dia</th><th className="px-3 py-2 text-right">Entra</th><th className="px-3 py-2 text-right">Sai (com data)</th><th className="px-3 py-2 text-right">Gastos mensais</th>{comSim && <th className="px-3 py-2 text-right text-blue-600">Simulação</th>}<th className="px-3 py-2 text-right">Saldo{comSim ? " simulado" : " projetado"}</th><th className="w-40 px-3 py-2" /></tr></thead>
          <tbody>
            {meses.length === 0 && <tr><td colSpan={7} className="px-3 py-6 text-center text-sm text-gray-400">Sem movimentos neste período.</td></tr>}
            {meses.map((m) => (
              <Fragment key={m.mes}>
                {visao !== "mes" && (
                  <tr key={`h${m.mes}`} className="border-b border-gray-100 bg-gray-50/80">
                    <td className="px-3 py-2 text-xs font-bold capitalize text-gray-800">{nomeMes(m.mes)}</td>
                    <td className="px-3 py-2 text-right text-xs font-semibold tabular-nums text-emerald-700">{m.ent ? brl(m.ent) : "—"}</td>
                    <td className="px-3 py-2 text-right text-xs font-semibold tabular-nums text-red-600">{m.sai ? brl(m.sai) : "—"}</td>
                    <td className="px-3 py-2 text-right text-xs font-semibold tabular-nums text-orange-600">{m.fixos ? brl(m.fixos) : "—"}</td>
                    {comSim && <td className="px-3 py-2 text-right text-xs font-semibold tabular-nums text-blue-600">{m.sim ? brl(m.sim) : "—"}</td>}
                    <td className="px-3 py-2 text-right text-xs font-bold">{lb(comSim ? m.saldoSim : m.saldo)}</td>
                    <td className="px-3 py-2 text-[10px] text-gray-400">saldo no fim do mês</td>
                  </tr>
                )}
                {m.rows.map((r) => {
                  const sd = comSim ? r.saldoSim : r.saldo;
                  const dt = new Date(`${r.dia}T12:00:00Z`);
                  return (
                    <tr key={r.dia} className="border-b border-gray-50">
                      <td className="px-3 py-1.5 font-medium text-gray-800">{r.dia.slice(8)}/{r.dia.slice(5, 7)} <span className="text-[11px] font-normal text-gray-400">{dt.toLocaleDateString("pt-BR", { weekday: "short", timeZone: "UTC" })}</span></td>
                      <td className="px-3 py-1.5 text-right tabular-nums text-emerald-700">{celula(r.dia, "ent", r.ent)}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums text-red-600">{celula(r.dia, "sai", r.sai)}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums text-orange-600">{celula(r.dia, "fixos", r.fixos)}</td>
                      {comSim && <td className={cn("px-3 py-1.5 text-right tabular-nums", r.sim < 0 ? "text-red-600" : "text-blue-600")}>{r.sim ? brl(r.sim) : "—"}</td>}
                      <td className={cn("px-3 py-1.5 text-right font-semibold tabular-nums", sd < 0 ? "text-red-600" : "text-gray-900")}>{brl(sd)}</td>
                      <td className="px-3 py-1.5"><div className="h-2 rounded-full bg-gray-100"><div className={cn("h-2 rounded-full", sd < 0 ? "bg-red-400" : "bg-emerald-500")} style={{ width: `${Math.min(100, (Math.abs(sd) / max) * 100)}%` }} /></div></td>
                    </tr>
                  );
                })}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-gray-500">Só entram valores que já têm data: contas a receber e a pagar do Conta Azul e boletos das compras que ainda não estão lançados lá (os que já estão no Conta Azul não contam duas vezes). Vendas futuras ainda não faturadas não entram. O que está em atraso fica fora do cálculo até você marcar nos cartões acima. Quanto mais longe o período, mais o resultado depende de lançamentos que você ainda vai fazer.</p>
      {diaPop && (() => {
        const itens = eventos.filter((e) => e.dia === diaPop.dia && e.col === diaPop.col);
        const rot = diaPop.col === "ent" ? "Entradas" : diaPop.col === "sai" ? "Saídas com data" : "Gastos mensais";
        const efetivo = (e: { key: string; valor: number }) => (ign.has(e.key) ? 0 : alt[e.key] ?? e.valor);
        const total = itens.reduce((t, e) => t + efetivo(e), 0);
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setDiaPop(null)}>
            <div className="flex max-h-[80vh] w-full max-w-xl flex-col rounded-2xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between border-b border-gray-100 px-5 py-3">
                <div><h3 className="font-semibold text-gray-900">{rot} · {dmy(diaPop.dia)}</h3><p className="text-xs text-gray-500">Desmarque para desconsiderar ou digite outro valor. Vale só para este lançamento neste dia.</p></div>
                <button onClick={() => setDiaPop(null)} className="text-xl leading-none text-gray-400 hover:text-gray-700">×</button>
              </div>
              <div className="overflow-y-auto px-3 py-2">
                {itens.map((e) => {
                  const off = ign.has(e.key), mudou = alt[e.key] !== undefined;
                  return (
                    <div key={e.key} className="flex items-center gap-2 rounded-lg px-2 py-2 text-sm hover:bg-gray-50">
                      <input type="checkbox" checked={!off} onChange={() => setIgn((x) => { const n = new Set(x); if (n.has(e.key)) n.delete(e.key); else n.add(e.key); return n; })} />
                      <span className="min-w-0 flex-1"><span className={cn("block truncate", off ? "text-gray-300 line-through" : "text-gray-800")}>{e.nome}</span><span className="block truncate text-[11px] text-gray-400">{e.detalhe}</span></span>
                      <input
                        key={`${e.key}-${mudou}`}
                        defaultValue={(alt[e.key] ?? e.valor).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        disabled={off}
                        inputMode="decimal"
                        onBlur={(ev) => {
                          const v = Number(ev.target.value.replace(/\./g, "").replace(",", "."));
                          if (!(v >= 0)) return;
                          setAlt((a) => { const n = { ...a }; if (Math.abs(v - e.valor) < 0.005) delete n[e.key]; else n[e.key] = v; return n; });
                        }}
                        className={cn("w-28 rounded-lg border px-2 py-1 text-right text-sm tabular-nums", mudou ? "border-yellow-400 bg-yellow-50" : "border-gray-200", off && "opacity-40")}
                      />
                      {mudou && <button onClick={() => setAlt((a) => { const n = { ...a }; delete n[e.key]; return n; })} className="text-[11px] text-blue-600 underline" title={`Valor original ${brl(e.valor)}`}>original</button>}
                    </div>
                  );
                })}
              </div>
              <div className="flex items-center justify-between border-t border-gray-100 px-5 py-3 text-sm">
                <span className="text-gray-500">Total do dia no cálculo</span>
                <strong className="tabular-nums">{brl(total)}</strong>
              </div>
            </div>
          </div>
        );
      })()}
      {popup && (() => {
        const lista = popup === "fixos" ? fixosL : popup === "dividas" ? dividasL : distL;
        const titulo = popup === "fixos" ? "Custos fixos" : popup === "dividas" ? "Dívidas (parcela mensal)" : "Pró-labore e adiantamento";
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setPopup(null)}>
            <div className="flex max-h-[80vh] w-full max-w-lg flex-col rounded-2xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between border-b border-gray-100 px-5 py-3">
                <div><h3 className="font-semibold text-gray-900">{titulo}</h3><p className="text-xs text-gray-500">Desmarque o que não deve entrar no cálculo. Cada valor cai uma vez por mês.</p></div>
                <button onClick={() => setPopup(null)} className="text-xl leading-none text-gray-400 hover:text-gray-700">×</button>
              </div>
              <div className="overflow-y-auto px-3 py-2">
                {lista.length === 0 ? <p className="p-4 text-sm text-gray-400">Nenhum item cadastrado.</p> : lista.map((i) => (
                  <label key={i.key} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-2 text-sm hover:bg-gray-50">
                    <input type="checkbox" checked={!excl.has(i.key)} onChange={() => setExcl((x) => { const n = new Set(x); if (n.has(i.key)) n.delete(i.key); else n.add(i.key); return n; })} />
                    <span className="min-w-0 flex-1"><span className="block truncate text-gray-800">{i.nome}</span>{i.detalhe && <span className="block truncate text-[11px] text-gray-400">{i.detalhe}</span>}</span>
                    <span className={cn("shrink-0 font-semibold tabular-nums", excl.has(i.key) ? "text-gray-300 line-through" : "text-gray-900")}>{brl(i.valor)}</span>
                  </label>
                ))}
              </div>
              <div className="flex items-center justify-between border-t border-gray-100 px-5 py-3 text-sm">
                <span className="text-gray-500">Total no cálculo</span>
                <strong className="tabular-nums">{brl(somar(lista))}/mês</strong>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
