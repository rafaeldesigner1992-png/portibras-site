import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { Search, CheckCircle2, Circle, FileText, Link2, Link2Off, Loader2, Trash2, Upload, ExternalLink, AlertTriangle } from "lucide-react";

export interface OrcEnviado {
  id: string; lead_id: string; numero: string | null; valor: number | null;
  arquivo_nome: string | null; arquivo_path: string | null;
  ca_venda_id: string | null; ca_status: string | null; ca_cliente: string | null;
  escolhido: boolean; escolhido_em: string | null; criado_em: string;
  detalhe?: DetalheCA | null;
}

export interface DetalheCA {
  numero?: string | null; situacao?: unknown; total?: number | null; data_emissao?: string | null;
  validade?: string | null; prazo_entrega?: string | null; observacao?: string | null;
  pagamento?: { forma?: string | null; observacoes?: string | null; condicao?: string | null; parcelas?: { numero: number | string; vencimento: string | null; valor: number | null }[]; ultimo_vencimento?: string | null };
  itens?: { nome: string; descricao?: string | null; quantidade: number; unidade?: string | null; valor_unitario: number | null; valor_total: number | null }[];
  bruto?: unknown;
  descricao?: string | null; vendedor?: string | null;
  total_bruto?: number | null; desconto?: number | null; total_liquido?: number | null;
  _v?: number;
}

// ─── Lê do JSON bruto do Conta Azul o que o mapeamento direto não pegou ─────────
const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
function varrer(o: unknown, caminho = "", prof = 0, saida: { k: string; caminho: string; v: unknown; prof: number }[] = []) {
  if (prof > 6 || o == null) return saida;
  if (Array.isArray(o)) { o.slice(0, 40).forEach((x, i) => varrer(x, `${caminho}[${i}]`, prof + 1, saida)); return saida; }
  if (typeof o === "object") {
    for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
      const cam = caminho ? `${caminho}.${k}` : k;
      if (v !== null && typeof v === "object") varrer(v, cam, prof + 1, saida);
      else saida.push({ k: semAcento(k), caminho: semAcento(cam), v, prof });
    }
  }
  return saida;
}
const comoNum = (v: unknown) => { const n = typeof v === "number" ? v : Number(String(v ?? "").replace(/\./g, "").replace(",", ".")); return Number.isFinite(n) ? n : null; };

