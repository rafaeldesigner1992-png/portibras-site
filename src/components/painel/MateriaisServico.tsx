import { useEffect, useMemo, useRef, useState } from "react";
import { X, Plus, Trash2, Loader2, Search, AlertTriangle } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

// Formulário "Materiais do serviço": escolhe o cliente que já está na Logística e vai adicionando os materiais
// do que foi contratado. Embaixo mostra o custo médio estimado, calculado sobre as compras já feitas.

type Sup = { id: string; nome: string; categoria?: string; unidade?: string; custo_unitario: number };
type PedidoSel = {
  id: string; cliente_nome: string | null; cliente_empresa: string | null; tipo_servico: string | null;
  etapa: string; portas: number | null; valor_venda: number | null; custo_estimado: number | null; is_ticket: boolean | null;
  cnpj?: string | null; ca_venda_id?: string | null;
};
type VendaCA = { id: string; numero: string | null; cliente_nome: string; cliente_documento: string | null; valor_total: number; status: string; data_emissao: string | null };
const soDig = (v: string | null | undefined) => String(v ?? "").replace(/\D/g, "");
const fmtDoc = (d: string) => d.length === 14 ? d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5") : d.length === 11 ? d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4") : d;
const STATUS_FORA = /ORCAMENTO|ORÇAMENTO|CANCEL|PREVIST|REJEIT|RECUS|PERDID|EXPIRAD/i;
function statusTxt(st: string): string {
  try { const j = JSON.parse(st); return String(j?.nome ?? j?.NOME ?? j?.descricao ?? j?.DESCRICAO ?? st); } catch { return st; }
}
type Hist = { nome: string; soma: number; n: number; min: number; max: number; ultimo: number; data: string };
type Ref = { media: number; n: number; min: number; max: number; ultimo: number; tipo: "exato" | "parecido" | "catalogo" };
type Item = { key: string; nome: string; quantidade: string; unidade: string; fornecedor: string; custoCatalogo: number; origemCA?: string; vinculo?: string };

const ETAPA: Record<string, string> = {
  tratamento: "Tratamento", aguard_material: "Aguard. material", aguard_cobranca: "Aguard. cobrança", em_execucao: "Em execução",
};
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const RUIDO = new Set(["dl", "troca", "instalacao", "fornecimento", "de", "da", "do", "e", "com", "para", "sobrepor"]);
const tokens = (s: string) => new Set(norm(s).split(" ").filter((t) => t.length > 1 && !RUIDO.has(t)));
const nomePedido = (p: PedidoSel) => p.cliente_empresa || p.cliente_nome || "Sem nome";

