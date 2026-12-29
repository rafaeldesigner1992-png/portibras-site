import { useCallback, useEffect, useMemo, useState } from "react";
import { Bot, CalendarCheck, Check, ChevronDown, ExternalLink, FileText, FileUp, Loader2, PackageCheck, Paperclip, Sparkles, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { calcularPlano, fmtBR, horasFmt, textoCliente, type Extracao, type TempoServico } from "@/lib/planoEntrega";

type PedidoMin = { id: string; cliente_empresa: string | null; cliente_nome: string | null; data_sinal?: string | null; prazo_entrega?: string | null };
type Linha = { id: string; nome: string; quantidade: number; unidade: string | null; status: string; fabrica?: string | null; previsao_entrega?: string | null; comprado_em?: string | null; boleto_url?: string | null; nf_url?: string | null; suprimento_id?: string | null; custo_unitario?: number | null };
type ItemEst = { id: string; nome: string; codigo: string | null; unidade: string | null; custo_unitario: number | null };
const semAc = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const palavras = (t: string) => new Set(semAc(t).split(/[^a-z0-9]+/).filter((w) => w.length > 2));
// sugere o item da lista de materiais que mais se parece com o nome vendido (o usuário confirma)
function sugerirMaterial(nome: string, lista: ItemEst[]): ItemEst | null {
  const a = palavras(nome); if (!a.size) return null;
  // palavras que mudam o material (com/sem chave, esquerda/direita, tamanho...): se diferem, NÃO é o mesmo material
  const decisivas = (t: Set<string>) => [...t].filter((w) => /^(sem|com|esq|esquerda|dir|direita|simples|dupla|invertida|embutir|sobrepor|helicoidal|mola|chave)$/.test(w) || /\d/.test(w)).sort().join("|");
  const da = decisivas(a);
  let melhor: ItemEst | null = null, nota = 0;
  for (const it of lista) {
    const b = palavras(it.nome); if (decisivas(b) !== da) continue;
    let c = 0; a.forEach((w) => { if (b.has(w)) c++; });
    const n = c / Math.max(a.size, b.size); if (n > nota) { nota = n; melhor = it; }
  }
  return nota >= 0.6 ? melhor : null;
}
type TempoRow = TempoServico & { id: string; origem: string };
const hojeISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

type Doc = { nome: string; path: string; bucket: "propostas" | "dts-documentos"; origem: "comercial" | "anexo" };
const paraBase64 = (f: File) => new Promise<string>((ok, no) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).split(",")[1] ?? "");
  r.onerror = () => no(new Error("leitura"));
  r.readAsDataURL(f);
});

