import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { Search, CheckCircle2, Circle, FileText, Link2, Link2Off, Loader2, Trash2, Upload, ExternalLink, AlertTriangle } from "lucide-react";

export interface OrcEnviado {
  id: string; lead_id: string; numero: string | null; valor: number | null;
  arquivo_nome: string | null; arquivo_path: string | null;
  ca_venda_id: string | null; ca_status: string | null; ca_cliente: string | null;
  escolhido: boolean; escolhido_em: string | null; criado_em: string;
}

const brl = (v: number | null | undefined) => v != null ? v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : "—";

// ─── Lê o PDF no navegador: número do orçamento e total ──────────────────────
async function lerPdf(file: File): Promise<{ numero: string | null; valor: number | null; texto: string }> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  let texto = "";
  for (let i = 1; i <= Math.min(doc.numPages, 4); i++) {
    const pg = await doc.getPage(i);
    const c = await pg.getTextContent();
    texto += c.items.map(it => ("str" in it ? it.str : "")).join(" ") + "\n";
  }
  const t = texto.replace(/\s+/g, " ");
  const padroes = [
    /or[çc]amento\s*(?:n[º°o.]*|#|:)?\s*(\d{1,9})\b/i,
    /proposta\s*(?:comercial\s*)?(?:n[º°o.]*|#|:)?\s*(\d{1,9})\b/i,
    /(?:venda|pedido)\s*(?:n[º°o.]*|#|:)?\s*(\d{1,9})\b/i,
    /\bn[º°o.]+\s*(\d{2,9})\b/i,
  ];
  let numero: string | null = null;
  for (const re of padroes) { const m = t.match(re); if (m) { numero = m[1].replace(/^0+/, "") || m[1]; break; } }
  // Nome do arquivo também ajuda ("Orçamento 1234.pdf")
  if (!numero) { const m = file.name.match(/(\d{2,9})/); if (m) numero = m[1].replace(/^0+/, ""); }
  // Total: último "R$ 1.234,56" depois da palavra total
  let valor: number | null = null;
  const tot = [...t.matchAll(/total[^\d]{0,30}(?:R\$)?\s*([\d.]+,\d{2})/gi)].pop();
  if (tot) valor = Number(tot[1].replace(/\./g, "").replace(",", "."));
  return { numero, valor, texto: t };
}

export function OrcamentosEnviados({
  leadId, fechado, onValorCard, onMudou, leadEmpresa, leadNome, leadCnpj,
}: {
  leadId: string;
  leadEmpresa?: string; leadNome?: string; leadCnpj?: string;
  fechado: boolean;
  /** valor que o card do CRM deve mostrar (orçamento escolhido, ou o mais recente se nenhum foi escolhido) */
  onValorCard: (valor: number) => void;
  onMudou?: () => void;
}) {
  const [itens, setItens] = useState<OrcEnviado[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [tabelaFalta, setTabelaFalta] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // ── Buscar orçamentos em aberto no Conta Azul e vincular ao card ──
  type VendaCA = { id: string; numero: string | null; cliente_nome: string; cliente_documento: string | null; valor_total: number; status: string; data_emissao: string | null };
  const [buscaAberta, setBuscaAberta] = useState(false);
  const [termo, setTermo] = useState("");
  const [resultados, setResultados] = useState<VendaCA[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [vinculando, setVinculando] = useState<string | null>(null);

  async function buscarCA(t: string) {
    setBuscando(true); setErro("");
    const digitos = t.replace(/\D/g, "");
    let q = supabase.from("ca_vendas").select("id, numero, cliente_nome, cliente_documento, valor_total, status, data_emissao")
      .or("status.ilike.%orcamento%,status.ilike.%orçamento%").order("data_emissao", { ascending: false }).limit(60);
    const termoLimpo = t.trim().replace(/[%,()]/g, " ");
    if (digitos.length >= 11) q = q.ilike("cliente_documento", `%${digitos}%`);
    else if (/^\d{1,9}$/.test(termoLimpo)) q = q.ilike("numero", `%${termoLimpo}%`);
    else if (termoLimpo) q = q.ilike("cliente_nome", `%${termoLimpo}%`);
    const { data, error } = await q;
    setBuscando(false);
    if (error) { setErro(`Erro ao buscar no Conta Azul: ${error.message}`); return; }
    setResultados((data ?? []) as VendaCA[]);
  }

  function abrirBusca() {
    const inicial = (leadCnpj && leadCnpj.replace(/\D/g, "").length >= 11) ? leadCnpj : (leadEmpresa || leadNome || "");
    setTermo(inicial); setBuscaAberta(v => !v);
    if (!buscaAberta) void buscarCA(inicial);
  }

  async function vincularVenda(v: VendaCA) {
    setVinculando(v.id); setErro("");
    const { error } = await supabase.from("crm_orcamentos_enviados").insert({
      lead_id: leadId, numero: (v.numero ?? "").replace(/\D/g, "").replace(/^0+/, "") || null, valor: v.valor_total,
      arquivo_nome: null, arquivo_path: null, ca_venda_id: v.id, ca_status: v.status, ca_cliente: v.cliente_nome,
    });
    setVinculando(null);
    if (error) { setErro(`Erro ao vincular: ${error.message}`); return; }
    await carregar();
    const { data } = await supabase.from("crm_orcamentos_enviados").select("*").eq("lead_id", leadId).order("criado_em", { ascending: false });
    if (data && !fechado) await sincronizarValorCard(data as OrcEnviado[]);
    onMudou?.();
  }

  const carregar = useCallback(async () => {
    const { data, error } = await supabase.from("crm_orcamentos_enviados").select("*").eq("lead_id", leadId).order("criado_em", { ascending: false });
    if (error) { setTabelaFalta(true); setCarregando(false); return; }
    setTabelaFalta(false);
    setItens((data ?? []) as OrcEnviado[]);
    setCarregando(false);
  }, [leadId]);

  useEffect(() => { setCarregando(true); setItens([]); void carregar(); }, [carregar]);

  async function vincular() {
    // cruza com o Conta Azul (função SQL) e recarrega
    const { error } = await supabase.rpc("fn_vincular_orcamentos_ca");
    if (error) setErro(`Não consegui cruzar com o Conta Azul: ${error.message}`);
    await carregar();
    onMudou?.();
  }

  async function sincronizarValorCard(lista: OrcEnviado[]) {
    const alvo = lista.find(o => o.escolhido) ?? lista[0];
    if (alvo?.valor && alvo.valor > 0) {
      await supabase.from("crm_leads").update({ valor_estimado: alvo.valor }).eq("id", leadId);
      onValorCard(alvo.valor);
    }
  }

  async function adicionar(files: FileList | null) {
    if (!files?.length) return;
    setEnviando(true); setErro("");
    try {
      for (const file of Array.from(files)) {
        if (!/\.pdf$/i.test(file.name)) { setErro("Só aceito arquivos PDF."); continue; }
        let lido: Awaited<ReturnType<typeof lerPdf>> = { numero: null, valor: null, texto: "" };
        try { lido = await lerPdf(file); } catch { /* PDF ilegível: segue e deixa o número para digitar */ }
        const path = `enviados/${leadId}/${Date.now()}_${file.name.replace(/[^\w.\-]+/g, "_")}`;
        const { error: up } = await supabase.storage.from("propostas").upload(path, file, { contentType: "application/pdf", upsert: false });
        if (up) { setErro(`Falha ao guardar o PDF: ${up.message}`); continue; }
        const { error } = await supabase.from("crm_orcamentos_enviados").insert({
          lead_id: leadId, numero: lido.numero, valor: lido.valor, arquivo_nome: file.name, arquivo_path: path,
        });
        if (error) { setErro(`Erro ao salvar: ${error.message}. Rode a migration 20261218_orcamentos_enviados.sql.`); }
      }
      await vincular();
      const { data } = await supabase.from("crm_orcamentos_enviados").select("*").eq("lead_id", leadId).order("criado_em", { ascending: false });
      if (data && !fechado) await sincronizarValorCard(data as OrcEnviado[]);
    } finally { setEnviando(false); if (inputRef.current) inputRef.current.value = ""; }
  }

  async function salvarCampo(o: OrcEnviado, campo: "numero" | "valor", v: string) {
    const novo = campo === "valor" ? (v.trim() ? Number(v.replace(/\./g, "").replace(",", ".")) : null) : (v.replace(/\D/g, "").replace(/^0+/, "") || null);
    if (campo === "valor" && novo != null && Number.isNaN(novo)) return;
    if ((o[campo] ?? null) === novo) return;
    await supabase.from("crm_orcamentos_enviados").update({ [campo]: novo, ...(campo === "numero" ? { ca_venda_id: null, ca_status: null } : {}) }).eq("id", o.id);
    await vincular();
    const { data } = await supabase.from("crm_orcamentos_enviados").select("*").eq("lead_id", leadId).order("criado_em", { ascending: false });
    if (data && !fechado) await sincronizarValorCard(data as OrcEnviado[]);
  }

  async function escolher(o: OrcEnviado) {
    setErro("");
    // limpa o anterior e marca este (índice único: só um escolhido por lead)
    await supabase.from("crm_orcamentos_enviados").update({ escolhido: false, escolhido_em: null }).eq("lead_id", leadId).eq("escolhido", true);
    if (!o.escolhido) {
      const { error } = await supabase.from("crm_orcamentos_enviados").update({ escolhido: true, escolhido_em: new Date().toISOString() }).eq("id", o.id);
      if (error) setErro(error.message);
      else if (o.valor && o.valor > 0) { await supabase.from("crm_leads").update({ valor_estimado: o.valor }).eq("id", leadId); onValorCard(o.valor); }
    }
    await vincular();
  }

  async function remover(o: OrcEnviado) {
    if (!confirm(`Remover o orçamento ${o.numero ? "nº " + o.numero : o.arquivo_nome}?`)) return;
    if (o.arquivo_path) await supabase.storage.from("propostas").remove([o.arquivo_path]);
    await supabase.from("crm_orcamentos_enviados").delete().eq("id", o.id);
    await carregar();
  }

  async function abrir(o: OrcEnviado) {
    if (!o.arquivo_path) return;
    const { data } = await supabase.storage.from("propostas").createSignedUrl(o.arquivo_path, 300);
    if (data?.signedUrl) window.open(data.signedUrl, "_blank", "noopener");
  }

  const escolhido = itens.find(i => i.escolhido);

  return (
    <div className="border-b border-gray-100 bg-white px-5 py-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-gray-400">
          <FileText className="h-3.5 w-3.5" /> Orçamentos enviados ao cliente
          {itens.length > 0 && <span className="rounded-full bg-gray-100 px-1.5 py-0.5 text-[10px] font-bold text-gray-500">{itens.length}</span>}
        </p>
        <div className="flex items-center gap-2">
          <button onClick={abrirBusca} disabled={tabelaFalta}
            className={cn("flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold disabled:opacity-50", buscaAberta ? "border-sky-400 bg-sky-50 text-sky-700" : "border-sky-300 text-sky-600 hover:bg-sky-50")}>
            <Link2 className="h-3.5 w-3.5" /> Buscar no Conta Azul
          </button>
          <input ref={inputRef} type="file" accept="application/pdf,.pdf" multiple className="hidden" onChange={e => adicionar(e.target.files)} />
          <button onClick={() => inputRef.current?.click()} disabled={enviando || tabelaFalta}
            className="flex items-center gap-1.5 rounded-lg border border-[#1a6b2f] px-2.5 py-1.5 text-xs font-semibold text-[#1a6b2f] hover:bg-green-50 disabled:opacity-50">
            {enviando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
            {enviando ? "Lendo PDF…" : "Anexar PDF"}
          </button>
        </div>
      </div>

      {buscaAberta && (
        <div className="mb-3 rounded-xl border border-sky-200 bg-sky-50/50 p-3">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-sky-700">Orçamentos em aberto no Conta Azul</p>
          <form className="mb-2 flex gap-2" onSubmit={e => { e.preventDefault(); void buscarCA(termo); }}>
            <input value={termo} onChange={e => setTermo(e.target.value)} placeholder="Nome do cliente, CNPJ ou nº do orçamento"
              className="min-w-0 flex-1 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-sky-400" />
            <button type="submit" className="flex items-center gap-1 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700">
              {buscando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />} Buscar
            </button>
          </form>
          {buscando ? null : resultados.length === 0 ? (
            <p className="text-xs text-gray-500">Nenhum orçamento em aberto encontrado. Tente só uma parte do nome, ou deixe vazio para ver os mais recentes. A lista vem da última sincronização com o Conta Azul.</p>
          ) : (
            <ul className="max-h-64 space-y-1.5 overflow-y-auto">
              {resultados.map(v => {
                const jaTem = itens.some(i => i.ca_venda_id === v.id);
                return (
                  <li key={v.id} className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-gray-800">Orçamento nº {v.numero ?? "—"} <span className="font-normal text-gray-400">· {v.cliente_nome}</span></p>
                      <p className="text-[11px] text-gray-400">{v.data_emissao ? new Date(v.data_emissao).toLocaleDateString("pt-BR") : "sem data"}</p>
                    </div>
                    <span className="shrink-0 text-xs font-bold tabular-nums text-[#1a6b2f]">{brl(v.valor_total)}</span>
                    <a href={`https://app.contaazul.com/sales/quotes/${v.id}`} target="_blank" rel="noopener noreferrer" title="Abrir no Conta Azul" className="shrink-0 text-gray-400 hover:text-sky-600"><ExternalLink className="h-3.5 w-3.5" /></a>
                    <button disabled={jaTem || vinculando === v.id} onClick={() => vincularVenda(v)}
                      className="shrink-0 rounded-md bg-[#1a6b2f] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#155824] disabled:bg-gray-200 disabled:text-gray-400">
                      {jaTem ? "Vinculado" : vinculando === v.id ? "…" : "Vincular"}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {tabelaFalta && (
        <p className="mb-2 flex items-start gap-1.5 rounded-lg bg-amber-50 p-2 text-xs text-amber-800">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> Falta rodar a migration <b>20261218_orcamentos_enviados.sql</b> no Supabase.
        </p>
      )}
      {erro && <p className="mb-2 rounded-lg bg-red-50 p-2 text-xs text-red-700">{erro}</p>}

      {carregando ? <Loader2 className="h-4 w-4 animate-spin text-gray-300" />
        : itens.length === 0 && !tabelaFalta ? (
          <p className="text-xs text-gray-400">Anexe aqui cada orçamento que enviar. O sistema lê o número, procura no Conta Azul e, quando o cliente fechar, você marca qual foi o escolhido.</p>
        ) : (
          <ul className="space-y-2">
            {itens.map(o => {
              const vinculado = !!o.ca_venda_id;
              const fat = (o.ca_status ?? "").toUpperCase().includes("FATURADO");
              return (
                <li key={o.id} className={cn("rounded-xl border p-3", o.escolhido ? "border-[#1a6b2f] bg-green-50/60" : "border-gray-200")}>
                  <div className="flex items-start gap-2">
                    <button onClick={() => escolher(o)} title={o.escolhido ? "Desmarcar" : "O cliente fechou este"} className="mt-0.5 shrink-0">
                      {o.escolhido ? <CheckCircle2 className="h-5 w-5 text-[#1a6b2f]" /> : <Circle className="h-5 w-5 text-gray-300 hover:text-[#1a6b2f]" />}
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <button onClick={() => abrir(o)} className="flex max-w-full items-center gap-1 truncate text-xs font-semibold text-gray-800 hover:underline">
                          <FileText className="h-3.5 w-3.5 shrink-0 text-gray-400" /><span className="truncate">{o.arquivo_nome ?? `Orçamento nº ${o.numero ?? "—"} (Conta Azul)`}</span>
                        </button>
                        {o.escolhido && <span className="rounded-full bg-[#1a6b2f] px-2 py-0.5 text-[10px] font-bold text-white">ESCOLHIDO</span>}
                        {vinculado
                          ? <span className={cn("flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold", fat ? "bg-emerald-100 text-emerald-700" : "bg-sky-100 text-sky-700")}><Link2 className="h-3 w-3" />Conta Azul · {fat ? "VENDA FATURADA" : (o.ca_status ?? "").toUpperCase() || "vinculado"}</span>
                          : <span className="flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-semibold text-gray-500"><Link2Off className="h-3 w-3" />{o.numero ? "Não achei no Conta Azul (ainda)" : "Sem número"}</span>}
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-3">
                        <label className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">Nº
                          <input defaultValue={o.numero ?? ""} key={`n${o.id}${o.numero}`} onBlur={e => salvarCampo(o, "numero", e.target.value)} inputMode="numeric"
                            className="ml-1 w-20 rounded-md border border-gray-200 px-2 py-1 text-xs font-semibold normal-case text-gray-800 outline-none focus:border-[#1a6b2f]" />
                        </label>
                        {vinculado ? (
                          <span className="text-sm font-bold tabular-nums text-[#1a6b2f]" title="Valor vindo do Conta Azul">{brl(o.valor)}</span>
                        ) : (
                          <label className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">Valor
                            <input defaultValue={o.valor != null ? String(o.valor).replace(".", ",") : ""} key={`v${o.id}${o.valor}`} onBlur={e => salvarCampo(o, "valor", e.target.value)} inputMode="decimal" placeholder="0,00"
                              className="ml-1 w-28 rounded-md border border-gray-200 px-2 py-1 text-xs font-semibold normal-case text-gray-800 outline-none focus:border-[#1a6b2f]" />
                          </label>
                        )}
                        {o.ca_cliente && <span className="truncate text-[11px] text-gray-400">{o.ca_cliente}</span>}
                        <button onClick={() => remover(o)} className="ml-auto text-gray-300 hover:text-red-500" title="Remover"><Trash2 className="h-3.5 w-3.5" /></button>
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

      {escolhido && (
        <p className="mt-2 flex items-start gap-1.5 text-[11px] text-gray-500">
          <ExternalLink className="mt-0.5 h-3 w-3 shrink-0" />
          O valor do card é <b className="text-gray-700">{brl(escolhido.valor)}</b> (orçamento {escolhido.numero ?? "—"}).{" "}
          {(escolhido.ca_status ?? "").toUpperCase().includes("FATURADO")
            ? "A venda já foi faturada: o pedido segue o fluxo na Logística."
            : escolhido.ca_venda_id ? "Quando virar venda FATURADA no Conta Azul, o pedido nasce sozinho na Logística." : "Assim que o número aparecer no Conta Azul, o vínculo é feito."}
        </p>
      )}
      {itens.length > 0 && (
        <button onClick={vincular} className="mt-2 text-[11px] font-semibold text-[#1a6b2f] hover:underline">Conferir de novo no Conta Azul</button>
      )}
    </div>
  );
}
