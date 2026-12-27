import { useEffect, useState } from "react";
import { CheckCircle2, ExternalLink, FileDown, Loader2, RefreshCw } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/hooks/useAuth";
import { baixarPdfServico } from "@/lib/campoPdf";
import { baixarPorCaminho, pedirBackupDrive, type RelatorioArquivado } from "@/lib/campoRelatorio";
import { nomeMaterial, type Item, type Servico } from "@/lib/campoOffline";

// Aba "Visitas" do card do cliente: tudo que foi feito em campo. Serviço finalizado → relatório arquivado (arquivo idêntico ao original) + backup no Drive.
export function ServicosDoCliente({ clienteId, clienteNome }: { clienteId: string; clienteNome: string }) {
  const { usuario } = useAuth();
  const [lista, setLista] = useState<Servico[] | null>(null);
  const [rels, setRels] = useState<Record<string, RelatorioArquivado[]>>({});
  const [gerando, setGerando] = useState<string | null>(null);
  const [msg, setMsg] = useState<string>("");
  const [pasta, setPasta] = useState<string | null | undefined>(undefined);
  const [link, setLink] = useState("");

  async function carregar() {
    const { data } = await supabase.from("servicos_campo").select("*").or(`cliente_id.eq.${clienteId},cliente_nome.ilike.${clienteNome.replace(/[,()]/g, " ")}`).order("data_servico", { ascending: false });
    const ss = (data ?? []) as Servico[];
    setLista(ss);
    if (ss.length) {
      const { data: rr } = await supabase.from("relatorios_campo").select("*").in("servico_id", ss.map(s => s.id)).order("versao", { ascending: false });
      const m: Record<string, RelatorioArquivado[]> = {};
      for (const r of (rr ?? []) as RelatorioArquivado[]) (m[r.servico_id] ??= []).push(r);
      setRels(m);
    }
  }
  useEffect(() => {
    carregar();
    supabase.from("clientes").select("drive_pasta_id").eq("id", clienteId).maybeSingle().then(({ data, error }) => setPasta(error ? undefined : ((data as { drive_pasta_id?: string | null } | null)?.drive_pasta_id ?? null)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clienteId, clienteNome]);

  async function pdf(s: Servico) {
    setGerando(s.id); setMsg("");
    try {
      const ult = rels[s.id]?.[0];
      if (ult && (await baixarPorCaminho(ult.arquivo_path, ult.nome_arquivo))) return;
      const { data } = await supabase.from("servicos_campo_itens").select("*").eq("servico_id", s.id).order("ordem");
      const { data: c } = await supabase.from("clientes").select("cnpj").eq("id", clienteId).maybeSingle();
      await baixarPdfServico(s, (data ?? []) as Item[], { cnpj: (c as { cnpj?: string | null } | null)?.cnpj ?? null });
    } finally { setGerando(null); }
  }
  async function reenviar(r: RelatorioArquivado) {
    setGerando(r.id); setMsg("");
    const x = await pedirBackupDrive(r.id);
    setMsg(x.ok ? "Backup enviado ao Drive." : `Não consegui enviar ao Drive: ${x.erro}`);
    await carregar(); setGerando(null);
  }
  async function vincular() {
    const id = link.match(/folders\/([\w-]+)/)?.[1] ?? (/^[\w-]{20,}$/.test(link.trim()) ? link.trim() : null);
    if (!id) { setMsg("Cole o link da pasta do Drive (https://drive.google.com/drive/folders/…)."); return; }
    const { error } = await supabase.from("clientes").update({ drive_pasta_id: id }).eq("id", clienteId);
    if (error) setMsg(`Não consegui vincular: ${error.message}`); else { setPasta(id); setLink(""); setMsg("Pasta vinculada. Os próximos relatórios deste cliente vão para ela."); }
  }

  if (lista === null) return <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-gray-300" /></div>;

  return (
    <div className="space-y-2">
      {usuario?.perfil === "admin" && pasta !== undefined && (
        <div className="rounded-lg border border-gray-100 bg-gray-50 px-3 py-2 text-xs text-gray-600">
          <p><b>Pasta do cliente no Google Drive:</b> {pasta ? <a className="text-[#1a6b2f] underline" href={`https://drive.google.com/drive/folders/${pasta}`} target="_blank" rel="noreferrer">vinculada</a> : "será criada ou localizada automaticamente no primeiro relatório."}</p>
          <div className="mt-1.5 flex gap-1.5">
            <input value={link} onChange={e => setLink(e.target.value)} placeholder="Colar link de uma pasta existente para vincular" className="min-w-0 flex-1 rounded-md border border-gray-300 bg-white px-2 py-1 text-xs" />
            <button onClick={vincular} className="rounded-md bg-white px-2.5 py-1 text-xs font-bold text-gray-700 ring-1 ring-gray-300">Vincular</button>
          </div>
        </div>
      )}
      {msg && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">{msg}</p>}
      {lista.length === 0 && <p className="py-8 text-center text-sm text-gray-400">Nenhuma visita registrada no Serviço de Campo.</p>}
      {lista.map(s => {
        const r = s.resumo;
        const mats = r ? Object.entries(r.materiais ?? {}).map(([k, v]) => `${v}× ${nomeMaterial(k)}`).join(", ") : "";
        const ult = rels[s.id]?.[0];
        return (
          <div key={s.id} className="rounded-lg border border-gray-100 bg-white px-3 py-2.5">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-gray-800">{new Date(s.data_servico + "T00:00:00").toLocaleDateString("pt-BR")} · {s.tipo === "vistoria" ? "Vistoria (DTS)" : "Serviço (DTE)"} · {s.descricao || "Serviço"}</p>
                <p className="text-[11px] text-gray-500">{s.tecnico_nome || "—"} · {s.status === "finalizado" ? "Finalizado" : "Em andamento"}</p>
                {r && <p className="mt-1 text-xs text-gray-600">{r.portas} porta{r.portas !== 1 ? "s" : ""} · {r.manutencao} manut. · {r.execucoes} instal. · {r.inviabilidades} inviáv. · {r.condenacoes} cond.</p>}
                {mats && <p className="mt-0.5 text-[11px] text-gray-400">{mats}</p>}
                {ult && (
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-gray-500">
                    <span>Relatório arquivado · v{ult.versao} · nº {ult.registro} · impressão {ult.sha256.slice(0, 10)}…</span>
                    {ult.drive_file_id
                      ? <span className="inline-flex items-center gap-1 text-green-700"><CheckCircle2 className="h-3 w-3" />Backup no Drive{ult.drive_url && <a href={ult.drive_url} target="_blank" rel="noreferrer" className="inline-flex items-center underline"><ExternalLink className="ml-0.5 h-3 w-3" /></a>}</span>
                      : <button onClick={() => reenviar(ult)} disabled={gerando === ult.id} className="inline-flex items-center gap-1 font-semibold text-amber-700 underline disabled:opacity-50"><RefreshCw className="h-3 w-3" />{ult.drive_erro ? "Drive falhou, reenviar" : "Drive pendente, enviar"}</button>}
                  </p>
                )}
                {ult?.drive_erro && !ult.drive_file_id && <p className="text-[11px] text-red-600">{ult.drive_erro}</p>}
              </div>
              <button onClick={() => pdf(s)} disabled={gerando === s.id} className="flex items-center gap-1 rounded-lg bg-[#1a6b2f] px-2.5 py-1.5 text-xs font-bold text-white disabled:opacity-50">
                {gerando === s.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileDown className="h-3.5 w-3.5" />}PDF
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
