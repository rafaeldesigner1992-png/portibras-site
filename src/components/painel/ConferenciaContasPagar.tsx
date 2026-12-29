import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { casarContas } from "@/lib/conferenciaPagar";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dmy = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "—");
type Sis = { id: string; descricao: string; fornecedor: string | null; valor: number; vencimento: string | null };
type CA = { id: string; descricao: string | null; fornecedor_nome: string | null; valor: number; vencimento: string | null };

// Confere as contas a pagar do sistema (boletos das compras) com as do Conta Azul, nos dois sentidos.
export function ConferenciaContasPagar() {
  const [carregando, setCarregando] = useState(true);
  const [sis, setSis] = useState<Sis[]>([]);
  const [ca, setCa] = useState<CA[]>([]);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const [a, b] = await Promise.all([
        supabase.from("financeiro_compras_pagar").select("id,descricao,fornecedor,valor,vencimento").eq("status", "pendente").limit(3000),
        supabase.from("ca_contas_pagar").select("id,descricao,fornecedor_nome,valor,vencimento,status,pago_em").is("pago_em", null).limit(5000),
      ]);
      if (a.error || b.error) setErro((a.error ?? b.error)!.message);
      setSis(((a.data ?? []) as Sis[]).map((x) => ({ ...x, valor: Number(x.valor) || 0 })));
      setCa(((b.data ?? []) as (CA & { status?: string | null })[]).filter((x) => !/cancel|pago|paid/i.test(x.status ?? "")).map((x) => ({ ...x, valor: Number(x.valor) || 0 })));
      setCarregando(false);
    })();
  }, []);

  const r = useMemo(() => {
    const m = casarContas(sis.map((s) => ({ id: s.id, valor: s.valor, vencimento: s.vencimento })), ca.map((c) => ({ id: String(c.id), valor: c.valor, vencimento: c.vencimento })));
    const caUsadas = new Set(m.values());
    return { conferidas: sis.filter((s) => m.has(s.id)), soSistema: sis.filter((s) => !m.has(s.id)), soCA: ca.filter((c) => !caUsadas.has(String(c.id))) };
  }, [sis, ca]);

  if (carregando) return <div className="flex items-center gap-2 p-6 text-sm text-gray-500"><Loader2 className="h-4 w-4 animate-spin" /> Conferindo…</div>;
  const soma = (l: { valor: number }[]) => l.reduce((t, x) => t + x.valor, 0);
  const Bloco = ({ titulo, cor, ajuda, itens, vazio }: { titulo: string; cor: string; ajuda: string; itens: { id: string; desc: string; valor: number; venc: string | null }[]; vazio: string }) => (
    <section className="rounded-2xl border border-gray-200 bg-white p-4">
      <div className="mb-1 flex items-center justify-between"><h3 className={cn("text-sm font-semibold", cor)}>{titulo} ({itens.length})</h3><strong className="tabular-nums text-gray-800">{brl(soma(itens))}</strong></div>
      <p className="mb-2 text-xs text-gray-500">{ajuda}</p>
      {itens.length === 0 ? <p className="text-xs text-gray-400">{vazio}</p> : (
        <ul className="divide-y divide-gray-50 text-sm">{itens.sort((a, b) => ((a.venc ?? "") < (b.venc ?? "") ? -1 : 1)).map((i) => <li key={i.id} className="flex items-center gap-3 py-1.5"><span className="w-24 text-gray-500">{dmy(i.venc)}</span><span className="flex-1 truncate text-gray-800">{i.desc}</span><strong className="tabular-nums">{brl(i.valor)}</strong></li>)}</ul>
      )}
    </section>
  );
  return (
    <div className="space-y-4">
      {erro && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-700">Não consegui ler tudo: {erro}</p>}
      <p className="text-sm text-gray-600">Compara os boletos pendentes das compras (aqui no sistema) com as contas a pagar em aberto do Conta Azul. Duas contas são a mesma quando têm o <strong>mesmo valor</strong> e vencimento com até <strong>5 dias</strong> de diferença.</p>
      <div className="grid grid-cols-3 gap-3 text-center">
        <div className="rounded-xl border border-sky-200 bg-sky-50 p-3"><p className="text-[11px] uppercase text-sky-700">Conferidas</p><p className="text-xl font-bold text-sky-800">{r.conferidas.length}</p></div>
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3"><p className="text-[11px] uppercase text-amber-700">Só no sistema</p><p className="text-xl font-bold text-amber-800">{r.soSistema.length}</p></div>
        <div className="rounded-xl border border-violet-200 bg-violet-50 p-3"><p className="text-[11px] uppercase text-violet-700">Só no Conta Azul</p><p className="text-xl font-bold text-violet-800">{r.soCA.length}</p></div>
      </div>
      <Bloco titulo="⚠ Só no sistema" cor="text-amber-700" ajuda="Boleto de compra que não achei no Conta Azul. Lance lá (ou corrija valor/data) para o Conta Azul ficar completo." vazio="Todos os boletos do sistema estão no Conta Azul." itens={r.soSistema.map((s) => ({ id: s.id, desc: [s.descricao, s.fornecedor].filter(Boolean).join(" · "), valor: s.valor, venc: s.vencimento }))} />
      <Bloco titulo="⚠ Só no Conta Azul" cor="text-violet-700" ajuda="Conta a pagar do Conta Azul sem boleto de compra correspondente aqui. Pode ser despesa que não é material (aluguel, impostos) ou compra que ainda não registrou no sistema." vazio="Tudo que está a pagar no Conta Azul tem correspondente aqui." itens={r.soCA.map((c) => ({ id: String(c.id), desc: [c.descricao, c.fornecedor_nome].filter(Boolean).join(" · "), valor: c.valor, venc: c.vencimento }))} />
      <Bloco titulo="✓ Conferidas" cor="text-sky-700" ajuda="Existem nos dois lados." vazio="Nenhuma conta casou ainda." itens={r.conferidas.map((s) => ({ id: s.id, desc: [s.descricao, s.fornecedor].filter(Boolean).join(" · "), valor: s.valor, venc: s.vencimento }))} />
    </div>
  );
}
