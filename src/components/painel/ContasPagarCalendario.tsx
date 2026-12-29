import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { casarContas } from "@/lib/conferenciaPagar";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const dmy = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const FECHADO = /cancel|pago|paid|quitad|liquid|acquit|settled|conclu/i;
type Conta = { id: string; origem: "sistema" | "ca"; descricao: string; valor: number; vencimento: string; vencida: boolean };

// Calendário só do que ainda precisa ser pago: boletos lançados nas compras + contas a pagar em aberto do Conta Azul.
export function ContasPagarCalendario() {
  const hoje = ymd(new Date(Date.now() - 3 * 3600000));
  const [mes, setMes] = useState(hoje.slice(0, 7));
  const [dia, setDia] = useState<string | null>(hoje);
  const [contas, setContas] = useState<Conta[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [antigas, setAntigas] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    const [a, b] = await Promise.all([
      supabase.from("financeiro_compras_pagar").select("id,descricao,fornecedor,valor,valor_pago,vencimento").eq("status", "pendente").limit(3000),
      supabase.from("ca_contas_pagar").select("id,descricao,fornecedor_nome,valor,valor_pago,vencimento,pago_em,status").is("pago_em", null).limit(5000),
    ]);
    if (a.error || b.error) setErro((a.error ?? b.error)!.message);
    const sis = ((a.data ?? []) as { id: string; descricao: string | null; fornecedor: string | null; valor: number; valor_pago: number | null; vencimento: string | null }[]).filter((x) => x.vencimento);
    const ca = ((b.data ?? []) as { id: string; descricao: string | null; fornecedor_nome: string | null; valor: number; valor_pago: number | null; vencimento: string | null; status: string | null }[]).filter((x) => x.vencimento && !FECHADO.test(x.status ?? ""));
    // boleto do sistema que já está no Conta Azul aparece uma vez só (mostra o do sistema, que permite marcar como pago)
    const m = casarContas(sis.map((s) => ({ id: s.id, valor: Number(s.valor) || 0, vencimento: s.vencimento })), ca.map((c) => ({ id: String(c.id), valor: Number(c.valor) || 0, vencimento: c.vencimento })));
    const usadasCA = new Set(m.values());
    const out: Conta[] = [];
    for (const s of sis) out.push({ id: s.id, origem: "sistema", descricao: [s.descricao, s.fornecedor].filter(Boolean).join(" · ") || "Boleto", valor: Math.max((Number(s.valor) || 0) - (Number(s.valor_pago) || 0), 0), vencimento: s.vencimento!, vencida: s.vencimento! < hoje });
    for (const c of ca) { if (usadasCA.has(String(c.id))) continue; out.push({ id: String(c.id), origem: "ca", descricao: [c.descricao, c.fornecedor_nome].filter(Boolean).join(" · ") || "Conta a pagar", valor: Math.max((Number(c.valor) || 0) - (Number(c.valor_pago) || 0), 0), vencimento: c.vencimento!, vencida: c.vencimento! < hoje }); }
    setContas(out.filter((c) => c.valor > 0));
    setCarregando(false);
  }, [hoje]);
  useEffect(() => { void carregar(); }, [carregar]);

  const limiteAntigo = ymd(new Date(Date.now() - 45 * 86400000));
  const visiveis = useMemo(() => contas.filter((c) => antigas || c.vencimento >= limiteAntigo), [contas, antigas, limiteAntigo]);
  const ocultas = contas.length - visiveis.length;
  const porDia = useMemo(() => { const m = new Map<string, Conta[]>(); visiveis.forEach((c) => m.set(c.vencimento, [...(m.get(c.vencimento) ?? []), c])); return m; }, [visiveis]);

  const [y, mm] = mes.split("-").map(Number);
  const primeiro = new Date(Date.UTC(y, mm - 1, 1)); const diasMes = new Date(Date.UTC(y, mm, 0)).getUTCDate();
  const celulas: (string | null)[] = [...Array(primeiro.getUTCDay()).fill(null), ...Array.from({ length: diasMes }, (_, i) => `${mes}-${String(i + 1).padStart(2, "0")}`)];
  const mover = (n: number) => setMes(new Date(Date.UTC(y, mm - 1 + n, 1)).toISOString().slice(0, 7));
  const totalMes = visiveis.filter((c) => c.vencimento.startsWith(mes)).reduce((t, c) => t + c.valor, 0);
  const vencidas = visiveis.filter((c) => c.vencida);
  const noDia = dia ? (porDia.get(dia) ?? []) : [];
  const nomeMes = new Date(Date.UTC(y, mm - 1, 1)).toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });

  async function pagar(c: Conta) {
    if (c.origem !== "sistema") return;
    if (!confirm(`Marcar como pago?\n${c.descricao}\n${brl(c.valor)}`)) return;
    await supabase.from("financeiro_compras_pagar").update({ status: "pago", pago_em: hoje, valor_pago: c.valor, atualizado_em: new Date().toISOString() }).eq("id", c.id);
    setContas((l) => l.filter((x) => x.id !== c.id));
  }

  if (carregando) return <div className="flex items-center gap-2 p-6 text-sm text-gray-500"><Loader2 className="h-4 w-4 animate-spin" /> Carregando…</div>;
  return (
    <div className="space-y-4">
      {erro && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-700">Não consegui ler tudo: {erro}</p>}
      <div className="grid grid-cols-2 gap-3 text-center sm:grid-cols-3">
        <div className="rounded-xl border border-gray-200 bg-white p-3"><p className="text-[11px] uppercase text-gray-500">A pagar em {nomeMes}</p><p className="text-xl font-bold text-gray-800">{brl(totalMes)}</p></div>
        <div className="rounded-xl border border-red-200 bg-red-50 p-3"><p className="text-[11px] uppercase text-red-600">Vencidas em aberto</p><p className="text-xl font-bold text-red-700">{brl(vencidas.reduce((t, c) => t + c.valor, 0))}</p><p className="text-[11px] text-red-500">{vencidas.length} conta(s)</p></div>
        <div className="col-span-2 rounded-xl border border-gray-200 bg-white p-3 sm:col-span-1"><p className="text-[11px] uppercase text-gray-500">Total a pagar listado</p><p className="text-xl font-bold text-gray-800">{brl(visiveis.reduce((t, c) => t + c.valor, 0))}</p></div>
      </div>
      <section className="rounded-2xl border border-gray-200 bg-white p-4">
        <div className="mb-3 flex items-center justify-between">
          <button onClick={() => mover(-1)} className="rounded-lg p-1.5 hover:bg-gray-100"><ChevronLeft className="h-4 w-4" /></button>
          <h3 className="text-sm font-semibold capitalize text-gray-800">{nomeMes}</h3>
          <button onClick={() => mover(1)} className="rounded-lg p-1.5 hover:bg-gray-100"><ChevronRight className="h-4 w-4" /></button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-gray-400">{["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map((d) => <div key={d}>{d}</div>)}</div>
        <div className="mt-1 grid grid-cols-7 gap-1">
          {celulas.map((d, i) => {
            if (!d) return <div key={i} />;
            const l = porDia.get(d) ?? []; const tot = l.reduce((t, c) => t + c.valor, 0);
            const venc = l.length > 0 && d < hoje;
            return (
              <button key={d} onClick={() => setDia(d)} className={cn("flex min-h-[64px] flex-col items-center rounded-lg border p-1 text-xs transition", d === dia ? "border-amber-400 ring-1 ring-amber-300" : "border-gray-100 hover:border-gray-300", d === hoje && "bg-amber-50", venc && "bg-red-50")}>
                <span className={cn("font-medium", d === hoje ? "text-amber-700" : "text-gray-600")}>{Number(d.slice(8))}</span>
                {l.length > 0 && <><span className={cn("mt-0.5 text-[10px] font-bold tabular-nums", venc ? "text-red-600" : "text-gray-800")}>{tot.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}</span><span className="text-[9px] text-gray-400">{l.length} conta{l.length > 1 ? "s" : ""}</span></>}
              </button>
            );
          })}
        </div>
      </section>
      <section className="rounded-2xl border border-gray-200 bg-white p-4">
        <h3 className="mb-2 text-sm font-semibold text-gray-800">{dia ? `Contas de ${dmy(dia)}` : "Selecione um dia"} {noDia.length > 0 && <span className="font-normal text-gray-500">· {brl(noDia.reduce((t, c) => t + c.valor, 0))}</span>}</h3>
        {noDia.length === 0 ? <p className="text-xs text-gray-400">Nada a pagar neste dia.</p> : (
          <ul className="divide-y divide-gray-50 text-sm">{noDia.map((c) => (
            <li key={c.origem + c.id} className="flex items-center gap-3 py-2">
              <span className={cn("rounded-full px-2 py-0.5 text-[10px]", c.origem === "sistema" ? "bg-amber-100 text-amber-800" : "bg-violet-100 text-violet-800")}>{c.origem === "sistema" ? "Compra" : "Conta Azul"}</span>
              <span className="flex-1 truncate text-gray-800">{c.descricao}</span>
              <strong className="tabular-nums">{brl(c.valor)}</strong>
              {c.origem === "sistema" ? <button onClick={() => pagar(c)} className="rounded-lg bg-emerald-600 px-2 py-1 text-xs text-white hover:bg-emerald-700">Marcar pago</button> : <span className="w-[88px] text-right text-[10px] text-gray-400">pague/baixe no Conta Azul</span>}
            </li>))}</ul>
        )}
      </section>
      <p className="text-xs text-gray-500">
        {ocultas > 0 && !antigas && <>{ocultas} conta(s) do Conta Azul vencidas há mais de 45 dias estão ocultas (provavelmente já pagas e sem baixa lá). </>}
        <button onClick={() => setAntigas((v) => !v)} className="underline">{antigas ? "Ocultar vencidas antigas" : "Mostrar vencidas antigas"}</button>
      </p>
    </div>
  );
}
