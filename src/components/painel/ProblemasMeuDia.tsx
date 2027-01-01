import { useCallback, useEffect, useState } from "react";
import { Loader2, Sparkles, Check, ChevronDown } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { curta, iso, type Pessoa } from "@/lib/meuDia";

type Solucao = { nome: string; passos: string[]; prazo: string; esforco: string; risco: string; mensagem_cliente: string };
type Problema = { id: string; titulo: string; descricao: string; cliente: string | null; prazo: string | null; urgencia: string; responsavel: Pessoa; status: string; solucoes: { confirmar?: string[]; lista: Solucao[] } | null; escolhida: string | null; desfecho: string | null; criado_em: string };
const NOME: Record<Pessoa, string> = { rafael: "Rafael", marilia: "Marília" };
const campo = "rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900";

export function ProblemasMeuDia() {
  const [lista, setLista] = useState<Problema[]>([]);
  const [novo, setNovo] = useState({ descricao: "", cliente: "", prazo: "", urgencia: "normal", responsavel: "rafael" as Pessoa });
  const [pensando, setPensando] = useState<string | null>(null);
  const [aberto, setAberto] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [verResolvidos, setVerResolvidos] = useState(false);

  const carregar = useCallback(async () => {
    const r = await supabase.from("meu_dia_problemas").select("*").order("criado_em", { ascending: false }).limit(200);
    if (r.error) setErro(r.error.message); else setLista((r.data ?? []) as Problema[]);
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  async function gravar(id: string, campos: Partial<Problema> & { resolvido_em?: string | null }) {
    const r = await supabase.from("meu_dia_problemas").update(campos).eq("id", id);
    if (r.error) setErro(r.error.message);
    await carregar();
  }

  async function sugerir(p: Problema) {
    setPensando(p.id); setErro(null); setAberto(p.id);
    try {
      const { data } = await supabase.auth.getSession();
      const r = await fetch("/api/agente-problema", { method: "POST", headers: { "content-type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}` }, body: JSON.stringify({ descricao: p.descricao, cliente: p.cliente, prazo: p.prazo, urgencia: p.urgencia }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !Array.isArray(j.solucoes)) {
        setErro(j.erro === "agente_nao_configurado" ? "O problema foi salvo. Falta a chave da IA: na Vercel, abra o projeto → Settings → Environment Variables → ANTHROPIC_API_KEY, e publique de novo." : "O problema foi salvo, mas a sugestão falhou. Toque em “Sugerir soluções” para tentar de novo.");
        return;
      }
      await gravar(p.id, { titulo: j.titulo || p.titulo, solucoes: { confirmar: j.confirmar ?? [], lista: j.solucoes } });
    } catch { setErro("O problema foi salvo, mas a sugestão falhou. Tente de novo."); }
    finally { setPensando(null); }
  }

  async function adicionar() {
    const descricao = novo.descricao.trim();
    if (!descricao) return;
    const r = await supabase.from("meu_dia_problemas").insert({ titulo: descricao.slice(0, 60), descricao, cliente: novo.cliente.trim() || null, prazo: novo.prazo || null, urgencia: novo.urgencia, responsavel: novo.responsavel }).select().single();
    if (r.error) { setErro(r.error.message); return; }
    setNovo({ ...novo, descricao: "", cliente: "", prazo: "" });
    await carregar();
    sugerir(r.data as Problema);
  }

  const abertos = lista.filter((p) => p.status !== "resolvido").sort((a, b) => (a.prazo ?? "9999").localeCompare(b.prazo ?? "9999"));
  const mostrar = verResolvidos ? lista.filter((p) => p.status === "resolvido") : abertos;
  const hoje = iso(new Date());

  return (
    <section className="space-y-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <h2 className="font-bold text-gray-900">Problemas para resolver ({abertos.length})</h2>
        <button onClick={() => setVerResolvidos((v) => !v)} className="text-xs text-gray-500 underline">{verResolvidos ? "ver abertos" : "ver resolvidos"}</button>
      </div>
      <textarea value={novo.descricao} onChange={(e) => setNovo({ ...novo, descricao: e.target.value })} rows={3} placeholder="Cole aqui a mensagem do WhatsApp ou e-mail, ou escreva o problema" className={cn(campo, "w-full")} />
      <div className="flex flex-wrap gap-2">
        <input value={novo.cliente} onChange={(e) => setNovo({ ...novo, cliente: e.target.value })} placeholder="Cliente" className={cn(campo, "min-w-0 flex-1")} />
        <input type="date" aria-label="Prazo" value={novo.prazo} onChange={(e) => setNovo({ ...novo, prazo: e.target.value })} className={campo} />
        <select aria-label="Urgência" value={novo.urgencia} onChange={(e) => setNovo({ ...novo, urgencia: e.target.value })} className={campo}><option value="normal">Normal</option><option value="urgente">Urgente</option></select>
        <select aria-label="Responsável" value={novo.responsavel} onChange={(e) => setNovo({ ...novo, responsavel: e.target.value as Pessoa })} className={campo}><option value="rafael">Rafael</option><option value="marilia">Marília</option></select>
        <button onClick={adicionar} disabled={!novo.descricao.trim() || !!pensando} className="rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Anotar e sugerir</button>
      </div>
      {erro && <p className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{erro}</p>}
      <ul className="space-y-2">
        {mostrar.map((p) => (
          <li key={p.id} className={cn("rounded-xl border p-3", p.urgencia === "urgente" || (p.prazo && p.prazo < hoje && p.status !== "resolvido") ? "border-red-300 bg-red-50/40" : "border-gray-200")}>
            <button onClick={() => setAberto(aberto === p.id ? null : p.id)} className="flex w-full items-start justify-between gap-2 text-left">
              <span>
                <span className="block text-sm font-semibold text-gray-900">{p.titulo}</span>
                <span className="text-xs text-gray-500">{[p.cliente, NOME[p.responsavel], p.prazo ? `prazo ${curta(p.prazo)}${p.prazo < hoje && p.status !== "resolvido" ? " (vencido)" : ""}` : "sem prazo"].filter(Boolean).join(" · ")}</span>
              </span>
              {pensando === p.id ? <Loader2 className="h-4 w-4 shrink-0 animate-spin text-orange-600" /> : <ChevronDown className={cn("h-4 w-4 shrink-0 text-gray-400", aberto === p.id && "rotate-180")} />}
            </button>
            {aberto === p.id && (
              <div className="mt-3 space-y-3 text-sm text-gray-700">
                <p className="whitespace-pre-wrap rounded-lg bg-gray-50 p-2">{p.descricao}</p>
                {p.solucoes?.confirmar?.length ? <p className="text-xs text-amber-800"><b>Confirmar antes:</b> {p.solucoes.confirmar.join("; ")}</p> : null}
                {p.solucoes?.lista.map((s, i) => (
                  <div key={i} className={cn("rounded-lg border p-3", p.escolhida === s.nome ? "border-emerald-400 bg-emerald-50" : "border-gray-200")}>
                    <p className="font-semibold text-gray-900">{i + 1}. {s.nome}</p>
                    <ol className="ml-4 list-decimal">{s.passos.map((x, k) => <li key={k}>{x}</li>)}</ol>
                    <p className="mt-1 text-xs text-gray-500">Prazo: {s.prazo} · Esforço: {s.esforco} · Risco: {s.risco}</p>
                    <div className="mt-2 flex gap-3 text-xs font-semibold">
                      <button onClick={() => gravar(p.id, { escolhida: s.nome, status: "resolvendo" })} className="text-emerald-700 underline">Escolher esta</button>
                      <button onClick={() => navigator.clipboard.writeText(s.mensagem_cliente)} className="text-gray-600 underline">Copiar resposta ao cliente</button>
                    </div>
                  </div>
                ))}
                <label className="block text-xs text-gray-600">Como foi resolvido
                  <textarea key={p.desfecho ?? ""} defaultValue={p.desfecho ?? ""} rows={2} onBlur={(e) => { if (e.target.value !== (p.desfecho ?? "")) gravar(p.id, { desfecho: e.target.value || null }); }} className={cn(campo, "mt-1 w-full")} />
                </label>
                <div className="flex flex-wrap gap-2">
                  <button onClick={() => sugerir(p)} disabled={!!pensando} className="flex items-center gap-1 rounded-lg border border-gray-200 px-3 py-2 text-xs font-semibold disabled:opacity-50"><Sparkles className="h-3.5 w-3.5" /> Sugerir soluções</button>
                  {p.status !== "resolvido"
                    ? <button onClick={() => gravar(p.id, { status: "resolvido", resolvido_em: new Date().toISOString() })} className="flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white"><Check className="h-3.5 w-3.5" /> Resolvido</button>
                    : <button onClick={() => gravar(p.id, { status: "aberto", resolvido_em: null })} className="rounded-lg border border-gray-200 px-3 py-2 text-xs">Reabrir</button>}
                </div>
              </div>
            )}
          </li>
        ))}
        {!mostrar.length && <li className="text-sm text-gray-500">Nenhum problema {verResolvidos ? "resolvido" : "em aberto"}.</li>}
      </ul>
    </section>
  );
}
