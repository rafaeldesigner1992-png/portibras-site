import { useEffect, useState } from "react";
import { ExternalLink, FileDown, Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { baixarPdfServico } from "@/lib/campoPdf";
import { baixarPorCaminho, type RelatorioArquivado } from "@/lib/campoRelatorio";
import { type Item, type Servico } from "@/lib/campoOffline";

// Aba "Roteiros" do card do pedido: DTE (serviço) e DTS (vistoria) feitos em campo para este cliente, com resumo, abrir e baixar o PDF.
// Vínculo: atendimento do pedido → serviço de campo; e, por garantia, o mesmo nome de cliente.
export function RoteirosDoPedido({ atendimentoId, nomes }: { atendimentoId?: string | null; nomes: (string | null | undefined)[] }) {
  const [lista, setLista] = useState<Servico[] | null>(null);
  const [rels, setRels] = useState<Record<string, RelatorioArquivado[]>>({});
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const chave = `${atendimentoId ?? ""}|${nomes.join("|")}`;

  useEffect(() => {
    let vivo = true;
    (async () => {
      const filtros: string[] = [];
      if (atendimentoId) filtros.push(`atendimento_id.eq.${atendimentoId}`);
      for (const n of nomes) { const t = (n ?? "").trim().replace(/[,()%_*]/g, " ").replace(/\s+/g, " "); if (t) filtros.push(`cliente_nome.ilike.${t}`); }
      if (!filtros.length) { if (vivo) setLista([]); return; }
      const { data } = await supabase.from("servicos_campo").select("*").or(filtros.join(",")).order("data_servico", { ascending: false });
      const ss = (data ?? []) as Servico[];
      if (!vivo) return;
      setLista(ss);
      if (ss.length) {
        const { data: rr } = await supabase.from("relatorios_campo").select("*").in("servico_id", ss.map(s => s.id)).order("versao", { ascending: false });
        const m: Record<string, RelatorioArquivado[]> = {};
        for (const r of (rr ?? []) as RelatorioArquivado[]) (m[r.servico_id] ??= []).push(r);
        if (vivo) setRels(m);
      }
    })();
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave]);

  async function abrir(s: Servico) {
    const ult = rels[s.id]?.[0]; if (!ult) return;
    const w = window.open("", "_blank");   // abre antes do await para o navegador não bloquear
    setOcupado(`a${s.id}`); setMsg("");
    const { data, error } = await supabase.storage.from("relatorios-campo").createSignedUrl(ult.arquivo_path, 300);
    setOcupado(null);
    if (error || !data?.signedUrl) { w?.close(); setMsg("Não consegui abrir o PDF agora. Tente de novo."); return; }
    if (w) w.location.href = data.signedUrl; else window.location.href = data.signedUrl;
  }
  async function baixar(s: Servico) {
    setOcupado(`b${s.id}`); setMsg("");
    try {
      const ult = rels[s.id]?.[0];
      if (ult && (await baixarPorCaminho(ult.arquivo_path, ult.nome_arquivo))) return;
      const { data } = await supabase.from("servicos_campo_itens").select("*").eq("servico_id", s.id).order("ordem");
      let cnpj: string | null = null;
      if (s.cliente_id) { const { data: c } = await supabase.from("clientes").select("cnpj").eq("id", s.cliente_id).maybeSingle(); cnpj = (c as { cnpj?: string | null } | null)?.cnpj ?? null; }
      await baixarPdfServico(s, (data ?? []) as Item[], { cnpj });
    } catch { setMsg("Não consegui gerar o PDF agora. Tente de novo."); } finally { setOcupado(null); }
  }

  if (lista === null) return <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-gray-300" /></div>;
  return (
    <div className="space-y-2">
      <p className="text-xs text-gray-500">Roteiros feitos em campo para este cliente: DTE (serviço) e DTS (vistoria).</p>
      {msg && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">{msg}</p>}
      {lista.length === 0 && <p className="rounded-xl border border-dashed border-gray-200 py-8 text-center text-sm text-gray-400">Nenhum roteiro feito ainda para este cliente.</p>}
      {lista.map(s => {
        const r = s.resumo;
        const ult = rels[s.id]?.[0];
        const vist = s.tipo === "vistoria", fin = s.status === "finalizado";
        return (
          <div key={s.id} className="rounded-xl border border-gray-200 bg-white p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${vist ? "bg-blue-100 text-blue-700" : "bg-emerald-100 text-emerald-700"}`}>{vist ? "DTS · vistoria" : "DTE · serviço"}</span>
              <span className="text-sm font-semibold text-gray-800">{new Date(s.data_servico + "T00:00:00").toLocaleDateString("pt-BR")}</span>
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${fin ? "bg-green-100 text-green-700" : "bg-yellow-100 text-yellow-700"}`}>{fin ? "Finalizado" : "Em andamento"}</span>
            </div>
            {s.descricao && <p className="mt-1 text-sm font-medium text-emerald-900">{s.descricao}</p>}
            <p className="text-[11px] text-gray-500">{s.tecnico_nome || "—"}{s.endereco ? ` · ${s.endereco}` : ""}</p>
            {r && <p className="mt-1 text-xs text-gray-600">{r.portas} porta{r.portas !== 1 ? "s" : ""} · {r.manutencao} manut. · {r.execucoes} instal. · {r.inviabilidades} inviáv. · {r.condenacoes} cond.</p>}
            {r && r.condenacoes > 0 && <p className="mt-0.5 text-[11px] font-medium text-red-700">{r.condenacoes} peça(s) condenada(s): veja os detalhes no PDF</p>}
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button onClick={() => abrir(s)} disabled={!ult || ocupado === `a${s.id}`} title={ult ? "Abrir o PDF" : "O PDF ainda não foi arquivado (o serviço precisa ser finalizado)"}
                className="flex items-center gap-1 rounded-lg bg-[#1a6b2f] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-40">
                {ocupado === `a${s.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ExternalLink className="h-3.5 w-3.5" />}Abrir PDF
              </button>
              <button onClick={() => baixar(s)} disabled={ocupado === `b${s.id}`} className="flex items-center gap-1 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-bold text-gray-700 disabled:opacity-50">
                {ocupado === `b${s.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileDown className="h-3.5 w-3.5" />}Baixar
              </button>
              {!ult && <span className="text-[11px] text-gray-400">{fin ? "PDF em arquivamento" : "Abrir fica disponível ao finalizar"}</span>}
            </div>
          </div>
        );
      })}
    </div>
  );
}
