import { useEffect, useMemo, useState } from "react";
import { ExternalLink, FileDown, Loader2, Search } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { baixarPdfServico, GARANTIA_MESES, registroServico } from "@/lib/campoPdf";
import { baixarPorCaminho, type RelatorioArquivado } from "@/lib/campoRelatorio";
import { type Item, type Servico } from "@/lib/campoOffline";

// Banco de Execuções: todos os roteiros (DTE e DTS) feitos em campo, para consulta. Abrir/baixar o PDF arquivado e ver a validade (garantia).
// Mesma regra do PDF e da página /verificar: soma n meses sem estourar o mês (31/08 + 6 = 28/02) e vale até o fim do último dia.
const somarMeses = (iso: string, n: number) => { const [y, m, d] = iso.slice(0, 10).split("-").map(Number); const t = new Date(y, m - 1 + n, 1); const ult = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate(); return new Date(t.getFullYear(), t.getMonth(), Math.min(d, ult), 23, 59, 59); };
const br = (d: Date) => d.toLocaleDateString("pt-BR");

export function ExecucoesAba() {
  const [lista, setLista] = useState<Servico[] | null>(null);
  const [rels, setRels] = useState<Record<string, RelatorioArquivado>>({});
  const [busca, setBusca] = useState("");
  const [tipo, setTipo] = useState<"todos" | "servico" | "vistoria">("todos");
  const [soValidos, setSoValidos] = useState(false);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    (async () => {
      const { data } = await supabase.from("servicos_campo").select("*").order("data_servico", { ascending: false }).limit(1000);
      const ss = (data ?? []) as Servico[];
      setLista(ss);
      if (ss.length) {
        const { data: rr } = await supabase.from("relatorios_campo").select("*").order("versao", { ascending: false }).limit(3000);
        const m: Record<string, RelatorioArquivado> = {};
        for (const r of (rr ?? []) as RelatorioArquivado[]) if (!m[r.servico_id]) m[r.servico_id] = r;
        setRels(m);
      }
    })();
  }, []);

  const hoje = new Date();
  const linhas = useMemo(() => (lista ?? []).filter(s => {
    if (tipo !== "todos" && s.tipo !== tipo) return false;
    const ate = somarMeses(s.data_servico, GARANTIA_MESES);
    if (soValidos && !(ate >= hoje && s.status === "finalizado")) return false;
    const q = busca.trim().toLowerCase();
    return !q || `${s.cliente_nome} ${s.descricao ?? ""} ${s.tecnico_nome ?? ""} ${s.endereco ?? ""} ${registroServico(s)}`.toLowerCase().includes(q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [lista, tipo, soValidos, busca]);

  async function abrir(s: Servico) {
    const r = rels[s.id]; if (!r) return;
    const w = window.open("", "_blank");
    setOcupado(`a${s.id}`); setMsg("");
    const { data, error } = await supabase.storage.from("relatorios-campo").createSignedUrl(r.arquivo_path, 300);
    setOcupado(null);
    if (error || !data?.signedUrl) { w?.close(); setMsg("Não consegui abrir o PDF agora. Tente de novo."); return; }
    if (w) w.location.href = data.signedUrl; else window.location.href = data.signedUrl;
  }
  async function baixar(s: Servico) {
    setOcupado(`b${s.id}`); setMsg("");
    try {
      const r = rels[s.id];
      if (r && (await baixarPorCaminho(r.arquivo_path, r.nome_arquivo))) return;
      const { data } = await supabase.from("servicos_campo_itens").select("*").eq("servico_id", s.id).order("ordem");
      let cnpj: string | null = null;
      if (s.cliente_id) { const { data: c } = await supabase.from("clientes").select("cnpj").eq("id", s.cliente_id).maybeSingle(); cnpj = (c as { cnpj?: string | null } | null)?.cnpj ?? null; }
      await baixarPdfServico(s, (data ?? []) as Item[], { cnpj });
    } catch { setMsg("Não consegui gerar o PDF agora. Tente de novo."); } finally { setOcupado(null); }
  }

  if (lista === null) return <div className="flex justify-center py-16"><Loader2 className="h-5 w-5 animate-spin text-gray-300" /></div>;
  return (
    <div>
      <p className="mb-3 text-xs text-gray-500">Banco de todos os roteiros feitos em campo (DTE e DTS). O cliente consulta a validade em <b>www.portibras.com.br/verificar</b> com o número do documento.</p>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1"><Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-gray-400" />
          <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar cliente, número, técnico, endereço…" className="h-10 w-full rounded-lg border border-gray-300 pl-8 pr-3 text-sm" /></div>
        {([["todos", "Todos"], ["servico", "DTE"], ["vistoria", "DTS"]] as const).map(([k, r]) => (
          <button key={k} onClick={() => setTipo(k)} className={`h-10 rounded-lg px-3 text-xs font-bold ${tipo === k ? "bg-[#1a6b2f] text-white" : "bg-white text-gray-600 ring-1 ring-gray-200"}`}>{r}</button>
        ))}
        <button onClick={() => setSoValidos(v => !v)} className={`h-10 rounded-lg px-3 text-xs font-bold ${soValidos ? "bg-emerald-600 text-white" : "bg-white text-gray-600 ring-1 ring-gray-200"}`}>{soValidos ? "✓ " : ""}Só na validade</button>
        <span className="text-xs text-gray-400">{linhas.length} roteiro{linhas.length !== 1 ? "s" : ""}</span>
      </div>
      {msg && <p className="mb-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">{msg}</p>}
      {linhas.length === 0 && <p className="rounded-xl border border-dashed border-gray-200 py-10 text-center text-sm text-gray-400">Nenhum roteiro encontrado.</p>}
      <div className="space-y-2">
        {linhas.map(s => {
          const vist = s.tipo === "vistoria", fin = s.status === "finalizado", r = s.resumo, ult = rels[s.id];
          const ate = somarMeses(s.data_servico, GARANTIA_MESES), valido = fin && ate >= hoje;
          return (
            <div key={s.id} className="rounded-xl border border-gray-200 bg-white p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${vist ? "bg-blue-100 text-blue-700" : "bg-emerald-100 text-emerald-700"}`}>{vist ? "DTS" : "DTE"}</span>
                <span className="font-mono text-xs font-bold text-gray-700">{registroServico(s).toUpperCase()}</span>
                <span className="text-sm font-bold text-gray-900">{s.cliente_nome}</span>
                <span className="ml-auto text-xs text-gray-500">{br(new Date(s.data_servico + "T00:00:00"))}</span>
              </div>
              {s.descricao && <p className="mt-0.5 text-sm font-medium text-emerald-900">{s.descricao}</p>}
              <p className="text-[11px] text-gray-500">{s.tecnico_nome || "—"}{s.endereco ? ` · ${s.endereco}` : ""}</p>
              {r && <p className="mt-0.5 text-xs text-gray-600">{r.portas} porta{r.portas !== 1 ? "s" : ""} · {r.manutencao} manut. · {r.execucoes} instal. · {r.inviabilidades} inviáv. · {r.condenacoes} cond.</p>}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${!fin ? "bg-yellow-100 text-yellow-700" : valido ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"}`}>
                  {!fin ? "Em andamento" : valido ? `Na validade até ${br(ate)}` : `Vencido em ${br(ate)}`}</span>
                <button onClick={() => abrir(s)} disabled={!ult || ocupado === `a${s.id}`} className="ml-auto flex items-center gap-1 rounded-lg bg-[#1a6b2f] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-40">
                  {ocupado === `a${s.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ExternalLink className="h-3.5 w-3.5" />}Abrir PDF</button>
                <button onClick={() => baixar(s)} disabled={ocupado === `b${s.id}`} className="flex items-center gap-1 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-bold text-gray-700 disabled:opacity-50">
                  {ocupado === `b${s.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileDown className="h-3.5 w-3.5" />}Baixar</button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