/** Completa o detalhe com desconto, total bruto/líquido, observações de pagamento, prazo, validade, descrição e vendedor */
export function enriquecer(d: DetalheCA): DetalheCA {
  const b = d.bruto as { venda?: unknown } | undefined;
  const vendaRaw = (b && typeof b === "object" && "venda" in b ? (b as { venda: unknown }).venda : null) ?? null;
  const campos = varrer(vendaRaw);
  const achar = (re: RegExp, evitarItens = true) => campos
    .filter(c => re.test(c.k) && !(evitarItens && /item|produto|servico\[/.test(c.caminho)) && c.v !== "" && c.v !== null)
    .sort((a, c) => a.prof - c.prof)[0]?.v;
  const txt = (v: unknown) => (v == null || v === "" ? null : String(v));

  const out: DetalheCA = { ...d, pagamento: { ...(d.pagamento ?? {}) } };
  const formaLimpa = out.pagamento!.forma && out.pagamento!.forma !== "null" ? out.pagamento!.forma : null;
  out.pagamento!.forma = formaLimpa ?? txt(achar(/forma.*pag|tipo.*pag|metodo.*pag/)) ?? null;
  out.pagamento!.observacoes = txt(out.pagamento!.observacoes) ?? txt(achar(/observ.*pag|pag.*observ|notes?.*pay|obs.*pag/)) ?? null;
  const desc = comoNum(d.desconto ?? achar(/^(valor_)?desconto/));
  const bruto = comoNum(d.total_bruto ?? achar(/bruto|gross/));
  const liq = comoNum(d.total_liquido ?? achar(/liquido|net/)) ?? d.total ?? null;
  out.desconto = desc; out.total_bruto = bruto; out.total_liquido = liq;
  if (out.total == null && liq != null) out.total = liq;
  out.validade = d.validade ?? txt(achar(/validade|valid/));
  out.prazo_entrega = d.prazo_entrega ?? txt(achar(/previs.*entrega|prazo.*entrega|entrega|delivery/));
  out.data_emissao = d.data_emissao ?? txt(achar(/^data_(da_)?(venda|emissao|orcamento)$|^data$|emissao/));
  const descCand = campos.filter(c => /^descricao$|^description$/.test(c.k) && !/situac|status|pagamento|parcela|condicao/.test(c.caminho) && c.v)
    .sort((a, c) => a.prof - c.prof)[0]?.v;
  out.descricao = (d.descricao && d.descricao !== "Em andamento" ? d.descricao : null) ?? txt(descCand) ?? null;
  const vend = achar(/vendedor.*(nome|name)|^vendedor$|seller/);
  out.vendedor = d.vendedor ?? txt(vend);
  out._v = 2;
  return out;
}

/** Resumo em texto das condições do orçamento, para o card do pedido */
export function resumoCondicoes(numero: string | null | undefined, d: DetalheCA): string {
  const f = (v?: number | null) => (v ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const linhas = [`— Orçamento nº ${numero ?? ""} (Conta Azul) —`];
  if (d.descricao) linhas.push(`Descrição: ${d.descricao}`);
  if (d.pagamento?.observacoes) linhas.push(`Pagamento: ${d.pagamento.observacoes}`);
  else if (d.pagamento?.forma) linhas.push(`Pagamento: ${d.pagamento.forma}`);
  if (d.total_bruto != null) linhas.push(`Total bruto: ${f(d.total_bruto)}`);
  if (d.desconto) linhas.push(`Desconto: ${f(d.desconto)}`);
  if (d.total_liquido != null) linhas.push(`Total líquido: ${f(d.total_liquido)}`);
  if (d.prazo_entrega) linhas.push(`Previsão de entrega: ${d.prazo_entrega}${/^\d{1,3}$/.test(String(d.prazo_entrega)) ? " dias" : ""}`);
  return linhas.join("\n");
}

/** O status do Conta Azul chega como JSON {"NOME":"ORCAMENTO","DESCRICAO":"EM ANDAMENTO"}: mostra só o nome legível */
export function statusLegivel(s: string | null | undefined): string {
  if (!s) return "";
  try {
    const j = JSON.parse(s);
    const nome = String(j.NOME ?? j.nome ?? "").toUpperCase();
    const desc = String(j.DESCRICAO ?? j.descricao ?? "").toLowerCase();
    return desc ? `${nome} · ${desc}` : nome;
  } catch { return s.toUpperCase(); }
}

/** Importa os materiais do orçamento escolhido (vindos do Conta Azul) para a Aquisição do pedido, se ela ainda estiver vazia */
export async function importarItensOrcamentoParaPedido(leadId: string, pedidoId: string): Promise<number> {
  const { data: o } = await supabase.from("crm_orcamentos_enviados").select("numero, detalhe").eq("lead_id", leadId).eq("escolhido", true).maybeSingle();
  const det = o?.detalhe ? enriquecer(o.detalhe as DetalheCA) : null;
  // condições (pagamento, desconto, prazo) vão para as observações do pedido, uma vez só
  if (det) {
    const { data: ped } = await supabase.from("logistica_pedidos").select("observacoes_crm").eq("id", pedidoId).maybeSingle();
    const atual = (ped?.observacoes_crm as string | null) ?? "";
    if (!atual.includes(`Orçamento nº ${o?.numero ?? ""} (Conta Azul)`)) {
      await supabase.from("logistica_pedidos").update({ observacoes_crm: [atual, resumoCondicoes(o?.numero, det)].filter(Boolean).join("\n\n") }).eq("id", pedidoId);
    }
  }
  const itens = det?.itens ?? [];
  if (!itens.length) return 0;
  const { count } = await supabase.from("logistica_aquisicoes").select("id", { count: "exact", head: true }).eq("pedido_id", pedidoId);
  if (count && count > 0) return 0;
  const { error } = await supabase.from("logistica_aquisicoes").insert(itens.map(it => ({
    pedido_id: pedidoId, nome: it.nome || "Item", quantidade: it.quantidade || 1, unidade: it.unidade || "un",
    custo_unitario: it.valor_unitario, status: "pendente", observacoes: `Vindo do orçamento ${o?.numero ?? ""} (Conta Azul)`,
  })));
  return error ? 0 : itens.length;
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
  leadId, fechado, onValorCard, onMudou, leadEmpresa, leadNome, leadCnpj, onHistorico, salvarRef, onPendentes, atualizarRef, onPropostas,
}: {
  /** botão "Atualizar tudo" do card: salva, puxa o Conta Azul de novo e grava no Histórico e nas Propostas */
  atualizarRef?: React.MutableRefObject<(() => Promise<string>) | null>;
  onPropostas?: () => void;
  /** recarrega o Histórico do card depois de gravar uma linha nele */
  onHistorico?: () => void;
  /** o botão "Salvar" do card chama isto para gravar as edições pendentes */
  salvarRef?: React.MutableRefObject<(() => Promise<void>) | null>;
  onPendentes?: (n: number) => void;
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
  const [rascunho, setRascunho] = useState<Record<string, { numero?: string; valor?: string }>>({});
  const [abertos, setAbertos] = useState<Record<string, boolean>>({});
  const [puxando, setPuxando] = useState<Record<string, boolean>>({});
  const tentouDetalhe = useRef<Set<string>>(new Set());

  async function historico(texto: string) {
    await supabase.from("crm_conversas").insert({ lead_id: leadId, texto, autor: "Sistema" });
    onHistorico?.();
  }

  /** Puxa do Conta Azul tudo da venda: materiais, valor unitário, prazo, pagamento, total */
  async function puxarDetalhe(o: { id: string; ca_venda_id: string | null }, avisar = false) {
    if (!o.ca_venda_id) return;
    setPuxando(p => ({ ...p, [o.id]: true }));
    const { data, error } = await supabase.functions.invoke("detalhe-venda-conta-azul", { body: { venda_id: o.ca_venda_id, orcamento_row_id: o.id } });
    setPuxando(p => ({ ...p, [o.id]: false }));
    if (error || !data?.ok) {
      if (avisar) setErro(`Não consegui puxar os detalhes do Conta Azul: ${data?.error ?? error?.message ?? "erro"}. (A função detalhe-venda-conta-azul precisa estar publicada.)`);
      return;
    }
    await carregar();
  }

  // ── Buscar orçamentos em aberto no Conta Azul e vincular ao card ──
  type VendaCA = { id: string; numero: string | null; cliente_nome: string; cliente_documento: string | null; valor_total: number; status: string; data_emissao: string | null };
  const [buscaAberta, setBuscaAberta] = useState(false);
  const [termo, setTermo] = useState("");
  const [resultados, setResultados] = useState<VendaCA[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [vinculando, setVinculando] = useState<string | null>(null);

  async function buscarCA(t: string, cnpj?: string) {
    setBuscando(true); setErro("");
    const digitos = (cnpj ?? t).replace(/\D/g, "");
    const porCnpj = digitos.length >= 11;
    const { data, error } = await supabase.rpc("fn_buscar_orcamentos_ca", { p_termo: porCnpj ? "" : t.trim(), p_cnpj: porCnpj ? digitos : "" });
    if (error) {
      // migration de busca ainda não rodou: cai na busca simples por nome
      let q = supabase.from("ca_vendas").select("id, numero, cliente_nome, cliente_documento, valor_total, status, data_emissao")
        .or("status.ilike.%orcamento%,status.ilike.%orçamento%").order("data_emissao", { ascending: false }).limit(60);
      const nome = t.trim().replace(/[%,()]/g, " ");
      if (nome && !porCnpj) q = q.ilike("cliente_nome", `%${nome}%`);
      const r = await q; setBuscando(false);
      if (r.error) { setErro(`Erro ao buscar no Conta Azul: ${r.error.message}`); return; }
      setResultados((r.data ?? []) as VendaCA[]);
      if (porCnpj) setErro("A busca por CNPJ precisa da migration 20261218_orcamentos_detalhe.sql. Enquanto isso, busque pelo nome.");
      return;
    }
    setBuscando(false);
    setResultados((data ?? []) as VendaCA[]);
  }

  function abrirBusca() {
    const inicial = (leadCnpj && leadCnpj.replace(/\D/g, "").length >= 11) ? leadCnpj : (leadEmpresa || leadNome || "");
    setTermo(inicial); setBuscaAberta(v => !v);
    if (!buscaAberta) void buscarCA(inicial, leadCnpj);
  }

  async function vincularVenda(v: VendaCA) {
    setVinculando(v.id); setErro("");
    const { data: novo, error } = await supabase.from("crm_orcamentos_enviados").insert({
      lead_id: leadId, numero: (v.numero ?? "").replace(/\D/g, "").replace(/^0+/, "") || null, valor: v.valor_total,
      arquivo_nome: null, arquivo_path: null, ca_venda_id: v.id, ca_status: v.status, ca_cliente: v.cliente_nome,
    }).select().single();
    setVinculando(null);
    if (error) { setErro(`Erro ao vincular: ${error.message}`); return; }
    await historico(`📎 Orçamento nº ${v.numero ?? "—"} do Conta Azul vinculado ao card — ${brl(v.valor_total)} (${statusLegivel(v.status)})`);
    tentouDetalhe.current.add(novo.id);
    await puxarDetalhe({ id: novo.id, ca_venda_id: v.id }, true);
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

  // Detalhes antigos: completa com desconto/pagamento/prazo lidos do bruto e grava de volta (uma vez)
  useEffect(() => {
    const velhos = itens.filter(o => o.detalhe && o.detalhe._v !== 2);
    if (!velhos.length) return;
    (async () => {
      for (const o of velhos) await supabase.from("crm_orcamentos_enviados").update({ detalhe: enriquecer(o.detalhe!) }).eq("id", o.id);
      await carregar();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itens]);

  // Orçamentos ligados ao Conta Azul que ainda não têm os detalhes: puxa uma vez, sozinho
  useEffect(() => {
    itens.forEach(o => {
      if (o.ca_venda_id && !o.detalhe && !tentouDetalhe.current.has(o.id)) { tentouDetalhe.current.add(o.id); void puxarDetalhe(o); }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itens]);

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
      await historico(`📄 ${files.length > 1 ? `${files.length} orçamentos (PDF) anexados` : `Orçamento (PDF) anexado: ${files[0].name}`}`);
    } finally { setEnviando(false); if (inputRef.current) inputRef.current.value = ""; }
  }

  function editar(id: string, campo: "numero" | "valor", v: string) {
    setRascunho(r => ({ ...r, [id]: { ...r[id], [campo]: v } }));
  }

  const nPendentes = Object.keys(rascunho).length;
  useEffect(() => { onPendentes?.(nPendentes); }, [nPendentes, onPendentes]);

  /** Grava as edições de Nº e valor dos orçamentos (botão "Salvar" do card) */
  const salvarTudo = useCallback(async () => {
    const ids = Object.keys(rascunho);
    if (!ids.length) return;
    for (const id of ids) {
      const o = itens.find(x => x.id === id); if (!o) continue;
      const r = rascunho[id];
      const upd: Record<string, unknown> = {};
      if (r.numero !== undefined) {
        const n = r.numero.replace(/\D/g, "").replace(/^0+/, "") || null;
        if (n !== (o.numero ?? null)) { upd.numero = n; upd.ca_venda_id = null; upd.ca_status = null; upd.detalhe = null; tentouDetalhe.current.delete(id); }
      }
      if (r.valor !== undefined) {
        const val = r.valor.trim() ? Number(r.valor.replace(/\./g, "").replace(",", ".")) : null;
        if (val === null || !Number.isNaN(val)) { if (val !== (o.valor ?? null)) upd.valor = val; }
      }
      if (Object.keys(upd).length) await supabase.from("crm_orcamentos_enviados").update(upd).eq("id", id);
    }
    setRascunho({});
    await vincular();
    const { data } = await supabase.from("crm_orcamentos_enviados").select("*").eq("lead_id", leadId).order("criado_em", { ascending: false });
    if (data && !fechado) await sincronizarValorCard(data as OrcEnviado[]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rascunho, itens, leadId, fechado]);
  useEffect(() => { if (salvarRef) salvarRef.current = salvarTudo; }, [salvarRef, salvarTudo]);

  /** Salva edições, cruza com o Conta Azul, puxa os detalhes de novo, e grava no Histórico e nas Propostas */
  const atualizarTudo = useCallback(async (): Promise<string> => {
    await salvarTudo();
    await supabase.rpc("fn_vincular_orcamentos_ca");
    let { data: lista } = await supabase.from("crm_orcamentos_enviados").select("*").eq("lead_id", leadId).order("criado_em", { ascending: false });
    let atuais = (lista ?? []) as OrcEnviado[];
    // puxa de novo cada orçamento ligado ao Conta Azul
    let puxados = 0;
    for (const o of atuais) {
      if (!o.ca_venda_id) continue;
      const { data } = await supabase.functions.invoke("detalhe-venda-conta-azul", { body: { venda_id: o.ca_venda_id, orcamento_row_id: o.id } });
      if (data?.ok) puxados++;
    }
    if (puxados) await supabase.rpc("fn_vincular_orcamentos_ca");
    ({ data: lista } = await supabase.from("crm_orcamentos_enviados").select("*").eq("lead_id", leadId).order("criado_em", { ascending: false }));
    atuais = ((lista ?? []) as OrcEnviado[]).map(o => o.detalhe ? { ...o, detalhe: enriquecer(o.detalhe) } : o);
    for (const o of atuais.filter(x => x.detalhe)) await supabase.from("crm_orcamentos_enviados").update({ detalhe: o.detalhe }).eq("id", o.id);

    // Propostas: uma por orçamento (PDF anexado ou registro do Conta Azul)
    const { data: props } = await supabase.from("crm_propostas").select("id, storage_path").eq("lead_id", leadId).eq("tipo", "orcamento");
    let novasProp = 0;
    for (const o of atuais) {
      const path = o.arquivo_path ?? `conta-azul:${o.id}`;
      const nome = o.arquivo_nome ?? `Orçamento nº ${o.numero ?? "—"} — ${brl(o.valor)} (Conta Azul)`;
      const existente = (props ?? []).find(x => x.storage_path === path);
      // Atualizar tudo nunca muda o status da proposta: ele só vira "fechado" pelo botão da proposta ou ao fechar a etapa do card
      if (existente) await supabase.from("crm_propostas").update({ nome_arquivo: nome }).eq("id", existente.id);
      else { const { error } = await supabase.from("crm_propostas").insert({ lead_id: leadId, tipo: "orcamento", nome_arquivo: nome, storage_path: path, status: "enviado", conteudo: null }); if (!error) novasProp++; }
    }

    // Histórico: uma linha por orçamento, só quando o conteúdo mudou
    const { data: conv } = await supabase.from("crm_conversas").select("texto").eq("lead_id", leadId).like("texto", "📋 Orçamento%").limit(200);
    const jaTem = new Set((conv ?? []).map(c => c.texto as string));
    let novasHist = 0;
    for (const o of atuais) {
      const d = o.detalhe;
      const partes = [`📋 Orçamento nº ${o.numero ?? "—"}${o.ca_venda_id ? " (Conta Azul)" : ""}${o.escolhido ? " — VINCULADO AO CARD" : ""}`,
        o.ca_status ? `Status: ${statusLegivel(o.ca_status)}` : null,
        d?.total_bruto != null ? `Total bruto: ${brl(d.total_bruto)}` : null,
        d?.desconto ? `Desconto: ${brl(d.desconto)}` : null,
        `Total: ${brl(d?.total_liquido ?? o.valor)}`,
        d?.pagamento?.observacoes ? `Pagamento: ${d.pagamento.observacoes}` : null,
        d?.itens?.length ? `Materiais: ${d.itens.map(i => `${i.quantidade}× ${i.nome} (${brl(i.valor_unitario)})`).join("; ")}` : null,
      ].filter(Boolean).join("\n");
      if (!jaTem.has(partes)) { await supabase.from("crm_conversas").insert({ lead_id: leadId, texto: partes, autor: "Sistema" }); novasHist++; }
    }
    await carregar();
    onHistorico?.(); onPropostas?.(); onMudou?.();
    return `Atualizado: ${atuais.length} orçamento(s) · ${puxados} puxado(s) do Conta Azul · ${novasHist} novo(s) no Histórico · ${novasProp} nova(s) em Propostas`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leadId, salvarTudo]);
  useEffect(() => { if (atualizarRef) atualizarRef.current = atualizarTudo; }, [atualizarRef, atualizarTudo]);

  async function escolher(o: OrcEnviado) {
    setErro("");
    // limpa o anterior e marca este (índice único: só um escolhido por lead)
    await supabase.from("crm_orcamentos_enviados").update({ escolhido: false, escolhido_em: null }).eq("lead_id", leadId).eq("escolhido", true);
    if (!o.escolhido) {
      const { error } = await supabase.from("crm_orcamentos_enviados").update({ escolhido: true, escolhido_em: new Date().toISOString() }).eq("id", o.id);
      if (error) setErro(error.message);
      else {
        if (o.valor && o.valor > 0) { await supabase.from("crm_leads").update({ valor_estimado: o.valor }).eq("id", leadId); onValorCard(o.valor); }
      }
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
    <div className="border-b border-gray-100 bg-white px-3 py-3 md:px-5 md:py-4">
      <div className="mb-3 flex flex-col gap-2.5 md:mb-2 md:flex-row md:items-center md:justify-between">
        <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-gray-400 md:text-[10px]">
          <FileText className="h-3.5 w-3.5" /> Orçamentos enviados ao cliente
          {itens.length > 0 && <span className="rounded-full bg-gray-100 px-1.5 py-0.5 text-[10px] font-bold text-gray-500">{itens.length}</span>}
        </p>
        <div className="grid grid-cols-2 gap-2 md:flex md:items-center">
          <button onClick={abrirBusca} disabled={tabelaFalta}
            className={cn("col-span-2 flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-sm font-semibold disabled:opacity-50 md:col-span-1 md:h-auto md:px-2.5 md:py-1.5 md:text-xs", buscaAberta ? "border-sky-400 bg-sky-50 text-sky-700" : "border-sky-300 text-sky-600 hover:bg-sky-50")}>
            <Link2 className="h-3.5 w-3.5" /> Buscar no Conta Azul
          </button>
          <a href="https://pro.contaazul.com/#/ca/vendas/servicos/orcamentos" target="_blank" rel="noopener noreferrer" title="Abrir os orçamentos no Conta Azul"
            className="flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-gray-200 px-3 text-sm font-semibold text-gray-600 hover:bg-gray-50 md:h-auto md:px-2.5 md:py-1.5 md:text-xs">
            Abrir Conta Azul ↗
          </a>
          <input ref={inputRef} type="file" accept="application/pdf,.pdf" multiple className="hidden" onChange={e => adicionar(e.target.files)} />
          <button onClick={() => inputRef.current?.click()} disabled={enviando || tabelaFalta}
            className="flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[#1a6b2f] px-3 text-sm font-semibold text-[#1a6b2f] hover:bg-green-50 disabled:opacity-50 md:h-auto md:px-2.5 md:py-1.5 md:text-xs">
            {enviando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
            {enviando ? "Lendo PDF…" : "Anexar PDF"}
          </button>
        </div>
      </div>

      {buscaAberta && (
        <div className="mb-3 rounded-xl border border-sky-200 bg-sky-50/50 p-3">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-sky-700">Orçamentos em aberto no Conta Azul</p>
          <form className="mb-2 flex flex-col gap-2 sm:flex-row" onSubmit={e => { e.preventDefault(); void buscarCA(termo, termo.replace(/\D/g, "").length >= 11 ? termo : (termo.trim() ? "" : leadCnpj)); }}>
            <input value={termo} onChange={e => setTermo(e.target.value)} placeholder="Nome do cliente, CNPJ ou nº do orçamento"
              className="h-11 min-w-0 flex-1 rounded-lg border border-gray-200 bg-white px-3 text-base outline-none focus:border-sky-400 sm:h-auto sm:py-1.5 sm:text-xs" />
            <button type="submit" className="flex h-11 items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-4 text-sm font-semibold text-white hover:bg-sky-700 sm:h-auto sm:px-3 sm:py-1.5 sm:text-xs">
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
                  <li key={v.id} className="flex flex-wrap items-center gap-x-2 gap-y-2 rounded-lg border border-gray-200 bg-white px-3 py-2.5">
                    <div className="min-w-0 flex-1 basis-[55%]">
                      <p className="text-xs font-semibold text-gray-800 max-sm:whitespace-normal sm:truncate">Orçamento nº {v.numero ?? "—"} <span className="font-normal text-gray-400">· {v.cliente_nome}</span></p>
                      <p className="text-[11px] text-gray-400">{v.data_emissao ? new Date(v.data_emissao).toLocaleDateString("pt-BR") : "sem data"} · {statusLegivel(v.status)}</p>
                    </div>
                    <span className="shrink-0 text-sm font-bold tabular-nums text-[#1a6b2f] sm:text-xs">{brl(v.valor_total)}</span>
                    <a href={`https://app.contaazul.com/sales/quotes/${v.id}`} target="_blank" rel="noopener noreferrer" title="Abrir no Conta Azul" className="shrink-0 p-1.5 text-gray-400 hover:text-sky-600 max-sm:order-last"><ExternalLink className="h-4 w-4" /></a>
                    <button disabled={jaTem || vinculando === v.id} onClick={() => vincularVenda(v)}
                      className="h-10 shrink-0 rounded-md bg-[#1a6b2f] px-3.5 text-xs font-semibold text-white hover:bg-[#155824] disabled:bg-gray-200 disabled:text-gray-400 max-sm:order-last max-sm:flex-1 sm:h-auto sm:px-2.5 sm:py-1 sm:text-[11px]">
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
          <p className="text-xs text-gray-400">Anexe aqui cada orçamento que enviar. O sistema lê o número, procura no Conta Azul e você marca qual deles fica vinculado ao card (o valor dele aparece no card). O orçamento só vira "fechado" ao fechar a etapa do card ou na aba Propostas.</p>
        ) : (
          <ul className="space-y-2">
            {itens.map(o => {
              const vinculado = !!o.ca_venda_id;
              const fat = (o.ca_status ?? "").toUpperCase().includes("FATURADO");
              return (
                <li key={o.id} className={cn("rounded-xl border p-3", o.escolhido ? "border-[#1a6b2f] bg-green-50/60" : "border-gray-200")}>
                  <div className="flex items-start gap-2">
                    <button onClick={() => escolher(o)} title={o.escolhido ? "Desvincular do card" : "Vincular este ao card"} className="mt-0.5 shrink-0">
                      {o.escolhido ? <CheckCircle2 className="h-5 w-5 text-[#1a6b2f]" /> : <Circle className="h-5 w-5 text-gray-300 hover:text-[#1a6b2f]" />}
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <button onClick={() => abrir(o)} className="flex max-w-full items-center gap-1 truncate text-xs font-semibold text-gray-800 hover:underline">
                          <FileText className="h-3.5 w-3.5 shrink-0 text-gray-400" /><span className="truncate">{o.arquivo_nome ?? `Orçamento nº ${o.numero ?? "—"} (Conta Azul)`}</span>
                        </button>
                        {o.escolhido && <span className="rounded-full bg-[#1a6b2f] px-2 py-0.5 text-[10px] font-bold text-white">VINCULADO</span>}
                        {vinculado
                          ? <span className={cn("flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold", fat ? "bg-emerald-100 text-emerald-700" : "bg-sky-100 text-sky-700")}><Link2 className="h-3 w-3" />Conta Azul · {fat ? "VENDA FATURADA" : statusLegivel(o.ca_status) || "vinculado"}</span>
                          : <span className="flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-semibold text-gray-500"><Link2Off className="h-3 w-3" />{o.numero ? "Não achei no Conta Azul (ainda)" : "Sem número"}</span>}
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-3">
                        <label className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">Nº
                          <input value={rascunho[o.id]?.numero ?? o.numero ?? ""} onChange={e => editar(o.id, "numero", e.target.value)} inputMode="numeric"
                            className="ml-1 w-20 rounded-md border border-gray-200 px-2 py-1 text-xs font-semibold normal-case text-gray-800 outline-none focus:border-[#1a6b2f]" />
                        </label>
                        {vinculado ? (
                          <span className="text-sm font-bold tabular-nums text-[#1a6b2f]" title="Valor vindo do Conta Azul">{brl(o.valor)}</span>
                        ) : (
                          <label className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">Valor
                            <input value={rascunho[o.id]?.valor ?? (o.valor != null ? String(o.valor).replace(".", ",") : "")} onChange={e => editar(o.id, "valor", e.target.value)} inputMode="decimal" placeholder="0,00"
                              className="ml-1 w-28 rounded-md border border-gray-200 px-2 py-1 text-xs font-semibold normal-case text-gray-800 outline-none focus:border-[#1a6b2f]" />
                          </label>
                        )}
                        {o.ca_cliente && <span className="truncate text-[11px] text-gray-400">{o.ca_cliente}</span>}
                        <button onClick={() => remover(o)} className="ml-auto p-2 text-gray-300 hover:text-red-500 md:p-0" title="Remover"><Trash2 className="h-4 w-4 md:h-3.5 md:w-3.5" /></button>
                      </div>
                      {vinculado && (
                        <div className="mt-2">
                          <button onClick={() => setAbertos(a => ({ ...a, [o.id]: !a[o.id] }))} className="flex items-center gap-1 text-[11px] font-semibold text-sky-700 hover:underline">
                            {puxando[o.id] ? <Loader2 className="h-3 w-3 animate-spin" /> : abertos[o.id] ? "▾" : "▸"} Detalhes do orçamento (materiais, prazo, pagamento)
                          </button>
                          {abertos[o.id] && <DetalheOrcamento o={o} puxando={!!puxando[o.id]} onAtualizar={() => puxarDetalhe(o, true)} />}
                        </div>
                      )}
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

function DetalheOrcamento({ o, puxando, onAtualizar }: { o: OrcEnviado; puxando: boolean; onAtualizar: () => void }) {
  if (!o.detalhe) return <p className="mt-2 text-xs text-gray-400">{puxando ? "Buscando no Conta Azul…" : "Ainda não puxei os detalhes. "}{!puxando && <button onClick={onAtualizar} className="font-semibold text-sky-700 hover:underline">Puxar agora</button>}</p>;
  const d = enriquecer(o.detalhe);
  const dt = (x?: string | null) => { if (!x) return "—"; const t = new Date(x); return Number.isNaN(t.getTime()) ? String(x) : t.toLocaleDateString("pt-BR"); };
  const prazo = d.prazo_entrega ? (/^\d{1,3}$/.test(String(d.prazo_entrega)) ? `${d.prazo_entrega} dias` : dt(d.prazo_entrega)) : "—";
  const par = d.pagamento?.parcelas ?? [];
  return (
    <div className="mt-2 space-y-3 rounded-lg border border-gray-100 bg-gray-50/60 p-3 text-xs">
      {d.descricao && <p className="text-gray-600"><span className="text-gray-400">Descrição: </span>{d.descricao}</p>}
      {d.itens && d.itens.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead><tr className="text-[10px] uppercase tracking-wide text-gray-400"><th className="pb-1 font-semibold">Material / serviço</th><th className="pb-1 text-right font-semibold">Qtd</th><th className="pb-1 text-right font-semibold">Valor unit.</th><th className="pb-1 text-right font-semibold">Subtotal</th></tr></thead>
            <tbody>
              {d.itens.map((it, i) => (
                <tr key={i} className="border-t border-gray-100">
                  <td className="py-1 pr-2 text-gray-700">{it.nome}{it.descricao ? <span className="block text-[10px] text-gray-400">{it.descricao}</span> : null}</td>
                  <td className="py-1 text-right tabular-nums text-gray-600">{it.quantidade}{it.unidade ? ` ${it.unidade}` : ""}</td>
                  <td className="py-1 text-right tabular-nums text-gray-600">{brl(it.valor_unitario)}</td>
                  <td className="py-1 text-right font-semibold tabular-nums text-gray-800">{brl(it.valor_total)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              {d.total_bruto != null && <tr className="border-t border-gray-200"><td colSpan={3} className="pt-1 text-right text-gray-500">Total bruto</td><td className="pt-1 text-right tabular-nums text-gray-700">{brl(d.total_bruto)}</td></tr>}
              {d.desconto ? <tr><td colSpan={3} className="text-right font-semibold text-amber-600">Desconto</td><td className="text-right font-semibold tabular-nums text-amber-600">− {brl(d.desconto)}</td></tr> : null}
              <tr className="border-t border-gray-200"><td colSpan={3} className="pt-1 text-right font-semibold text-gray-500">Total líquido</td><td className="pt-1 text-right font-bold tabular-nums text-[#1a6b2f]">{brl(d.total_liquido ?? d.total ?? o.valor)}</td></tr>
            </tfoot>
          </table>
        </div>
      ) : <p className="text-gray-400">O Conta Azul não devolveu itens para este orçamento.</p>}
      <div className="grid grid-cols-2 gap-x-4 gap-y-1">
        <p className="col-span-2"><span className="text-gray-400">Pagamento: </span><b className="text-gray-700">{d.pagamento?.observacoes ?? d.pagamento?.forma ?? "—"}</b></p>
        <p><span className="text-gray-400">Previsão de entrega: </span><b className="text-gray-700">{prazo}</b></p>
        <p><span className="text-gray-400">Validade: </span><b className="text-gray-700">{dt(d.validade)}</b></p>
        <p><span className="text-gray-400">Emissão: </span><b className="text-gray-700">{dt(d.data_emissao)}</b></p>
        <p><span className="text-gray-400">Vendedor: </span><b className="text-gray-700">{d.vendedor ?? "—"}</b></p>
      </div>
      {par.length > 0 && <p className="text-gray-500"><span className="text-gray-400">Parcelas: </span>{par.map(p => `${p.numero}ª ${brl(p.valor)} (${dt(p.vencimento)})`).join(" · ")}</p>}
      <button onClick={() => { void navigator.clipboard?.writeText(JSON.stringify(d.bruto, null, 1)); }} className="text-[10px] font-semibold text-gray-400 hover:text-sky-700">Copiar dados brutos</button>
      <details className="text-[10px] text-gray-400"><summary className="cursor-pointer">Dados brutos do Conta Azul</summary><pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-all rounded bg-white p-2">{JSON.stringify(d.bruto, null, 1)}</pre></details>
      <button onClick={onAtualizar} disabled={puxando} className="font-semibold text-sky-700 hover:underline disabled:opacity-50">{puxando ? "Atualizando…" : "Atualizar do Conta Azul"}</button>
    </div>
  );
}
