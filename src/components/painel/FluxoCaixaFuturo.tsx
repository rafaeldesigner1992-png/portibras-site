import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { casarContas } from "@/lib/conferenciaPagar";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const ymd = (d: Date) => d.toISOString().slice(0, 10);
type Ev = { id: string; dia: string; tipo: "entrada" | "saida"; origem: string; descricao: string; valor: number };
type Horizonte = "30d" | "90d" | "12m" | "36m";
const HORIZ: Record<Horizonte, { rotulo: string; dias: number }> = { "30d": { rotulo: "Próximos 30 dias", dias: 30 }, "90d": { rotulo: "Próximos 90 dias", dias: 90 }, "12m": { rotulo: "Próximos 12 meses", dias: 365 }, "36m": { rotulo: "Próximos 3 anos", dias: 1095 } };

// Fluxo de caixa futuro: parte do saldo de hoje e soma o que tem data (Conta Azul a receber e a pagar, boletos das compras)
// e, se marcado, os gastos que se repetem todo mês (custos fixos, dívidas, pró-labore).
export function FluxoCaixaFuturo() {
  const [carregando, setCarregando] = useState(true);
  const [saldo, setSaldo] = useState(0);
  const [base, setBase] = useState<Ev[]>([]);
  const [fixos, setFixos] = useState(0);
  const [dividas, setDividas] = useState(0);
  const [dist, setDist] = useState(0);
  const [usarFixos, setUsarFixos] = useState(true);
  const [usarDividas, setUsarDividas] = useState(true);
  const [usarDist, setUsarDist] = useState(true);
  const [horiz, setHoriz] = useState<Horizonte>("90d");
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
        supabase.from("financeiro_dividas").select("parcela_mensal, valor_total, valor_pago, ativo").limit(500),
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
      setFixos(cfs.filter((c) => !ehDist(c)).reduce((t, c) => t + (Number(c.valor_mensal) || 0), 0));
      setDist(cfs.filter(ehDist).reduce((t, c) => t + (Number(c.valor_mensal) || 0), 0));
      setDividas(((dv.data ?? []) as { parcela_mensal: number; valor_total: number; valor_pago: number; ativo: boolean }[]).filter((d) => d.ativo && Number(d.valor_pago) < Number(d.valor_total)).reduce((t, d) => t + (Number(d.parcela_mensal) || 0), 0));
      setCarregando(false);
    })();
  }, []);

  const periodos = useMemo(() => {
    const dias = HORIZ[horiz].dias;
    const fim = ymd(new Date(Date.now() + dias * 86400000));
    const porMes = dias > 120;
    const chave = (d: string) => (porMes ? d.slice(0, 7) : `${d.slice(0, 7)}-S${Math.min(Math.floor((Number(d.slice(8)) - 1) / 7) + 1, 4)}`);
    const mapa = new Map<string, { ent: number; sai: number; fixos: number }>();
    const get = (k: string) => { if (!mapa.has(k)) mapa.set(k, { ent: 0, sai: 0, fixos: 0 }); return mapa.get(k)!; };
    // períodos vazios também aparecem
    for (let t = new Date(`${hoje}T12:00:00Z`); ymd(t) <= fim; t.setUTCDate(t.getUTCDate() + (porMes ? 28 : 7))) get(chave(ymd(t)));
    for (const e of base) { if (e.dia < hoje && !incluidos.has(e.id)) continue; const d = e.dia < hoje ? hoje : e.dia; if (d > fim) continue; const p = get(chave(d)); if (e.tipo === "entrada") p.ent += e.valor; else p.sai += e.valor; }
    // gastos recorrentes: uma vez por mês
    const recorrente = (usarFixos ? fixos : 0) + (usarDividas ? dividas : 0) + (usarDist ? dist : 0);
    if (recorrente > 0) {
      for (let m = hoje.slice(0, 7); `${m}-28` <= fim || m === fim.slice(0, 7); ) {
        const dia = m === hoje.slice(0, 7) ? (hoje > `${m}-10` ? hoje : `${m}-10`) : `${m}-10`;
        if (dia <= fim) get(chave(dia)).fixos += recorrente;
        const [y, mm] = m.split("-").map(Number); m = new Date(Date.UTC(y, mm, 1)).toISOString().slice(0, 7);
        if (m > fim.slice(0, 7)) break;
      }
    }
    let acc = saldo;
    return [...mapa.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, v]) => { acc += v.ent - v.sai - v.fixos; return { k, ...v, saldo: acc }; });
  }, [base, saldo, fixos, dividas, dist, usarFixos, usarDividas, usarDist, horiz, hoje, incluidos]);

  const rotulo = (k: string) => {
    const [y, m, s] = k.split("-"); const nome = new Date(Date.UTC(Number(y), Number(m) - 1, 1)).toLocaleDateString("pt-BR", { month: "short", year: "2-digit", timeZone: "UTC" });
    return s ? `${nome} · sem. ${s.slice(1)}` : nome;
  };
  const totEnt = periodos.reduce((t, p) => t + p.ent, 0), totSai = periodos.reduce((t, p) => t + p.sai + p.fixos, 0);
  const pior = periodos.reduce<{ k: string; saldo: number } | null>((m, p) => (!m || p.saldo < m.saldo ? { k: p.k, saldo: p.saldo } : m), null);
  const max = Math.max(1, ...periodos.map((p) => Math.abs(p.saldo)));

  if (carregando) return <div className="flex items-center gap-2 p-6 text-sm text-gray-500"><Loader2 className="h-4 w-4 animate-spin" /> Montando o fluxo de caixa…</div>;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">{(Object.keys(HORIZ) as Horizonte[]).map((h) => <button key={h} onClick={() => setHoriz(h)} className={cn("rounded-full border px-3 py-1.5 text-xs font-semibold", horiz === h ? "border-[#1a6b2f] bg-[#1a6b2f] text-white" : "border-gray-200 bg-white text-gray-600")}>{HORIZ[h].rotulo}</button>)}</div>
        <div className="flex flex-wrap gap-3 text-xs text-gray-600">
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={usarFixos} onChange={(e) => setUsarFixos(e.target.checked)} /> Custos fixos ({brl(fixos)}/mês)</label>
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={usarDividas} onChange={(e) => setUsarDividas(e.target.checked)} /> Dívidas ({brl(dividas)}/mês)</label>
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={usarDist} onChange={(e) => setUsarDist(e.target.checked)} /> Pró-labore e adiantamento ({brl(dist)}/mês)</label>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-gray-200 bg-white p-3"><p className="text-[11px] uppercase text-gray-400">Saldo hoje</p><p className="font-bold tabular-nums text-gray-900">{brl(saldo)}</p></div>
        <div className="rounded-xl border border-gray-200 bg-white p-3"><p className="text-[11px] uppercase text-gray-400">Entra no período</p><p className="font-bold tabular-nums text-emerald-700">{brl(totEnt)}</p></div>
        <div className="rounded-xl border border-gray-200 bg-white p-3"><p className="text-[11px] uppercase text-gray-400">Sai no período</p><p className="font-bold tabular-nums text-red-600">{brl(totSai)}</p></div>
        <div className="rounded-xl border border-gray-200 bg-white p-3"><p className="text-[11px] uppercase text-gray-400">Pior saldo</p><p className={cn("font-bold tabular-nums", pior && pior.saldo < 0 ? "text-red-600" : "text-gray-900")}>{pior ? brl(pior.saldo) : "—"}</p>{pior && <p className="text-[10px] text-gray-400">{rotulo(pior.k)}</p>}</div>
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
          <thead><tr className="border-b border-gray-100 bg-gray-50 text-left text-[11px] uppercase text-gray-400"><th className="px-3 py-2">Período</th><th className="px-3 py-2 text-right">Entra</th><th className="px-3 py-2 text-right">Sai (com data)</th><th className="px-3 py-2 text-right">Gastos mensais</th><th className="px-3 py-2 text-right">Saldo projetado</th><th className="w-32 px-3 py-2" /></tr></thead>
          <tbody>
            {periodos.map((p) => (
              <tr key={p.k} className="border-b border-gray-50">
                <td className="px-3 py-2 font-medium capitalize text-gray-800">{rotulo(p.k)}</td>
                <td className="px-3 py-2 text-right tabular-nums text-emerald-700">{p.ent ? brl(p.ent) : "—"}</td>
                <td className="px-3 py-2 text-right tabular-nums text-red-600">{p.sai ? brl(p.sai) : "—"}</td>
                <td className="px-3 py-2 text-right tabular-nums text-orange-600">{p.fixos ? brl(p.fixos) : "—"}</td>
                <td className={cn("px-3 py-2 text-right font-semibold tabular-nums", p.saldo < 0 ? "text-red-600" : "text-gray-900")}>{brl(p.saldo)}</td>
                <td className="px-3 py-2"><div className="h-2 rounded-full bg-gray-100"><div className={cn("h-2 rounded-full", p.saldo < 0 ? "bg-red-400" : "bg-emerald-500")} style={{ width: `${Math.min(100, (Math.abs(p.saldo) / max) * 100)}%` }} /></div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-gray-500">Só entram valores que já têm data: contas a receber e a pagar do Conta Azul e boletos das compras que ainda não estão lançados lá (os que já estão no Conta Azul não contam duas vezes). Vendas futuras ainda não faturadas não entram. O que está em atraso fica fora do cálculo até você marcar nos cartões acima. Quanto mais longe o período, mais o resultado depende de lançamentos que você ainda vai fazer.</p>
    </div>
  );
}