// Aba "Plano" do card da logística: o agente lê o orçamento, monta compras, tarefas, prazos e o mapa de entrega.
export function AgenteLogistica({ pedido, onAplicado }: { pedido: PedidoMin; onAplicado: () => void }) {
  const [semTabelas, setSemTabelas] = useState(false);
  const [ext, setExt] = useState<Extracao | null>(null);
  const [status, setStatus] = useState<"rascunho" | "aprovado" | null>(null);
  const [tempos, setTempos] = useState<TempoRow[]>([]);
  const [sinal, setSinal] = useState(pedido.data_sinal ?? "");
  const [lendo, setLendo] = useState(false);
  const [aplicando, setAplicando] = useState(false);
  const [msg, setMsg] = useState<{ t: "ok" | "erro"; s: string } | null>(null);
  const [compras, setCompras] = useState<Linha[]>([]);
  const [verTempos, setVerTempos] = useState(false);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [docsOk, setDocsOk] = useState(false);
  const [subindo, setSubindo] = useState(false);
  const [venda, setVenda] = useState<{ id: string | null; numero: string | null } | null>(null);
  const [lendoCA, setLendoCA] = useState(false);
  const [autoTentou, setAutoTentou] = useState(false);
  const [suprimentos, setSuprimentos] = useState<ItemEst[]>([]);
  const [sugeriu, setSugeriu] = useState(false);
  type VendaCA = { id: string; numero: string | null; cliente_nome: string | null; valor_total: number | null; status: string | null; data_emissao: string | null };
  const [candidatas, setCandidatas] = useState<VendaCA[] | null>(null);
  const [buscaVenda, setBuscaVenda] = useState("");
  const [buscando, setBuscando] = useState(false);

  const carregarDocs = useCallback(async () => {
    const lista: Doc[] = [];
    const { data: ped } = await supabase.from("logistica_pedidos").select("crm_lead_id, ca_venda_id, ca_venda_numero").eq("id", pedido.id).maybeSingle();
    setVenda({ id: (ped?.ca_venda_id as string) ?? null, numero: (ped?.ca_venda_numero as string) ?? null });
    if (ped?.crm_lead_id) {
      const { data: os } = await supabase.from("crm_orcamentos_enviados").select("arquivo_nome, arquivo_path, escolhido").eq("lead_id", ped.crm_lead_id).not("arquivo_path", "is", null).order("escolhido", { ascending: false });
      (os ?? []).slice(0, 1).forEach((o) => lista.push({ nome: o.arquivo_nome || "Orçamento do Comercial", path: o.arquivo_path as string, bucket: "propostas", origem: "comercial" }));
    }
    const { data: arq } = await supabase.storage.from("dts-documentos").list(`pedidos/${pedido.id}`, { limit: 50 });
    (arq ?? []).filter((a) => a.name && !a.name.startsWith(".")).forEach((a) => lista.push({ nome: a.name.replace(/^\d+-/, ""), path: `pedidos/${pedido.id}/${a.name}`, bucket: "dts-documentos", origem: "anexo" }));
    setDocs(lista); setDocsOk(true);
  }, [pedido.id]);
  useEffect(() => { void carregarDocs(); }, [carregarDocs]);

  type ItemCA = { nome?: string; descricao?: string | null; quantidade?: number; unidade?: string | null; valor_unitario?: number | null; tipo?: string | null };
  // Lê os itens da venda FECHADA (faturada) direto do Conta Azul e monta o rascunho do plano, sem PDF.
  async function lerContaAzul(silencioso = false) {
    if (!venda?.id) { if (!silencioso) setMsg({ t: "erro", s: "Este pedido ainda não está ligado a uma venda faturada do Conta Azul." }); return; }
    setLendoCA(true); if (!silencioso) setMsg(null);
    try {
      let det: { itens?: ItemCA[]; total?: number | null; observacao?: string | null } | null = null;
      const { data: gravado } = await supabase.from("crm_orcamentos_enviados").select("detalhe").eq("ca_venda_id", venda.id).not("detalhe", "is", null).limit(1).maybeSingle();
      if (gravado?.detalhe && Array.isArray((gravado.detalhe as { itens?: unknown[] }).itens) && (gravado.detalhe as { itens: unknown[] }).itens.length) det = gravado.detalhe as typeof det;
      if (!det) {
        const { data, error } = await supabase.functions.invoke("detalhe-venda-conta-azul", { body: { venda_id: venda.id } });
        if (error || !data?.ok) throw new Error(`Não consegui buscar a venda no Conta Azul: ${data?.error ?? error?.message ?? "erro"}`);
        det = data.detalhe;
      }
      const itens = (det?.itens ?? []).filter((i) => i.nome);
      if (!itens.length) throw new Error("A venda do Conta Azul não trouxe itens.");
      const sem = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
      const casaServico = (t: string) => tempos.some((x) => x.palavras.split(",").some((w) => w.trim() && sem(t).includes(sem(w.trim()))));
      const ehServico = (i: ItemCA) => {
        const t = String(i.tipo ?? "").toLowerCase();
        if (t.includes("serv")) return true;
        if (t.includes("prod") || t.includes("mercad")) return false;
        return casaServico(`${i.nome} ${i.descricao ?? ""}`);
      };
      const e: Extracao = {
        cliente: pedido.cliente_empresa || pedido.cliente_nome || null,
        materiais: itens.filter((i) => !ehServico(i)).map((i) => ({ descricao: i.nome as string, quantidade: Number(i.quantidade) || 1, unidade: i.unidade || "un", custo_unitario: null })),
        servicos: itens.filter(ehServico).map((i) => ({ tipo: i.nome as string, descricao: `${i.nome}${i.descricao ? " - " + i.descricao : ""}`, quantidade: Number(i.quantidade) || 1 })),
        pagamento: det?.total ? { total: det.total } : null,
        observacoes: det?.observacao ?? null,
      };
      const { error } = await supabase.from("logistica_planos").upsert({ pedido_id: pedido.id, status: "rascunho", extracao: e, gerado_em: new Date().toISOString() });
      if (error) throw new Error(error.message);
      setExt(e); setStatus("rascunho");
      setMsg({ t: "ok", s: `Venda ${venda.numero ?? ""} do Conta Azul lida: ${e.materiais.length} material(is) e ${e.servicos.length} serviço(s). Confira a divisão abaixo e aprove.` });
    } catch (er) { if (!silencioso) setMsg({ t: "erro", s: (er as Error).message }); }
    setLendoCA(false);
  }
  // pedido com venda ligada e sem plano: já monta o rascunho sozinho (nada é lançado até você aprovar)
  useEffect(() => {
    if (autoTentou || !venda?.id || ext || tempos.length === 0 || semTabelas) return;
    setAutoTentou(true);
    void (async () => {
      const { data } = await supabase.from("logistica_planos").select("pedido_id").eq("pedido_id", pedido.id).maybeSingle();
      if (!data) await lerContaAzul(true);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [venda, ext, tempos, autoTentou, semTabelas]);

  // Pedido sem venda ligada: procura as vendas FATURADAS do mesmo cliente (CNPJ, nome ou termo digitado)
  async function procurarVendas(termo?: string) {
    setBuscando(true);
    const { data: ped } = await supabase.from("logistica_pedidos").select("cnpj, cliente_nome, cliente_empresa, valor_venda").eq("id", pedido.id).maybeSingle();
    const cnpj = String(ped?.cnpj ?? "").replace(/\D/g, "");
    const t = (termo ?? "").trim();
    let q = supabase.from("ca_vendas").select("id, numero, cliente_nome, cliente_documento, valor_total, status, data_emissao").ilike("status", "%FATURAD%").order("data_emissao", { ascending: false }).limit(30);
    if (t) q = q.or(`cliente_nome.ilike.%${t.replace(/[,%]/g, " ")}%,numero.eq.${t.replace(/\D/g, "") || "0"}`);
    else {
      const nome = String(ped?.cliente_empresa || ped?.cliente_nome || "").trim().split(/\s+/).filter((w) => w.length > 3).slice(0, 3).join("%");
      const filtros = [cnpj.length >= 11 ? `cliente_documento.ilike.%${cnpj}%` : "", nome ? `cliente_nome.ilike.%${nome}%` : ""].filter(Boolean);
      if (!filtros.length) { setCandidatas([]); setBuscando(false); return; }
      q = q.or(filtros.join(","));
    }
    const { data } = await q;
    let lista = (data ?? []) as VendaCA[];
    // mais perto do valor do pedido primeiro
    const alvo = Number(ped?.valor_venda ?? 0);
    if (alvo) lista = [...lista].sort((a, b) => Math.abs(Number(a.valor_total ?? 0) - alvo) - Math.abs(Number(b.valor_total ?? 0) - alvo));
    setCandidatas(lista); setBuscando(false);
  }
  async function vincularVenda(v: VendaCA) {
    const { error } = await supabase.from("logistica_pedidos").update({ ca_venda_id: v.id, ca_venda_numero: v.numero }).eq("id", pedido.id);
    if (error) { setMsg({ t: "erro", s: "Não consegui ligar a venda: " + error.message }); return; }
    setVenda({ id: v.id, numero: v.numero }); setCandidatas(null); setAutoTentou(false);
  }
  useEffect(() => { if (venda && !venda.id && candidatas === null && !semTabelas) void procurarVendas(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [venda]);

  async function abrirDoc(d: Doc) {
    const { data } = await supabase.storage.from(d.bucket).createSignedUrl(d.path, 300);
    if (data?.signedUrl) window.open(data.signedUrl, "_blank", "noopener");
    else setMsg({ t: "erro", s: "Não consegui abrir o arquivo." });
  }
  async function lerDoc(d: Doc) {
    const { data, error } = await supabase.storage.from(d.bucket).download(d.path);
    if (error || !data) { setMsg({ t: "erro", s: "Não consegui baixar o arquivo para o agente ler." }); return; }
    await lerPdf(new File([data], d.nome, { type: "application/pdf" }));
  }
  async function anexarPedidoCliente(files: FileList) {
    setSubindo(true); setMsg(null);
    for (const f of Array.from(files)) {
      const limpo = f.name.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9._-]+/g, "_");
      const { error } = await supabase.storage.from("dts-documentos").upload(`pedidos/${pedido.id}/${Date.now()}-${limpo}`, f, { contentType: f.type || undefined, upsert: false });
      if (error) { setMsg({ t: "erro", s: "Não consegui anexar: " + error.message }); break; }
    }
    await carregarDocs(); setSubindo(false);
  }
  async function removerDoc(d: Doc) {
    if (!confirm(`Remover "${d.nome}" deste pedido?`)) return;
    await supabase.storage.from(d.bucket).remove([d.path]);
    await carregarDocs();
  }

  const carregar = useCallback(async () => {
    const [pl, tm, aq] = await Promise.all([
      supabase.from("logistica_planos").select("*").eq("pedido_id", pedido.id).maybeSingle(),
      supabase.from("logistica_tempos_servico").select("*").order("servico"),
      supabase.from("logistica_aquisicoes").select("*").eq("pedido_id", pedido.id).order("criado_em"),
    ]);
    if (pl.error && /logistica_planos|relation|does not exist/i.test(pl.error.message)) { setSemTabelas(true); return; }
    if (pl.data) { setExt(pl.data.extracao as Extracao); setStatus(pl.data.status); }
    setTempos((tm.data ?? []) as TempoRow[]);
    setCompras((aq.data ?? []) as Linha[]);
  }, [pedido.id]);
  useEffect(() => { void carregar(); }, [carregar]);
  useEffect(() => { void supabase.from("logistica_suprimentos").select("id,nome,codigo,unidade,custo_unitario").order("nome").then(({ data }) => setSuprimentos((data ?? []) as ItemEst[])); }, []);

  // grava as escolhas do plano (o que comprar, o que executar, qual item da lista de materiais) sem precisar aprovar
  async function mudarExt(novo: Extracao) {
    setExt(novo);
    await supabase.from("logistica_planos").update({ extracao: novo }).eq("pedido_id", pedido.id);
  }
  // 1ª vez: sugere o vínculo de cada material com a lista de materiais (fica marcado "sugerido" até você confirmar)
  useEffect(() => {
    if (sugeriu || !ext || !suprimentos.length) return;
    setSugeriu(true);
    let mudou = false;
    const mats = ext.materiais.map((m) => {
      if (m.suprimento_id || m.suprimento_auto === false) return m;
      const sug = sugerirMaterial(m.descricao, suprimentos);
      if (!sug) return m;
      mudou = true; return { ...m, suprimento_id: sug.id, suprimento_nome: sug.nome, suprimento_auto: true, custo_unitario: m.custo_unitario ?? sug.custo_unitario ?? null };
    });
    if (mudou) void mudarExt({ ...ext, materiais: mats });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ext, suprimentos, sugeriu]);
  useEffect(() => { setSinal(pedido.data_sinal ?? ""); }, [pedido.data_sinal]);

  const plano = useMemo(() => (ext ? calcularPlano(ext, tempos, sinal || null, hojeISO()) : null), [ext, tempos, sinal]);

  // uma linha por item da venda, com as duas escolhas: fornecimento (peças) e serviço (execução). Pode marcar as duas.
  type MatE = Extracao["materiais"][number]; type ServE = Extracao["servicos"][number];
  type LinhaItem = { key: string; nome: string; quantidade: number; unidade: string | null; mat?: MatE; srv?: ServE; forn: boolean; serv: boolean; lin?: { minutos: number; estimado: boolean } };
  const itensVenda = useMemo<LinhaItem[]>(() => {
    if (!ext || !plano) return [];
    const m = new Map<string, LinhaItem>();
    ext.materiais.forEach((x) => { const k = semAc(x.descricao.trim()); m.set(k, { key: k, nome: x.descricao, quantidade: x.quantidade, unidade: x.unidade ?? null, mat: x, forn: x.incluir !== false, serv: false }); });
    ext.servicos.forEach((x) => {
      const k = semAc((x.tipo || x.descricao).trim()); const r = m.get(k);
      const lin = x.incluir === true ? plano.linhas.find((l) => l.descricao === (x.descricao || x.tipo)) : undefined;
      if (r) { r.srv = x; r.serv = x.incluir === true; r.lin = lin; }
      else m.set(k, { key: k, nome: x.tipo || x.descricao, quantidade: x.quantidade, unidade: null, srv: x, forn: false, serv: x.incluir === true, lin });
    });
    return [...m.values()];
  }, [ext, plano]);
  async function alternar(r: LinhaItem, campo: "forn" | "serv", marcado: boolean) {
    if (!ext) return;
    if (campo === "forn") {
      const materiais = r.mat
        ? ext.materiais.map((x) => (x === r.mat ? { ...x, incluir: marcado } : x))
        : [...ext.materiais, { descricao: r.nome, quantidade: r.quantidade, unidade: r.unidade ?? "un", custo_unitario: null, incluir: marcado } as MatE];
      await mudarExt({ ...ext, materiais });
    } else {
      const servicos = r.srv
        ? ext.servicos.map((x) => (x === r.srv ? { ...x, incluir: marcado } : x))
        : [...ext.servicos, { tipo: r.nome, descricao: r.nome, quantidade: r.quantidade, incluir: marcado } as ServE];
      await mudarExt({ ...ext, servicos });
    }
  }

  async function lerPdf(file: File) {
    setMsg(null); setLendo(true);
    try {
      if (file.size > 3_000_000) throw new Error("PDF grande demais (limite 3 MB).");
      const sess = (await supabase.auth.getSession()).data.session;
      const r = await fetch("/api/agente-logistica", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${sess?.access_token ?? ""}` },
        body: JSON.stringify({ pdf_base64: await paraBase64(file), contexto: pedido.cliente_empresa || pedido.cliente_nome || "" }),
      });
      const j = await r.json().catch(() => ({}));
      if (r.status === 503) throw new Error("O agente ainda não foi ativado: falta cadastrar a chave ANTHROPIC_API_KEY no Vercel.");
      if (!r.ok || !j.extracao) throw new Error("Não consegui ler este PDF. Tente de novo ou confira o arquivo.");
      const e = j.extracao as Extracao;
      const { error } = await supabase.from("logistica_planos").upsert({ pedido_id: pedido.id, status: "rascunho", extracao: e, gerado_em: new Date().toISOString() });
      if (error) throw new Error(error.message);
      setExt(e); setStatus("rascunho");
      setMsg({ t: "ok", s: "Orçamento lido. Revise o plano abaixo e aprove." });
    } catch (e) { setMsg({ t: "erro", s: (e as Error).message }); }
    setLendo(false);
  }

  async function aprovar() {
    if (!ext || !plano) return;
    setAplicando(true); setMsg(null);
    try {
      const nomeJa = new Set(compras.map((c) => c.nome.trim().toLowerCase()));
      const escolhidos = ext.materiais.filter((m) => m.incluir !== false);
      const novos = escolhidos.filter((m) => !nomeJa.has(m.descricao.trim().toLowerCase()));
      if (novos.length) {
        const linhasIns = novos.map((m) => ({
          pedido_id: pedido.id, nome: m.descricao, quantidade: m.quantidade, unidade: m.unidade || "un", custo_unitario: m.custo_unitario ?? null, status: "pendente", suprimento_id: m.suprimento_id ?? null,
        }));
        let { error } = await supabase.from("logistica_aquisicoes").insert(linhasIns);
        // banco ainda sem a coluna do vínculo (SQL 20270120 não rodou): grava sem ela e não perde a compra
        if (error && /suprimento_id|column/i.test(error.message)) ({ error } = await supabase.from("logistica_aquisicoes").insert(linhasIns.map(({ suprimento_id: _e, ...r }) => r)));
        if (error) throw error;
      }
      for (const m of escolhidos) {
        const ja = compras.find((c) => c.nome.trim().toLowerCase() === m.descricao.trim().toLowerCase());
        if (ja && m.suprimento_id && ja.suprimento_id !== m.suprimento_id) await supabase.from("logistica_aquisicoes").update({ suprimento_id: m.suprimento_id }).eq("id", ja.id);
      }
      const { data: tj } = await supabase.from("logistica_tarefas").select("descricao,ordem").eq("pedido_id", pedido.id);
      const tarefasJa = new Set((tj ?? []).map((t) => String(t.descricao).trim().toLowerCase()));
      let ordem = (tj ?? []).reduce((m, t) => Math.max(m, Number(t.ordem) || 0), -1) + 1;
      const tarefas = plano.linhas
        .map((l) => ({ pedido_id: pedido.id, descricao: `${l.descricao} (${l.quantidade} un · ~${horasFmt(l.minutos)})`, ordem: ordem++ }))
        .filter((t) => !tarefasJa.has(t.descricao.trim().toLowerCase()));
      if (tarefas.length) { const { error } = await supabase.from("logistica_tarefas").insert(tarefas); if (error) throw error; }
      const { error: e1 } = await supabase.from("logistica_pedidos").update({ prazo_entrega: plano.prazoFinal, ...(sinal ? { data_sinal: sinal } : {}) }).eq("id", pedido.id);
      if (e1) throw e1;
      const quem = (await supabase.auth.getUser()).data.user?.email ?? "painel";
      const { error: e2 } = await supabase.from("logistica_planos").upsert({
        pedido_id: pedido.id, status: "aprovado", extracao: ext, plano, texto_cliente: textoCliente(plano), aprovado_em: new Date().toISOString(), aprovado_por: quem,
      });
      if (e2) throw e2;
      setStatus("aprovado");
      setMsg({ t: "ok", s: `Plano aprovado: ${novos.length} compra(s) e ${tarefas.length} tarefa(s) lançadas no card. Prazo: ${fmtBR(plano.prazoFinal)}${plano.soMaterial ? " (materiais conferidos; a execução é outro pedido)" : ""}.` });
      await carregar(); onAplicado();
    } catch (e) { setMsg({ t: "erro", s: (e as { message?: string }).message ?? "Falha ao lançar o plano." }); }
    setAplicando(false);
  }

  async function salvarSinal(v: string) {
    setSinal(v);
    await supabase.from("logistica_pedidos").update({ data_sinal: v || null }).eq("id", pedido.id);
  }

  async function salvarCompra(id: string, campos: Partial<Linha>) {
    setCompras((cs) => cs.map((c) => (c.id === id ? { ...c, ...campos } : c)));
    await supabase.from("logistica_aquisicoes").update(campos).eq("id", id);
  }
  async function anexar(c: Linha, tipo: "boleto" | "nf", f: File) {
    const path = `compras/${pedido.id}/${c.id}-${tipo}-${Date.now()}.${f.name.split(".").pop()}`;
    const { error } = await supabase.storage.from("dts-documentos").upload(path, f, { contentType: f.type, upsert: true });
    if (error) { setMsg({ t: "erro", s: error.message }); return; }
    const url = supabase.storage.from("dts-documentos").getPublicUrl(path).data.publicUrl;
    await salvarCompra(c.id, tipo === "boleto" ? { boleto_url: url } : { nf_url: url });
  }
  async function salvarTempo(t: TempoRow, minutos: number) {
    setTempos((ts) => ts.map((x) => (x.id === t.id ? { ...x, minutos_unidade: minutos, origem: "manual" } : x)));
    await supabase.from("logistica_tempos_servico").update({ minutos_unidade: minutos, origem: "manual", atualizado_em: new Date().toISOString() }).eq("id", t.id);
  }

  if (semTabelas) return (
    <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
      O agente precisa de uma atualização no banco. Rode o arquivo <strong>20261216_agente_logistica.sql</strong> no SQL Editor do Supabase e recarregue.
    </div>
  );

  return (
    <div className="space-y-5">
      {/* 0. Documentos do pedido: orçamento do Comercial e pedido do cliente */}
      <section className="rounded-xl border border-gray-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="flex items-center gap-2 text-sm font-semibold text-gray-900"><Paperclip className="h-4 w-4 text-[#1a6b2f]" /> Anexos do pedido</p>
            <p className="text-xs text-gray-500">Opcional: guarde aqui o pedido ou a ordem de serviço do cliente. Os itens do plano vêm do Conta Azul.</p>
          </div>
          <label className={cn("inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#1a6b2f] px-3 py-2 text-sm font-semibold text-[#1a6b2f] hover:bg-[#1a6b2f]/5", subindo && "pointer-events-none opacity-60")}>
            {subindo ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />} Anexar pedido do cliente
            <input type="file" multiple accept="application/pdf,image/*,.doc,.docx,.xls,.xlsx" className="hidden" onChange={(e) => { if (e.target.files?.length) void anexarPedidoCliente(e.target.files); e.target.value = ""; }} />
          </label>
        </div>
        {docs.length > 0 && (
          <ul className="mt-3 divide-y divide-gray-100 text-sm">
            {docs.map((d) => (
              <li key={d.path} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="flex min-w-0 items-center gap-2 text-gray-800"><FileText className="h-4 w-4 shrink-0 text-gray-400" /><span className="truncate">{d.nome}</span><span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold", d.origem === "comercial" ? "bg-sky-100 text-sky-700" : "bg-emerald-100 text-emerald-700")}>{d.origem === "comercial" ? "do Comercial" : "pedido do cliente"}</span></span>
                <span className="flex items-center gap-3 text-xs">
                  <button onClick={() => void abrirDoc(d)} className="inline-flex items-center gap-1 text-gray-600 hover:text-gray-900"><ExternalLink className="h-3.5 w-3.5" /> Abrir</button>
                  {/\.pdf$/i.test(d.nome) && <button onClick={() => void lerDoc(d)} disabled={lendo} className="font-semibold text-[#1a6b2f] hover:underline disabled:opacity-50">Ler com o agente</button>}
                  {d.origem === "anexo" && <button onClick={() => void removerDoc(d)} className="text-gray-400 hover:text-red-500" title="Remover"><Trash2 className="h-3.5 w-3.5" /></button>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 1. Orçamento */}
      <section className="rounded-xl border border-gray-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#1a6b2f]/10 text-[#1a6b2f]"><Bot className="h-5 w-5" /></span>
            <div>
              <p className="text-sm font-semibold text-gray-900">Agente de Logística</p>
              <p className="text-xs text-gray-500">{venda?.id ? `Lê a venda fechada${venda.numero ? " nº " + venda.numero : ""} direto do Conta Azul e monta compras, tarefas e prazos.` : "Este pedido ainda não está ligado a uma venda faturada do Conta Azul. Enquanto isso, use o PDF do orçamento."}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
          {venda?.id && (
            <button onClick={() => void lerContaAzul()} disabled={lendoCA || lendo} className="inline-flex items-center gap-2 rounded-lg bg-[#1a6b2f] px-3 py-2 text-sm font-semibold text-white hover:bg-[#155a27] disabled:opacity-60">
              {lendoCA ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              {lendoCA ? "Lendo o Conta Azul…" : ext ? "Reler do Conta Azul" : "Ler do Conta Azul"}
            </button>
          )}
          <label className={cn("inline-flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold", venda?.id ? "border border-gray-300 text-gray-600 hover:bg-gray-50" : "bg-[#1a6b2f] text-white hover:bg-[#155a27]", (lendo || lendoCA) && "pointer-events-none opacity-60")}>
            {lendo ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}
            {lendo ? "Lendo…" : venda?.id ? "Usar PDF" : ext ? "Ler outro PDF" : "Enviar PDF do orçamento"}
            <input type="file" accept="application/pdf" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void lerPdf(f); e.target.value = ""; }} />
          </label>
          </div>
        </div>
        {venda && !venda.id && (
          <div className="mt-3 rounded-lg border border-gray-200 p-3">
            <p className="text-xs font-semibold text-gray-700">Escolha a venda fechada deste cliente no Conta Azul</p>
            {buscando && <p className="mt-2 text-xs text-gray-500">Procurando…</p>}
            {candidatas && candidatas.length === 0 && !buscando && <p className="mt-2 text-xs text-gray-500">Não achei venda faturada com o CNPJ ou nome deste pedido. Busque pelo nome do cliente ou número da venda:</p>}
            {candidatas && candidatas.length > 0 && (
              <ul className="mt-2 divide-y divide-gray-100 text-sm">
                {candidatas.slice(0, 8).map((v) => (
                  <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                    <span className="text-gray-800">Venda {v.numero ?? "—"} · {v.cliente_nome} · <strong>{v.valor_total != null ? Number(v.valor_total).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : "—"}</strong>{v.data_emissao ? ` · ${new Date(v.data_emissao).toLocaleDateString("pt-BR")}` : ""}</span>
                    <button onClick={() => void vincularVenda(v)} className="rounded-md bg-[#1a6b2f] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#155a27]">É esta</button>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-2 flex gap-2">
              <input value={buscaVenda} onChange={(e) => setBuscaVenda(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void procurarVendas(buscaVenda); }} placeholder="Nome do cliente ou nº da venda" className="min-w-0 flex-1 rounded-lg border border-gray-200 px-2 py-1.5 text-sm" />
              <button onClick={() => void procurarVendas(buscaVenda)} className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-semibold text-gray-700 hover:bg-gray-50">Buscar</button>
            </div>
          </div>
        )}
        {msg && <p className={cn("mt-3 rounded-lg px-3 py-2 text-sm", msg.t === "ok" ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700")}>{msg.s}</p>}
      </section>

      {ext && plano && (
        <>
          {/* 2. Mapa de entrega */}
          <section className="rounded-xl border border-gray-200 bg-white p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <p className="flex items-center gap-2 text-sm font-semibold text-gray-900"><CalendarCheck className="h-4 w-4 text-[#1a6b2f]" /> Mapa de entrega <span className="text-xs font-normal text-gray-400">(dias úteis)</span></p>
              <label className="flex items-center gap-2 text-xs text-gray-600">
                Pagamento do sinal
                <input type="date" value={sinal} onChange={(e) => void salvarSinal(e.target.value)} className="rounded-lg border border-gray-200 px-2 py-1 text-sm" />
              </label>
            </div>
            {plano.baseEstimada && <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">Sem data de pagamento do sinal: as datas abaixo usam hoje como base e são só uma estimativa. Informe a data do pagamento para fixar o prazo.</p>}
            <ol className="space-y-2.5 text-sm">
              {[
                ["Liberar a ordem de compra", fmtBR(plano.baseData), "no pagamento do sinal"],
                ["Materiais chegam", fmtBR(plano.materiaisChegamAte), "15 dias úteis"],
                ["Conferência (check-in) dos materiais", fmtBR(plano.conferenciaAte), "+1 dia útil"],
                ...(plano.soMaterial ? [] : [
                  ["Janela para o serviço", `${fmtBR(plano.janelaInicio)} a ${fmtBR(plano.janelaFim)}`, "5 dias úteis após a conferência"],
                  ["Duração do serviço", `${plano.diasServico} dia(s) · ${horasFmt(plano.minutosTotal)}`, "pelos tempos médios"],
                ]),
                [plano.soMaterial ? "Prazo final (materiais conferidos)" : "Prazo final de entrega", fmtBR(plano.prazoFinal), "vai para o prazo do card"],
              ].map(([t, v, h]) => (
                <li key={t} className="flex items-baseline justify-between gap-3 border-b border-gray-50 pb-2 last:border-0">
                  <span className="text-gray-700">{t}<span className="ml-2 text-[11px] text-gray-400">{h}</span></span>
                  <strong className="whitespace-nowrap tabular-nums text-gray-900">{v}</strong>
                </li>
              ))}
            </ol>
          </section>

          {/* 3. Compras e serviços lidos */}
          <section className="rounded-xl border border-gray-200 bg-white p-4">
            <p className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-semibold text-gray-900">
              <span className="flex items-center gap-2"><PackageCheck className="h-4 w-4 text-[#1a6b2f]" /> Itens da venda ({itensVenda.length})</span>
              <span className="text-xs font-normal text-gray-500">Fornecimento: {itensVenda.filter((r) => r.forn).length} · Serviço: {itensVenda.filter((r) => r.serv).length}</span>
            </p>
            <p className="mb-3 text-[11px] text-gray-500">Para cada item marque <strong>Fornecimento</strong> (só as peças: vira compra) e/ou <strong>Serviço</strong> (execução: entra nas tarefas e no prazo). Pode marcar os dois. Em fornecimento, ligue o item ao material exato da lista de materiais (Suprimentos).</p>
            <ul className="space-y-2 text-sm text-gray-700">{itensVenda.map((r) => (
              <li key={r.key} className="rounded-lg border border-gray-100 p-2.5">
                <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1.5">
                  <span className="min-w-0 font-medium text-gray-800">{r.nome} <span className="font-normal text-gray-400">× {r.quantidade}{r.unidade && r.unidade !== "un" ? ` ${r.unidade}` : ""}</span></span>
                  <span className="flex shrink-0 items-center gap-4 text-xs">
                    <label className="flex cursor-pointer items-center gap-1.5 font-semibold text-gray-700"><input type="checkbox" checked={r.forn} onChange={(e) => void alternar(r, "forn", e.target.checked)} /> Fornecimento <span className="font-normal text-gray-400">(peças)</span></label>
                    <label className="flex cursor-pointer items-center gap-1.5 font-semibold text-gray-700"><input type="checkbox" checked={r.serv} onChange={(e) => void alternar(r, "serv", e.target.checked)} /> Serviço</label>
                  </span>
                </div>
                {r.forn && r.mat && (
                  <div className="mt-2 flex items-center gap-2">
                    <select value={r.mat.suprimento_id ?? ""} onChange={(e) => { const it = suprimentos.find((x) => x.id === e.target.value); void mudarExt({ ...ext, materiais: ext.materiais.map((x) => (x === r.mat ? { ...x, suprimento_id: it?.id ?? null, suprimento_nome: it?.nome ?? null, suprimento_auto: false, custo_unitario: it?.custo_unitario ?? x.custo_unitario ?? null } : x)) }); }}
                      className="min-w-0 flex-1 rounded-lg border border-gray-200 bg-white px-2 py-1 text-xs">
                      <option value="">Sem vínculo com a lista de materiais</option>
                      {suprimentos.map((it) => <option key={it.id} value={it.id}>{it.nome}{it.codigo ? ` (${it.codigo})` : ""}</option>)}
                    </select>
                    {r.mat.suprimento_id && r.mat.suprimento_auto && <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">sugerido: confirme</span>}
                    {r.mat.suprimento_id && r.mat.suprimento_auto === false && <span className="shrink-0 text-[10px] font-semibold text-emerald-700">vinculado</span>}
                  </div>
                )}
                {r.serv && r.lin && <p className="mt-1.5 text-xs text-gray-500">Execução estimada: <strong className="tabular-nums text-gray-700">{horasFmt(r.lin.minutos)}</strong>{r.lin.estimado && <span className="ml-1 rounded bg-amber-100 px-1 text-[10px] text-amber-800">tempo genérico</span>}</p>}
              </li>
            ))}</ul>
          </section>

          {/* 4. Aprovação */}
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#1a6b2f]/30 bg-[#1a6b2f]/5 p-4">
            <div className="text-sm text-gray-700">
              <p className="font-semibold text-gray-900">{status === "aprovado" ? "Plano aprovado" : "Aprove para lançar no card"}</p>
              <p className="text-xs text-gray-500">Cria as compras e tarefas (sem duplicar), define o prazo e prepara o texto simples do cliente.</p>
            </div>
            <button onClick={() => void aprovar()} disabled={aplicando} className="inline-flex items-center gap-2 rounded-lg bg-[#1a6b2f] px-4 py-2 text-sm font-semibold text-white hover:bg-[#155a27] disabled:opacity-60">
              {aplicando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              {status === "aprovado" ? "Reaplicar plano" : "Aprovar e lançar"}
            </button>
          </section>

          <section className="rounded-xl border border-gray-200 bg-white p-4">
            <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-gray-900"><Sparkles className="h-4 w-4 text-[#1a6b2f]" /> O que o cliente vai ver</p>
            <div className="space-y-1.5 text-sm text-gray-700">
              <p>{textoCliente(plano).materiais}</p><p>{textoCliente(plano).agendamento}</p><p className="text-gray-500">{textoCliente(plano).aviso}</p>
            </div>
          </section>
        </>
      )}

      {/* 5. Ordem de compra */}
      {compras.length > 0 && (
        <section className="rounded-xl border border-gray-200 bg-white p-4">
          <p className="mb-3 text-sm font-semibold text-gray-900">Ordem de compra</p>
          <div className="space-y-3">
            {compras.map((c) => (
              <div key={c.id} className="rounded-lg border border-gray-100 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-sm font-medium text-gray-800">
                    <input type="checkbox" checked={c.status !== "pendente"} onChange={(e) => void salvarCompra(c.id, e.target.checked ? { status: "pedido", comprado_em: hojeISO() } : { status: "pendente", comprado_em: null })} />
                    {c.nome} <span className="text-gray-400">× {c.quantidade}</span>
                  </label>
                  <select value={c.suprimento_id ?? ""} onChange={(e) => { const it = suprimentos.find((x) => x.id === e.target.value); void salvarCompra(c.id, { suprimento_id: e.target.value || null, ...(it && c.custo_unitario == null && it.custo_unitario != null ? { custo_unitario: it.custo_unitario } : {}) }); }} className="max-w-[16rem] rounded-lg border border-gray-200 bg-white px-2 py-1 text-xs text-gray-600" title="Material da lista de materiais (Suprimentos)">
                    <option value="">Sem vínculo com a lista de materiais</option>
                    {suprimentos.map((it) => <option key={it.id} value={it.id}>{it.nome}</option>)}
                  </select>
                  <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", c.status === "recebido" ? "bg-emerald-100 text-emerald-700" : c.status === "pedido" ? "bg-blue-100 text-blue-700" : "bg-orange-100 text-orange-700")}>{c.status === "pendente" ? "A comprar" : c.status === "pedido" ? "Comprado" : "Recebido"}</span>
                </div>
                {c.status !== "pendente" && (
                  <div className="mt-2 grid gap-2 sm:grid-cols-3">
                    <input className="rounded-lg border border-gray-200 px-2 py-1.5 text-sm" placeholder="Fábrica / fornecedor" defaultValue={c.fabrica ?? ""} onBlur={(e) => void salvarCompra(c.id, { fabrica: e.target.value })} />
                    <label className="flex items-center gap-2 text-xs text-gray-500">Previsão<input type="date" className="rounded-lg border border-gray-200 px-2 py-1 text-sm" defaultValue={c.previsao_entrega ?? ""} onBlur={(e) => void salvarCompra(c.id, { previsao_entrega: e.target.value || null })} /></label>
                    <div className="flex items-center gap-3 text-xs">
                      {(["boleto", "nf"] as const).map((tp) => {
                        const url = tp === "boleto" ? c.boleto_url : c.nf_url;
                        return url
                          ? <a key={tp} href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[#1a6b2f] underline"><Paperclip className="h-3 w-3" />{tp === "nf" ? "Nota fiscal" : "Boleto"}</a>
                          : <label key={tp} className="inline-flex cursor-pointer items-center gap-1 text-gray-500 hover:text-gray-800"><Paperclip className="h-3 w-3" />{tp === "nf" ? "Anexar NF" : "Anexar boleto"}<input type="file" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void anexar(c, tp, f); }} /></label>;
                      })}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 6. Tempos médios */}
      <section className="rounded-xl border border-gray-200 bg-white p-4">
        <button onClick={() => setVerTempos((v) => !v)} className="flex w-full items-center justify-between text-sm font-semibold text-gray-900">
          Tempos médios de execução <ChevronDown className={cn("h-4 w-4 transition", verTempos && "rotate-180")} />
        </button>
        {verTempos && (
          <div className="mt-3 space-y-2">
            <p className="text-xs text-gray-500">Minutos por unidade. Itens "padrão" são estimativas iniciais: ajuste com os tempos reais da planilha de execução.</p>
            {tempos.map((t) => (
              <div key={t.id} className="flex items-center justify-between gap-3 text-sm">
                <span className="text-gray-700">{t.servico} {t.origem === "padrao" && <span className="ml-1 rounded bg-amber-100 px-1 text-[10px] text-amber-800">padrão</span>}</span>
                <span className="flex items-center gap-1"><input type="number" min={1} className="w-20 rounded-lg border border-gray-200 px-2 py-1 text-right" defaultValue={t.minutos_unidade} onBlur={(e) => { const n = Number(e.target.value); if (n > 0 && n !== t.minutos_unidade) void salvarTempo(t, n); }} /> min</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
