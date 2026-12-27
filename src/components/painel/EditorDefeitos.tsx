import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Check, Loader2, Plus, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/hooks/useAuth";
import { DEFEITOS } from "@/lib/campoCatalogo";
import { cn } from "@/lib/utils";
import { EditorMedidas } from "@/components/painel/EditorMedidas";

type Tipo = "vistoria" | "servico";
type Linha = { id?: string; problema: string; solucao: string; ativo: boolean; chave: string; tipo: Tipo };
const nova = (tipo: Tipo, p = "", s = ""): Linha => ({ problema: p, solucao: s, ativo: true, chave: crypto.randomUUID(), tipo });

// Configurações do app de campo: lista de "Problema encontrado" e a "Solução proposta" que o técnico recebe automaticamente.
export function EditorDefeitos() {
  const { usuario } = useAuth();
  const [todas, setTodas] = useState<Linha[]>([]);
  const [tipo, setTipo] = useState<Tipo>("vistoria");
  const [removidos, setRemovidos] = useState<string[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);

  useEffect(() => {
    (async () => {
      const { data, error } = await supabase.from("campo_defeitos").select("id, problema, solucao, ativo, tipo").order("ordem");
      if (error) setMsg({ ok: false, t: `Não consegui carregar (${error.message}). Faltam rodar os SQLs 20270111_campo_defeitos.sql e 20270112_campo_defeitos_tipo.sql no Supabase?` });
      else setTodas((data ?? []).map(d => ({ ...d, tipo: d.tipo as Tipo, chave: d.id as string })));
      setCarregando(false);
    })();
  }, []);

  if (usuario && usuario.perfil !== "admin") return null;
  const linhas = todas.filter(l => l.tipo === tipo);
  const edit = (c: string, p: Partial<Linha>) => setTodas(l => l.map(x => (x.chave === c ? { ...x, ...p } : x)));
  const mover = (i: number, d: -1 | 1) => setTodas(l => {
    const dest = l.filter(x => x.tipo === tipo); const j = i + d;
    if (j < 0 || j >= dest.length) return l;
    [dest[i], dest[j]] = [dest[j], dest[i]];
    let k = 0; return l.map(x => (x.tipo === tipo ? dest[k++] : x));
  });
  const apagar = (x: Linha) => { if (!confirm("Excluir este problema da lista?")) return; if (x.id) setRemovidos(r => [...r, x.id!]); setTodas(l => l.filter(y => y.chave !== x.chave)); };

  async function salvar() {
    const validas = todas.filter(l => l.problema.trim());
    setSalvando(true); setMsg(null);
    try {
      if (removidos.length) { const { error } = await supabase.from("campo_defeitos").delete().in("id", removidos); if (error) throw error; }
      // linhas novas (sem id) e existentes vão em chamadas separadas: misturar as duas num upsert manda id nulo
      const campos = (l: Linha, i: number) => ({ problema: l.problema.trim(), solucao: l.solucao.trim(), ativo: l.ativo, tipo: l.tipo, ordem: i });
      const existentes = validas.map((l, i) => ({ l, i })).filter(x => x.l.id).map(x => ({ id: x.l.id as string, ...campos(x.l, x.i) }));
      const novas = validas.map((l, i) => ({ l, i })).filter(x => !x.l.id).map(x => campos(x.l, x.i));
      if (existentes.length) { const { error } = await supabase.from("campo_defeitos").upsert(existentes); if (error) throw error; }
      if (novas.length) { const { error } = await supabase.from("campo_defeitos").insert(novas); if (error) throw error; }
      const { data, error } = await supabase.from("campo_defeitos").select("id, problema, solucao, ativo, tipo, ordem").order("ordem");
      if (error) throw error;
      setTodas((data ?? []).sort((a, b) => a.ordem - b.ordem).map(d => ({ ...d, tipo: d.tipo as Tipo, chave: d.id as string })));
      setRemovidos([]);
      setMsg({ ok: true, t: "Salvo. Os técnicos recebem a lista nova na próxima vez que o app de campo sincronizar." });
    } catch (e) { setMsg({ ok: false, t: `Não consegui salvar: ${(e as Error).message}` }); }
    setSalvando(false);
  }

  return (
    <div className="space-y-4">
      <EditorMedidas />
      <div>
        <h1 className="text-xl font-bold text-gray-900">App de campo · Motivos da condenação</h1>
        <p className="mt-1 text-sm text-gray-500">Cada tipo de atendimento tem a sua lista: o técnico só vê os motivos do tipo em que está trabalhando. Lista que o técnico escolhe em “Motivo da condenação / problema encontrado”. Ao escolher um problema, a solução proposta preenche sozinha (o técnico ainda pode ajustar).</p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {([["vistoria", "Vistoria"], ["servico", "Serviço"]] as const).map(([k, r]) => (
          <button key={k} onClick={() => setTipo(k)} className={cn("h-11 rounded-xl text-sm font-bold", tipo === k ? "bg-[#1a6b2f] text-white" : "bg-white text-gray-600 ring-1 ring-gray-200")}>{r} ({todas.filter(l => l.tipo === k).length})</button>
        ))}
      </div>
      {carregando ? <Loader2 className="h-5 w-5 animate-spin text-gray-400" /> : (
        <>
          {linhas.length === 0 && (
            <button onClick={() => setTodas(l => [...l, ...DEFEITOS.map(d => nova(tipo, d.problema, d.solucao))])} className="w-full rounded-xl border border-dashed border-gray-300 p-4 text-sm font-semibold text-gray-600">
              Lista de {tipo === "vistoria" ? "Vistoria" : "Serviço"} vazia: carregar a lista padrão atual ({DEFEITOS.length} itens) para editar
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
            <button onClick={() => setTodas(l => [...l, nova(tipo)])} className="flex h-12 items-center gap-1.5 rounded-xl border border-gray-300 bg-white px-4 text-sm font-semibold text-gray-700"><Plus className="h-4 w-4" />Adicionar</button>
            <button onClick={salvar} disabled={salvando} className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[#1a6b2f] text-sm font-bold text-white disabled:opacity-50">{salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}Salvar lista</button>
          </div>
        </>
      )}
      {msg && <p className={cn("rounded-lg p-3 text-sm", msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700")}>{msg.t}</p>}
    </div>
  );
}