export function MateriaisServico({ suprimentos, fornecedores, onFechar, onSalvo }: {
  suprimentos: Sup[]; fornecedores: string[]; onFechar: () => void; onSalvo: () => void;
}) {
  const [pedidos, setPedidos] = useState<PedidoSel[] | null>(null);
  const [geral, setGeral] = useState(false);
  const [pedido, setPedido] = useState<PedidoSel | null>(null);
  const [buscaCliente, setBuscaCliente] = useState("");
  const [jaLancados, setJaLancados] = useState<string[]>([]);
  const [hist, setHist] = useState<Map<string, Hist>>(new Map());
  const [itens, setItens] = useState<Item[]>([]);
  const [nome, setNome] = useState("");
  const [qtd, setQtd] = useState("1");
  const [un, setUn] = useState("un");
  const [forn, setForn] = useState("");
  const [obs, setObs] = useState("");
  const [custoCat, setCustoCat] = useState(0);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const nomeRef = useRef<HTMLInputElement>(null);
  const [vendasCA, setVendasCA] = useState<VendaCA[] | null>(null);
  const [vendaSel, setVendaSel] = useState<VendaCA | null>(null);
    const [carregandoCA, setCarregandoCA] = useState(false);
  const [erroCA, setErroCA] = useState<string | null>(null);
  const [trocandoVenda, setTrocandoVenda] = useState(false);
  const [cruzouPor, setCruzouPor] = useState<"cnpj" | "nome" | "">("");

  // Vendas faturadas do Conta Azul do cliente escolhido: cruza pelo CNPJ (sem CNPJ, cai para o nome)
  useEffect(() => {
    setVendasCA(null); setVendaSel(null); setTrocandoVenda(false); setErroCA(null); setCruzouPor(""); setItens((l) => l.filter((x) => !x.origemCA));
    if (!pedido) return;
    (async () => {
      const dig = soDig(pedido.cnpj);
      const cols = "id,numero,cliente_nome,cliente_documento,valor_total,status,data_emissao";
      let lista: VendaCA[] = []; let por: "cnpj" | "nome" | "" = "";
      if (dig.length >= 11) {
        const { data } = await supabase.from("ca_vendas").select(cols).in("cliente_documento", [dig, fmtDoc(dig)]).order("data_emissao", { ascending: false }).limit(60);
        lista = (data ?? []) as VendaCA[]; por = "cnpj";
        if (lista.length === 0) {
          // documento gravado com outra máscara: confere por dígitos
          const { data: d2 } = await supabase.from("ca_vendas").select(cols).ilike("cliente_documento", `%${dig.slice(0, 8)}%`).order("data_emissao", { ascending: false }).limit(200);
          lista = ((d2 ?? []) as VendaCA[]).filter((v) => soDig(v.cliente_documento) === dig);
        }
      }
      if (lista.length === 0) {
        const nm = (pedido.cliente_empresa || pedido.cliente_nome || "").trim();
        if (nm.length >= 4) {
          const { data } = await supabase.from("ca_vendas").select(cols).ilike("cliente_nome", `%${nm.slice(0, 40).replace(/[%,]/g, " ")}%`).order("data_emissao", { ascending: false }).limit(60);
          lista = ((data ?? []) as VendaCA[]).filter((v) => norm(v.cliente_nome) === norm(nm) || norm(v.cliente_nome).includes(norm(nm)));
          por = "nome";
        }
      }
      lista = lista.filter((v) => !STATUS_FORA.test(v.status || ""));
      lista.sort((a, b) => (a.id === pedido.ca_venda_id ? -1 : b.id === pedido.ca_venda_id ? 1 : 0));
      setVendasCA(lista); setCruzouPor(por);
    })().catch(() => setVendasCA([]));
  }, [pedido]);

  // Puxa os itens da venda e já coloca na lista (troca o que veio de outra venda, mantém o que foi digitado à mão)
  async function puxarItens(v: VendaCA) {
    setVendaSel(v); setErroCA(null); setCarregandoCA(true); setTrocandoVenda(false);
    const { data, error } = await supabase.functions.invoke("detalhe-venda-conta-azul", { body: { venda_id: v.id } });
    setCarregandoCA(false);
    const lista = (data?.detalhe?.itens ?? []) as { nome: string; quantidade: number; unidade: string; valor_unitario: number | null }[];
    if (error || !data?.ok) return setErroCA(`Não consegui puxar do Conta Azul: ${data?.error ?? error?.message ?? "erro"}. (A função detalhe-venda-conta-azul precisa estar publicada.)`);
    if (lista.length === 0) return setErroCA("Essa venda não trouxe itens do Conta Azul.");
    setItens((l) => [
      ...l.filter((x) => !x.origemCA),
      ...lista.map((i) => ({ key: crypto.randomUUID(), nome: String(i.nome), quantidade: String(Number(i.quantidade) || 1).replace(".", ","), unidade: i.unidade || "un", fornecedor: "", origemCA: v.numero ?? v.id,
        custoCatalogo: suprimentos.find((x) => norm(x.nome) === norm(String(i.nome)))?.custo_unitario ?? 0 })),
    ]);
  }

  // Ao escolher o cliente: se achou a venda faturada, já puxa (a do pedido, senão a mais recente)
  useEffect(() => {
    if (vendasCA && vendasCA.length > 0 && !vendaSel) puxarItens(vendasCA[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vendasCA]);

  // Clientes em aberto na Logística (ainda a executar)
  useEffect(() => {
    const q = (cols: string) => supabase.from("logistica_pedidos").select(cols)
      .not("etapa", "in", "(cancelado,concluido)").order("criado_em", { ascending: false });
    const base = "id,cliente_nome,cliente_empresa,tipo_servico,etapa,portas,valor_venda,custo_estimado,is_ticket";
    (async () => {
      let r = await q(base + ",cnpj,ca_venda_id");
      if (r.error) r = await q(base + ",cnpj");
      if (r.error) r = await q(base);
      setPedidos(((r.data ?? []) as unknown as PedidoSel[]).filter((p) => !p.is_ticket));
    })();
  }, []);

  // Histórico de compras reais (itens já pedidos ou recebidos, com preço)
  useEffect(() => {
    (async () => {
      const mapa = new Map<string, Hist>();
      for (let de = 0; de < 20000; de += 1000) {
        const { data, error } = await supabase.from("logistica_aquisicoes")
          .select("nome,custo_unitario,status,criado_em,comprado_em")
          .in("status", ["pedido", "recebido"]).gt("custo_unitario", 0).range(de, de + 999);
        if (error) break;
        for (const r of (data ?? []) as { nome: string; custo_unitario: number | string; criado_em: string; comprado_em: string | null }[]) {
          const c = Number(r.custo_unitario); if (!(c > 0) || !r.nome) continue;
          const k = norm(r.nome); const d = String(r.comprado_em || r.criado_em || "");
          const h = mapa.get(k) ?? { nome: r.nome, soma: 0, n: 0, min: c, max: c, ultimo: c, data: "" };
          h.soma += c; h.n += 1; h.min = Math.min(h.min, c); h.max = Math.max(h.max, c);
          if (d >= h.data) { h.data = d; h.ultimo = c; }
          mapa.set(k, h);
        }
        if (!data || data.length < 1000) break;
      }
      setHist(mapa);
    })().catch(() => setHist(new Map()));
  }, []);

  // O que já foi lançado para o cliente escolhido (evita lançar em duplicidade)
  useEffect(() => {
    if (!pedido) { setJaLancados([]); return; }
    supabase.from("logistica_aquisicoes").select("nome").eq("pedido_id", pedido.id)
      .then(({ data }) => setJaLancados(((data ?? []) as { nome: string }[]).map((x) => x.nome)));
  }, [pedido]);

  function referencia(n: string): Ref | null {
    const k = norm(n); if (!k) return null;
    const h = hist.get(k);
    if (h) return { media: h.soma / h.n, n: h.n, min: h.min, max: h.max, ultimo: h.ultimo, tipo: "exato" };
    const s = suprimentos.find((x) => norm(x.nome) === k && x.custo_unitario > 0);
    if (s) return { media: s.custo_unitario, n: 0, min: s.custo_unitario, max: s.custo_unitario, ultimo: s.custo_unitario, tipo: "catalogo" };
    return null;
  }

  const sugestoes = useMemo(() => {
    const q = norm(nome); if (!q) return [];
    const qt = q.split(" ");
    const vistos = new Set<string>(); const lista: { nome: string; unidade?: string; preco?: number; custoCat: number; origem: string }[] = [];
    const casa = (n: string) => { const x = norm(n); return qt.every((t) => x.includes(t)); };
    for (const s of suprimentos) {
      const k = norm(s.nome); if (!casa(s.nome) || vistos.has(k)) continue; vistos.add(k);
      const h = hist.get(k);
      lista.push({ nome: s.nome, unidade: s.unidade, preco: h ? h.soma / h.n : s.custo_unitario > 0 ? s.custo_unitario : undefined, custoCat: s.custo_unitario, origem: h ? "média" : "catálogo" });
    }
    hist.forEach((h, k) => { if (!vistos.has(k) && casa(h.nome)) { vistos.add(k); lista.push({ nome: h.nome, preco: h.soma / h.n, custoCat: 0, origem: "média" }); } });
    return lista.slice(0, 8);
  }, [nome, suprimentos, hist]);
  // Materiais do nosso sistema (catálogo + tudo que já foi comprado) para vincular aos nomes do Conta Azul
  const catalogoNomes = useMemo(() => {
    const m = new Map<string, string>();
    for (const x of suprimentos) m.set(norm(x.nome), x.nome);
    hist.forEach((h, k) => { if (!m.has(k)) m.set(k, h.nome); });
    return Array.from(m.values());
  }, [suprimentos, hist]);
  const pontua = (a: string, b: string) => {
    const ta = tokens(a), tb = tokens(b); if (!ta.size || !tb.size) return 0;
    let inter = 0; ta.forEach((t) => { if (tb.has(t)) inter++; });
    const j = inter / (ta.size + tb.size - inter);
    const na = norm(a), nb = norm(b);
    return Math.max(j, na.includes(nb) || nb.includes(na) ? 0.7 : 0);
  };
  const [vincAberto, setVincAberto] = useState<string | null>(null);
  const [buscaVinc, setBuscaVinc] = useState("");
  function vincular(key: string, nomeSistema: string | undefined) {
    setItens((l) => l.map((x) => x.key === key ? { ...x, vinculo: nomeSistema, custoCatalogo: nomeSistema ? (suprimentos.find((y) => norm(y.nome) === norm(nomeSistema))?.custo_unitario ?? 0) : x.custoCatalogo } : x));
    setVincAberto(null); setBuscaVinc("");
  }
  const mostraSug = nome.trim().length > 0 && sugestoes.length > 0 && !sugestoes.some((s) => s.nome === nome);

  function adicionar() {
    const n = nome.trim(); if (!n) return;
    const catalogo = suprimentos.find((s) => norm(s.nome) === norm(n));
    setItens((l) => [...l, { key: crypto.randomUUID(), nome: n, quantidade: qtd || "1", unidade: un || "un", fornecedor: forn, custoCatalogo: custoCat || catalogo?.custo_unitario || 0 }]);
    setNome(""); setQtd("1"); setCustoCat(0);
    nomeRef.current?.focus();
  }

  const qn = (s: string) => { const v = parseFloat(String(s).replace(",", ".")); return Number.isFinite(v) && v > 0 ? v : 1; };
  const linhas = itens.map((i) => ({ i, ref: referencia(i.vinculo ?? i.nome) }));
  const comRef = linhas.filter((l) => l.ref);
  const total = comRef.reduce((t, l) => t + qn(l.i.quantidade) * l.ref!.media, 0);
  const pctVenda = pedido?.valor_venda && pedido.valor_venda > 0 ? (total / pedido.valor_venda) * 100 : null;
  const duplicados = (n: string) => jaLancados.some((x) => norm(x) === norm(n));
  const podeSalvar = itens.length > 0 && (geral || !!pedido) && !salvando;

  async function salvar() {
    setErro(null); setSalvando(true);
    let error: { message: string } | null = null;
    if (pedido && !geral) {
      const r = await supabase.from("logistica_aquisicoes").insert(itens.map((i) => ({
        pedido_id: pedido.id, nome: i.vinculo ?? i.nome, quantidade: qn(i.quantidade), unidade: i.unidade || "un",
        fornecedor: i.fornecedor || null, custo_unitario: i.custoCatalogo > 0 ? i.custoCatalogo : null,
        observacoes: [obs.trim(), i.vinculo && norm(i.vinculo) !== norm(i.nome) ? `Conta Azul: ${i.nome}` : ""].filter(Boolean).join(" · ") || null, status: "pendente",
      })));
      error = r.error;
    } else {
      const r = await supabase.from("logistica_materiais_comprar").insert(itens.map((i) => ({
        descricao: i.vinculo ?? i.nome, quantidade: qn(i.quantidade), unidade: i.unidade || "un", fornecedor: i.fornecedor || null,
        urgencia: "normal", status: "Pendente", observacoes: obs.trim() || null,
      })));
      error = r.error;
    }
    setSalvando(false);
    if (error) return setErro(`Não foi possível salvar: ${error.message}`);
    onSalvo();
  }

  const filtrados = (pedidos ?? []).filter((p) => !buscaCliente || norm(nomePedido(p)).includes(norm(buscaCliente))).slice(0, 8);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4" onClick={(e) => e.target === e.currentTarget && onFechar()}>
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-gray-100 px-5 py-4">
          <div className="min-w-0">
            <h3 className="font-semibold text-gray-900">Materiais do serviço</h3>
            <p className="text-xs text-gray-500">Escolha o cliente e vá adicionando o que foi contratado.</p>
          </div>
          <div className="ml-auto flex items-center gap-4 sm:ml-0 sm:flex-1">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-1.5" title="Média das compras já feitas, só dos itens vinculados">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700">Custo médio estimado</p>
              <p className="text-base font-bold leading-tight tabular-nums text-emerald-800">{brl(total)}
                {pctVenda !== null && <span className="ml-2 text-[11px] font-medium text-emerald-700/80">{pctVenda.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}% da venda</span>}
              </p>
              {itens.length > 0 && <p className="text-[10px] text-emerald-700/80">{comRef.length} de {itens.length} itens com preço{comRef.length < itens.length ? " · vincule os demais" : ""}</p>}
            </div>
          </div>
          <button onClick={onFechar} className="ml-auto text-gray-400 hover:text-gray-700 sm:ml-0"><X className="h-5 w-5" /></button>
        </div>

        <div className="grid min-h-0 flex-1 gap-6 overflow-y-auto px-5 py-4 md:grid-cols-2 md:grid-rows-1 md:overflow-hidden">
         <div className="space-y-5 md:min-h-0">
          {/* 1. Cliente */}
          <div>
            <div className="flex items-center justify-between">
              <label className="label-field">1. Cliente da Logística</label>
              <button type="button" onClick={() => { setGeral(!geral); setPedido(null); }} className="text-xs font-medium text-[#1a6b2f] hover:underline">
                {geral ? "Escolher cliente" : "Compra geral, sem cliente"}
              </button>
            </div>
            {geral ? (
              <p className="rounded-lg bg-gray-50 px-3 py-2.5 text-xs text-gray-500">Os materiais entram na lista de compras sem vínculo com um cliente.</p>
            ) : pedido ? (
              <div className="flex items-start justify-between gap-3 rounded-xl border border-[#1a6b2f]/40 bg-[#1a6b2f]/5 px-3 py-2.5">
                <div className="min-w-0">
                  <p className="break-words text-sm font-semibold leading-snug text-gray-900">{nomePedido(pedido)}</p>
                  <p className="text-xs text-gray-500">
                    {ETAPA[pedido.etapa] ?? pedido.etapa}{pedido.tipo_servico ? ` · ${pedido.tipo_servico}` : ""}{pedido.portas ? ` · ${pedido.portas} porta${pedido.portas !== 1 ? "s" : ""}` : ""}{pedido.valor_venda ? ` · venda ${brl(pedido.valor_venda)}` : ""}
                  </p>
                  {jaLancados.length > 0 && <p className="mt-1 text-xs text-amber-700">{jaLancados.length} material(is) já lançado(s) para este cliente.</p>}
                </div>
                <button type="button" onClick={() => { setPedido(null); setBuscaCliente(""); }} className="shrink-0 text-xs font-medium text-gray-500 hover:text-gray-800">Trocar</button>
              </div>
            ) : (
              <div>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                  <input className="input-field pl-9" placeholder="Buscar cliente em aberto na Logística…" value={buscaCliente} onChange={(e) => setBuscaCliente(e.target.value)} />
                </div>
                <div className="painel-solido mt-2 max-h-48 divide-y divide-gray-100 overflow-y-auto rounded-lg border border-gray-200">
                  {pedidos === null && <p className="flex items-center gap-2 p-3 text-xs text-gray-400"><Loader2 className="h-3.5 w-3.5 animate-spin" />Carregando...</p>}
                  {pedidos !== null && filtrados.length === 0 && <p className="p-3 text-xs text-gray-400">Nenhum cliente em aberto encontrado. Use "Compra geral" ou cadastre o pedido na Logística.</p>}
                  {filtrados.map((p) => (
                    <button key={p.id} type="button" onClick={() => setPedido(p)} className="flex w-full items-center gap-2 px-3 py-2.5 text-left hover:bg-gray-50">
                      <span className="min-w-0 flex-1 break-words text-sm font-medium leading-snug text-gray-800">{nomePedido(p)}</span>
                      <span className="shrink-0 rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-medium text-gray-600">{ETAPA[p.etapa] ?? p.etapa}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Conta Azul: puxa itens da venda faturada do cliente */}
          {pedido && !geral && (
            <div className="rounded-xl border border-sky-200 bg-sky-50/60 px-3 py-3">
              <p className="text-xs font-semibold text-sky-800">Conta Azul: venda faturada</p>
              {vendasCA === null && <p className="mt-1 flex items-center gap-2 text-xs text-gray-500"><Loader2 className="h-3.5 w-3.5 animate-spin" />Buscando vendas…</p>}
              {vendasCA !== null && vendasCA.length === 0 && (
                <p className="mt-1 text-xs text-gray-500">
                  Nenhuma venda faturada encontrada{soDig(pedido.cnpj).length >= 11 ? ` para o CNPJ ${fmtDoc(soDig(pedido.cnpj))}` : " (este pedido está sem CNPJ, busquei pelo nome)"}.
                </p>
              )}
              {vendasCA !== null && vendasCA.length > 0 && vendaSel && !trocandoVenda && (
                <div className="mt-1.5 flex items-start gap-2">
                  <div className="min-w-0 flex-1 text-xs">
                    <p className="font-semibold text-gray-900">Venda {vendaSel.numero ?? "—"} <span className="font-normal text-gray-500">· {vendaSel.data_emissao ? new Date(vendaSel.data_emissao).toLocaleDateString("pt-BR", { timeZone: "UTC" }) : ""} · {brl(Number(vendaSel.valor_total) || 0)}</span></p>
                    <p className="text-[11px] text-gray-500">
                      {carregandoCA ? "Puxando itens…" : `${itens.filter((x) => x.origemCA).length} itens na lista`} · cruzada por {cruzouPor === "cnpj" ? "CNPJ" : "nome do cliente (pedido sem CNPJ)"}
                    </p>
                  </div>
                  <button type="button" onClick={() => setTrocandoVenda(true)} className="shrink-0 text-xs font-medium text-sky-700 hover:underline">Alterar</button>
                </div>
              )}
              {vendasCA !== null && vendasCA.length > 0 && (!vendaSel || trocandoVenda) && (
                <>
                  <p className="mt-0.5 text-[11px] text-gray-500">Escolha a venda. Cruzado por {cruzouPor === "cnpj" ? `CNPJ ${fmtDoc(soDig(pedido.cnpj))}` : "nome do cliente (sem CNPJ no pedido)"}.</p>
                  <div className="mt-2 max-h-44 space-y-1 overflow-y-auto">
                    {vendasCA.map((v) => (
                      <button key={v.id} type="button" onClick={() => puxarItens(v)} disabled={carregandoCA}
                        className={cn("flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left text-xs hover:border-sky-400", vendaSel?.id === v.id ? "border-sky-500 bg-white" : "border-gray-200")}>
                        <span className="font-semibold text-gray-800">Venda {v.numero ?? "—"}</span>
                        <span className="text-gray-500">{v.data_emissao ? new Date(v.data_emissao).toLocaleDateString("pt-BR", { timeZone: "UTC" }) : ""}</span>
                        {v.id === pedido.ca_venda_id && <span className="rounded bg-emerald-100 px-1.5 text-[10px] font-medium text-emerald-700">deste pedido</span>}
                        <span className="ml-auto tabular-nums text-gray-700">{brl(Number(v.valor_total) || 0)}</span>
                        {carregandoCA && vendaSel?.id === v.id && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      </button>
                    ))}
                  </div>
                  {trocandoVenda && <button type="button" onClick={() => setTrocandoVenda(false)} className="mt-2 text-xs text-gray-500 hover:text-gray-800">Cancelar</button>}
                </>
              )}
              {erroCA && <p className="mt-2 rounded bg-red-50 px-2 py-1.5 text-xs text-red-700">{erroCA}</p>}
            </div>
          )}

          {/* 2. Material, quantidade e fornecedor */}
          <div>
            <label className="label-field">2. Material, quantidade e fornecedor</label>
            <div className="relative">
              <input ref={nomeRef} className="input-field" value={nome} placeholder="Buscar no catálogo ou digitar o material…"
                onChange={(e) => { setNome(e.target.value); setCustoCat(0); }}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); adicionar(); } }} />
              {mostraSug && (
                <div className="painel-solido absolute left-0 right-0 z-30 mt-1 max-h-52 overflow-y-auto rounded-lg border border-gray-200 shadow-xl">
                  {sugestoes.map((s) => (
                    <button key={s.nome} type="button" onClick={() => { setNome(s.nome); if (s.unidade) setUn(s.unidade); setCustoCat(s.custoCat); }}
                      className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm hover:bg-gray-50">
                      <span className="min-w-0 flex-1 break-words font-medium text-gray-800">{s.nome}</span>
                      {s.preco ? <span className="shrink-0 text-xs text-gray-500">{s.origem} {brl(s.preco)}</span> : null}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="mt-2 grid grid-cols-[1fr_1fr_auto] items-end gap-2">
              <div><label className="label-field">Quantidade</label>
                <input inputMode="decimal" className="input-field" value={qtd} onChange={(e) => setQtd(e.target.value)} /></div>
              <div><label className="label-field">Unidade</label>
                <input className="input-field" value={un} onChange={(e) => setUn(e.target.value)} placeholder="un, m, kg…" /></div>
              <button type="button" onClick={adicionar} disabled={!nome.trim()}
                className="flex h-[42px] items-center gap-1.5 rounded-lg bg-[#1a6b2f] px-4 text-sm font-semibold text-white hover:bg-[#155824] disabled:opacity-40">
                <Plus className="h-4 w-4" />Adicionar
              </button>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {[...fornecedores, "Outro"].map((f) => (
                <button key={f} type="button" onClick={() => setForn(forn === f ? "" : f)}
                  className={cn("rounded-full border px-3 py-1 text-xs font-medium transition-colors", forn === f ? "border-[#1a6b2f] bg-[#1a6b2f] text-white" : "border-gray-300 bg-white text-gray-600 hover:border-[#1a6b2f]")}>{f}</button>
              ))}
            </div>
            <p className="mt-1 text-[11px] text-gray-400">O fornecedor escolhido vale para o próximo material adicionado (opcional).</p>
          </div>

         </div>
         <div className="space-y-5 md:min-h-0 md:overflow-y-auto md:border-l md:border-gray-100 md:pl-6 md:pr-1">
          {/* 3. Lista */}
          <div>
            <label className="label-field">Materiais selecionados {itens.length > 0 && `(${itens.length})`}</label>
            {itens.length === 0 && <p className="rounded-lg border border-dashed border-gray-200 px-3 py-4 text-center text-xs text-gray-400">Nenhum material ainda. Adicione acima, um por vez.</p>}
            <div className="space-y-2">
              {linhas.map(({ i, ref }) => (
                <div key={i.key} className="rounded-xl border border-gray-100 bg-gray-50/60 px-3 py-2.5">
                  <div className="flex items-start gap-2">
                    <p className="min-w-0 flex-1 break-words text-sm font-semibold leading-snug text-gray-900">{i.vinculo ?? i.nome}</p>
                    <button type="button" onClick={() => setItens((l) => l.filter((x) => x.key !== i.key))} className="shrink-0 p-1 text-gray-400 hover:text-red-600" title="Remover"><Trash2 className="h-4 w-4" /></button>
                  </div>
                  {i.vinculo && norm(i.vinculo) !== norm(i.nome) && <p className="mt-0.5 break-words text-[11px] leading-snug text-gray-400">No Conta Azul: {i.nome}</p>}
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-gray-500">
                    <span className="flex items-center gap-1.5">Qtd.
                      <input inputMode="decimal" className="input-field !w-20 !px-2 !py-1.5 text-center text-sm" value={i.quantidade}
                        onChange={(e) => setItens((l) => l.map((x) => x.key === i.key ? { ...x, quantidade: e.target.value } : x))} />
                      <span>{i.unidade}</span>
                    </span>
                    <span>{i.fornecedor || "Fornecedor a definir"}</span>
                    {duplicados(i.nome) && <span className="inline-flex items-center gap-1 text-amber-700"><AlertTriangle className="h-3 w-3" />já lançado neste cliente</span>}
                  </div>
                  {(() => {
                    const aberto = vincAberto === i.key;
                    const base = i.vinculo ?? "";
                    const ranque = catalogoNomes.map((n) => ({ n, sc: pontua(i.nome, n) })).sort((a, b) => b.sc - a.sc);
                    const sugerido = !i.vinculo && ranque[0] && ranque[0].sc >= 0.5 ? ranque[0].n : null;
                    const q = norm(buscaVinc);
                    const lista = (q ? catalogoNomes.filter((n) => q.split(" ").every((t) => norm(n).includes(t))) : ranque.slice(0, 6).map((r) => r.n)).slice(0, 8);
                    return (
                      <div className="mt-2">
                        <div className="flex flex-wrap items-center gap-2">
                          {i.vinculo
                            ? <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-medium text-emerald-800">Vinculado: {i.vinculo}</span>
                            : <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-medium text-amber-800">Sem vínculo com o sistema</span>}
                          {sugerido && !aberto && <button type="button" onClick={() => vincular(i.key, sugerido)} className="rounded-full border border-sky-300 bg-sky-50 px-2.5 py-1 text-[11px] font-medium text-sky-800 hover:bg-sky-100">Usar “{sugerido}”</button>}
                          <button type="button" onClick={() => { setVincAberto(aberto ? null : i.key); setBuscaVinc(""); }} className="text-[11px] font-medium text-[#1a6b2f] hover:underline">{aberto ? "Fechar" : base ? "Trocar material" : "Escolher material do sistema"}</button>
                          {i.vinculo && <button type="button" onClick={() => vincular(i.key, undefined)} className="text-[11px] text-gray-400 hover:text-red-600">Desvincular</button>}
                        </div>
                        {aberto && (
                          <div className="painel-solido mt-2 rounded-lg border border-gray-200 p-2">
                            <input autoFocus className="input-field !py-1.5 text-sm" placeholder="Buscar material cadastrado…" value={buscaVinc} onChange={(e) => setBuscaVinc(e.target.value)} />
                            <div className="mt-1.5 max-h-44 overflow-y-auto">
                              {lista.length === 0 && <p className="px-2 py-2 text-xs text-gray-400">Nada encontrado. Cadastre o material em Suprimentos.</p>}
                              {lista.map((n) => {
                                const h = hist.get(norm(n)); const sup = suprimentos.find((y) => norm(y.nome) === norm(n));
                                const preco = h ? h.soma / h.n : sup && sup.custo_unitario > 0 ? sup.custo_unitario : null;
                                return (
                                  <button key={n} type="button" onClick={() => vincular(i.key, n)} className="flex w-full items-center gap-2 rounded px-2 py-2 text-left text-sm hover:bg-gray-50">
                                    <span className="min-w-0 flex-1 break-words font-medium leading-snug text-gray-800">{n}</span>
                                    <span className="shrink-0 text-xs text-gray-500">{preco ? `${h ? "média" : "catálogo"} ${brl(preco)}` : "sem preço"}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                  <p className={cn("mt-1 text-xs", ref ? "text-gray-600" : "text-gray-400")}>
                    {ref ? (
                      ref.tipo === "catalogo"
                        ? <>Sem compra registrada · catálogo {brl(ref.media)}/{i.unidade} · total {brl(ref.media * qn(i.quantidade))}</>
                        : <>Média {brl(ref.media)}/{i.unidade}{ref.tipo === "parecido" ? " (item parecido)" : ""} · {ref.n} compra{ref.n !== 1 ? "s" : ""}{ref.n > 1 ? ` · de ${brl(ref.min)} a ${brl(ref.max)}` : ""} · último {brl(ref.ultimo)} · total {brl(ref.media * qn(i.quantidade))}</>
                    ) : "Sem histórico de preço para este material."}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div>
            <label className="label-field">Observações (opcional, vale para todos os itens)</label>
            <textarea className="input-field" rows={2} value={obs} onChange={(e) => setObs(e.target.value)} />
          </div>
          {erro && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{erro}</p>}
         </div>
        </div>

        <div className="flex justify-end gap-3 border-t border-gray-100 px-5 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
          <button onClick={onFechar} className="rounded-lg px-4 py-2 text-sm text-gray-600 hover:bg-gray-100">Cancelar</button>
          <button onClick={salvar} disabled={!podeSalvar} className="flex items-center gap-2 rounded-lg bg-[#1a6b2f] px-5 py-2 text-sm font-semibold text-white hover:bg-[#155824] disabled:opacity-50">
            {salvando ? <><Loader2 className="h-4 w-4 animate-spin" />Salvando...</> : `Salvar ${itens.length || ""} material${itens.length === 1 ? "" : "is"}`.replace("  ", " ")}
          </button>
        </div>
      </div>
    </div>
  );
}
