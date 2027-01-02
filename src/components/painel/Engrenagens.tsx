import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { CONTATOS, EVENTO, curta, iso, nota, somar, type Tarefa } from "@/lib/meuDia";

// Na ordem em que o dinheiro anda.
const GIRA: [string, string][] = [["prospeccao", "Contatos"], ["vistoria", "Vistorias"], ["proposta", "Propostas e orçamentos"], ["contrato", "Ofertas de contrato"], ["execucao", "Execução dos serviços"], ["cobranca", "Cobrança"]];
const MANTEM: [string, string][] = [["admin", "Administrativo e rotina"], ["sistema", "Marketing e sistema"], ["mudanca", "Mudança"], ["outro", "Tarefas avulsas"]];
const ehGira = (t: Tarefa) => GIRA.some(([k]) => k === t.tipo);
type Servico = { data_agendada: string; status: string; classificacao: string | null };

// Mapa de desenvolvimento: o que faz a empresa girar e o que a mantém, pelo que foi registrado.
export function Engrenagens() {
  const [dias, setDias] = useState(7);
  const [tarefas, setTarefas] = useState<Tarefa[]>([]);
  const [servicos, setServicos] = useState<Servico[]>([]);
  const hoje = iso(new Date());

  const carregar = useCallback(async () => {
    const de = somar(hoje, -27);
    const [t, a] = await Promise.all([
      supabase.from("meu_dia_tarefas").select("*").gte("data", de).lte("data", hoje),
      supabase.from("atendimentos").select("data_agendada, status, classificacao").gte("data_agendada", de).lte("data_agendada", hoje),
    ]);
    if (!t.error) setTarefas(((t.data ?? []) as Tarefa[]).filter((x) => !x.ignorada && x.data >= de && x.data <= hoje));
    if (!a.error) setServicos(((a.data ?? []) as Servico[]).filter((x) => x.data_agendada && x.status !== "Cancelado" && x.classificacao !== "Vistoria"));
  }, [hoje]);
  useEffect(() => {
    carregar();
    window.addEventListener(EVENTO, carregar);
    return () => window.removeEventListener(EVENTO, carregar);
  }, [carregar]);

  const de = somar(hoje, -(dias - 1));
  const periodo = tarefas.filter((t) => t.data >= de);
  function linha([tipo, nome]: [string, string]) {
    if (tipo === "execucao") {
      const s = servicos.filter((x) => x.data_agendada >= de);
      return { tipo, nome, feito: s.filter((x) => x.status === "Concluído").length, meta: s.length };
    }
    const l = periodo.filter((t) => t.tipo === tipo);
    return { tipo, nome, feito: l.reduce((s, t) => s + (t.alvo ? t.feito : t.feito > 0 ? 1 : 0), 0), meta: l.reduce((s, t) => s + (t.alvo ?? 1), 0) };
  }
  const gira = GIRA.map(linha).filter((x) => x.meta > 0), mantem = MANTEM.map(linha).filter((x) => x.meta > 0);
  const gargalo = gira.filter((x) => x.feito < x.meta).sort((a, b) => a.feito / a.meta - b.feito / b.meta)[0];
  const contatos = periodo.filter((t) => t.alvo && CONTATOS.includes(t.tipo));
  const excedente = contatos.reduce((s, t) => s + Math.max(0, t.feito - t.alvo!), 0);
  const semanas = [3, 2, 1, 0].map((n) => {
    const fim = somar(hoje, -7 * n), ini = somar(fim, -6);
    const l = tarefas.filter((t) => t.data >= ini && t.data <= fim);
    return { ini, fim, gira: nota(l.filter(ehGira)), mantem: nota(l.filter((t) => !ehGira(t))) };
  }).filter((s) => s.gira !== null || s.mantem !== null);

  const grupo = (titulo: string, itens: ReturnType<typeof linha>[]) => itens.length > 0 && (
    <div className="mt-3">
      <h3 className="text-xs font-bold uppercase tracking-wide text-gray-500">{titulo}</h3>
      <ul className="mt-1 space-y-1.5">{itens.map((x) => (
        <li key={x.tipo} className="text-sm">
          <div className="flex justify-between gap-2"><span className="text-gray-800">{x.nome}{gargalo?.tipo === x.tipo && <b className="ml-2 rounded bg-red-50 px-1.5 text-xs text-red-700">gargalo</b>}</span><b className="text-gray-900">{x.feito}/{x.meta}</b></div>
          <div className="mt-0.5 h-1.5 rounded-full bg-gray-200"><div className={cn("h-full rounded-full", x.feito >= x.meta ? "bg-emerald-500" : "bg-orange-500")} style={{ width: `${Math.min(100, (x.feito / x.meta) * 100)}%` }} /></div>
        </li>
      ))}</ul>
    </div>
  );
  const pct = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-bold text-gray-900">Engrenagens da empresa</h2>
        <div className="flex gap-1 rounded-lg bg-gray-100 p-0.5">{[7, 28].map((d) => <button key={d} onClick={() => setDias(d)} className={cn("rounded-md px-2 py-1 text-xs font-semibold", dias === d ? "bg-white text-gray-900 shadow-sm" : "text-gray-500")}>{d} dias</button>)}</div>
      </div>
      <p className="text-xs text-gray-500">Rafael e Marília juntos, até hoje, pelo que foi marcado.</p>
      {!gira.length && !mantem.length && <p className="mt-2 text-sm text-gray-500">Ainda sem registros. O mapa se forma conforme as tarefas forem marcadas.</p>}
      {gargalo && <p className="mt-2 rounded-lg bg-amber-50 p-2 text-sm text-amber-900">Para melhorar agora: <b>{gargalo.nome}</b> ({gargalo.feito} de {gargalo.meta}).</p>}
      {excedente > 0 && <p className="mt-2 rounded-lg bg-emerald-50 p-2 text-sm text-emerald-700"><b>{excedente}</b> contato(s) além da meta no período.</p>}
      {grupo("Faz girar (traz dinheiro)", gira)}
      {grupo("Mantém (sustenta a operação)", mantem)}
      {semanas.length > 1 && (
        <table className="mt-3 w-full text-sm">
          <thead><tr className="text-left text-xs text-gray-500"><th>Semana</th><th>Faz girar</th><th>Mantém</th></tr></thead>
          <tbody>{semanas.map((s) => <tr key={s.fim}><td>{curta(s.ini)} a {curta(s.fim)}</td><td className="font-semibold">{pct(s.gira)}</td><td className="font-semibold">{pct(s.mantem)}</td></tr>)}</tbody>
        </table>
      )}
    </section>
  );
}
