import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowUp, Check, Loader2, Plus, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/hooks/useAuth";
import { DEFEITOS } from "@/lib/campoCatalogo";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/painel/admin-campo")({ component: AdminCampoPage });

type Linha = { id?: string; problema: string; solucao: string; ativo: boolean; chave: string };
const nova = (p = "", s = ""): Linha => ({ problema: p, solucao: s, ativo: true, chave: crypto.randomUUID() });

// Configurações do app de campo: lista de "Problema encontrado" e a "Solução proposta" que o técnico recebe automaticamente.
function AdminCampoPage() {
  const { usuario } = useAuth();
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [removidos, setRemovidos] = useState<string[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);

  useEffect(() => {
    (async () => {
      const { data, error } = await supabase.from("campo_defeitos").select("id, problema, solucao, ativo").order("ordem");
      if (error) setMsg({ ok: false, t: `Não consegui carregar (${error.message}). Falta rodar o SQL 20270111_campo_defeitos.sql no Supabase?` });
      else setLinhas((data ?? []).map(d => ({ ...d, chave: d.id as string })));
      setCarregando(false);
    })();
  }, []);

  if (usuario && usuario.perfil !== "admin") return null;
  const edit = (c: string, p: Partial<Linha>) => setLinhas(l => l.map(x => (x.chave === c ? { ...x, ...p } : x)));
  const mover = (i: number, d: -1 | 1) => setLinhas(l => { const n = [...l]; const j = i + d; if (j < 0 || j >= n.length) return l; [n[i], n[j]] = [n[j], n[i]]; return n; });
  const apagar = (x: Linha) => { if (!confirm("Excluir este problema da lista?")) return; if (x.id) setRemovidos(r => [...r, x.id!]); setLinhas(l => l.filter(y => y.chave !== x.chave)); };

  async function salvar() {
    const validas = linhas.filter(l => l.problema.trim());
    setSalvando(true); setMsg(null);
    try {
      if (removidos.length) { const { error } = await supabase.from("campo_defeitos").delete().in("id", removidos); if (error) throw error; }
      const { data, error } = await supabase.from("campo_defeitos")
        .upsert(validas.map((l, i) => ({ ...(l.id ? { id: l.id } : {}), problema: l.problema.trim(), solucao: l.solucao.trim(), ativo: l.ativo, ordem: i })))
        .select("id, problema, solucao, ativo");
      if (error) throw error;
      setLinhas((data ?? []).sort((a, b) => validas.findIndex(v => v.problema.trim() === a.problema) - validas.findIndex(v => v.problema.trim() === b.problema)).map(d => ({ ...d, chave: d.id as string })));
      setRemovidos([]);
      setMsg({ ok: true, t: "Salvo. Os técnicos recebem a lista nova na próxima vez que o app de campo sincronizar." });
    } catch (e) { setMsg({ ok: false, t: `Não consegui salvar: ${(e as Error).message}` }); }
    setSalvando(false);
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 sm:p-5">
      <Link to="/painel/admin" className="flex items-center gap-1 text-xs text-gray-500"><ArrowLeft className="h-3.5 w-3.5" />Administração</Link>
      <div>
        <h1 className="text-xl font-bold text-gray-900">App de campo · Problemas encontrados</h1>
        <p className="mt-1 text-sm text-gray-500">Lista que o técnico escolhe em “Problema encontrado”. Ao escolher um problema, a solução proposta preenche sozinha (o técnico ainda pode ajustar).</p>
      </div>
      {carregando ? <Loader2 className="h-5 w-5 animate-spin text-gray-400" /> : (
        <>
          {linhas.length === 0 && (
            <button onClick={() => setLinhas(DEFEITOS.map(d => nova(d.problema, d.solucao)))} className="w-full rounded-xl border border-dashed border-gray-300 p-4 text-sm font-semibold text-gray-600">
              Lista vazia: carregar a lista padrão atual ({DEFEITOS.length} itens)
            </button>
          )}
          <div className="space-y-3">
            {linhas.map((l, i) => (
              <div key={l.chave} className={cn("rounded-2xl border border-gray-200 bg-white p-3", !l.ativo && "opacity-50")}>
                <textarea value={l.problema} onChange={e => edit(l.chave, { problema: e.target.value })} rows={2} placeholder="Problema encontrado" className="w-full rounded-lg border border-gray-200 p-2 text-sm" />
                <textarea value={l.solucao} onChange={e => edit(l.chave, { solucao: e.target.value })} rows={2} placeholder="Solução proposta" className="mt-2 w-full rounded-lg border border-gray-200 p-2 text-sm" />
                <div className="mt-2 flex items-center gap-1.5">
                  <button onClick={() => mover(i, -1)} disabled={i === 0} aria-label="Subir" className="flex h-9 w-9 items-center justify-center rounded-lg border border-gray-200 disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
                  <button onClick={() => mover(i, 1)} disabled={i === linhas.length - 1} aria-label="Descer" className="flex h-9 w-9 items-center justify-center rounded-lg border border-gray-200 disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
                  <label className="ml-2 flex items-center gap-1.5 text-xs text-gray-600"><input type="checkbox" checked={l.ativo} onChange={e => edit(l.chave, { ativo: e.target.checked })} className="h-4 w-4" />Ativo</label>
                  <button onClick={() => apagar(l)} aria-label="Excluir" className="ml-auto flex h-9 w-9 items-center justify-center rounded-lg border border-red-200 text-red-600"><Trash2 className="h-4 w-4" /></button>
                </div>
              </div>
            ))}
          </div>
          <div className="sticky bottom-3 flex gap-2">
            <button onClick={() => setLinhas(l => [...l, nova()])} className="flex h-12 items-center gap-1.5 rounded-xl border border-gray-300 bg-white px-4 text-sm font-semibold text-gray-700"><Plus className="h-4 w-4" />Adicionar</button>
            <button onClick={salvar} disabled={salvando} className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[#1a6b2f] text-sm font-bold text-white disabled:opacity-50">{salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}Salvar lista</button>
          </div>
        </>
      )}
      {msg && <p className={cn("rounded-lg p-3 text-sm", msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700")}>{msg.t}</p>}
    </div>
  );
}
