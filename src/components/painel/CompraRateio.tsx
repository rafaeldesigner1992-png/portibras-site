import { useEffect, useMemo, useState } from "react";
import { Check, ChevronDown, Loader2, PackageCheck, Search, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { casarContas } from "@/lib/conferenciaPagar";
import { lerNota, ultimoTexto, type Nota } from "@/lib/notaFiscal";
import { cn } from "@/lib/utils";

const semAc = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const num = (t: string) => { const n = parseFloat(String(t).replace(/\./g, "").replace(",", ".")); return Number.isFinite(n) ? n : 0; };
const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

type Aq = { id: string; pedido_id: string; nome: string; quantidade: number; unidade: string | null; custo_unitario: number | null };

// Registrar uma compra única para um ou vários clientes: traz os materiais pendentes de cada cliente,
// você informa o valor unitário de cada material e o sistema divide o custo exato por cliente e grava tudo no card.
export function CompraRateio({ pedidosIniciais, fornecedores, onFechar, onSalvo }: { pedidosIniciais: string[]; fornecedores: string[]; onFechar: () => void; onSalvo: () => void }) {
  const [carregando, setCarregando] = useState(true);
  const [aqs, setAqs] = useState<Aq[]>([]);
  const [nomes, setNomes] = useState<Record<string, string>>({});
  const [catalogo, setCatalogo] = useState<{ nome: string; custo_unitario: number | null }[]>([]);
  const [sel, setSel] = useState<string[]>(pedidosIniciais);
  const [busca, setBusca] = useState("");
  const [titulo, setTitulo] = useState("");
  const [fornecedor, setFornecedor] = useState("");
  const [previsao, setPrevisao] = useState("");
  const [obs, setObs] = useState("");
  const [precos, setPrecos] = useState<Record<string, string>>({});
  const [fora, setFora] = useState<Set<string>>(new Set());
  const [precoItem, setPrecoItem] = useState<Record<string, string>>({});
  const [nf, setNf] = useState<Nota | null>(null);
  const [nfArq, setNfArq] = useState<File | null>(null);
  const [nfMapa, setNfMapa] = useState<Record<number, string>>({});
  const [nfLendo, setNfLendo] = useState(false);
  const [nfBoletos, setNfBoletos] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aberto, setAberto] = useState<Set<string>>(new Set());

  useEffect(() => {
    void (async () => {
      let q = await supabase.from("logistica_aquisicoes").select("id,pedido_id,nome,quantidade,unidade,custo_unitario,compra_id").eq("status", "pendente").is("compra_id", null);
      if (q.error && /compra_id|column/i.test(q.error.message)) q = await supabase.from("logistica_aquisicoes").select("id,pedido_id,nome,quantidade,unidade,custo_unitario").eq("status", "pendente") as typeof q;
      const lista = ((q.data ?? []) as Aq[]);
      setAqs(lista);
      const ids = [...new Set(lista.map((a) => a.pedido_id))];
      if (ids.length) {
        const { data } = await supabase.from("logistica_pedidos").select("id,cliente_empresa,cliente_nome").in("id", ids);
        const m: Record<string, string> = {};
        (data ?? []).forEach((p) => { m[p.id as string] = ((p.cliente_empresa as string) || (p.cliente_nome as string) || "Pedido"); });
        setNomes(m);
      }
      const { data: sup } = await supabase.from("logistica_suprimentos").select("nome,custo_unitario");
      setCatalogo((sup ?? []) as { nome: string; custo_unitario: number | null }[]);
      setCarregando(false);
    })();
  }, []);

  const clientes = useMemo(() => {
    const ids = [...new Set(aqs.map((a) => a.pedido_id))];
    return ids.map((id) => ({ id, nome: nomes[id] ?? "Pedido", n: aqs.filter((a) => a.pedido_id === id).length })).sort((a, b) => a.nome.localeCompare(b.nome));
  }, [aqs, nomes]);

  const linhas = useMemo(() => aqs.filter((a) => sel.includes(a.pedido_id)), [aqs, sel]);
  const grupos = useMemo(() => {
    const m = new Map<string, { key: string; nome: string; unidade: string; itens: Aq[] }>();
    linhas.forEach((a) => { const k = semAc(a.nome); const g = m.get(k) ?? { key: k, nome: a.nome, unidade: a.unidade || "un", itens: [] }; g.itens.push(a); m.set(k, g); });
    return [...m.values()].sort((a, b) => a.nome.localeCompare(b.nome));
  }, [linhas]);

  // sugere o valor unitário: o que já está no item do cliente ou o custo do catálogo de Suprimentos
  useEffect(() => {
    setPrecos((p) => {
      let mudou = false; const n = { ...p };
      grupos.forEach((g) => {
        if (n[g.key] !== undefined) return;
        const doItem = g.itens.find((i) => i.custo_unitario != null)?.custo_unitario;
        const doCat = catalogo.find((c) => semAc(c.nome) === g.key)?.custo_unitario;
        const v = doItem ?? doCat;
        n[g.key] = v != null ? String(v).replace(".", ",") : ""; mudou = true;
      });
      return mudou ? n : p;
    });
  }, [grupos, catalogo]);

  const incluidas = linhas.filter((a) => !fora.has(a.id));
  const unitDe = (a: Aq) => num(precoItem[a.id] ?? precos[semAc(a.nome)] ?? "");
  const valorDe = (a: Aq) => a.quantidade * unitDe(a);
  const total = incluidas.reduce((t, a) => t + valorDe(a), 0);
  const porCliente = sel.map((id) => ({ id, nome: nomes[id] ?? "Pedido", valor: incluidas.filter((a) => a.pedido_id === id).reduce((t, a) => t + valorDe(a), 0), n: incluidas.filter((a) => a.pedido_id === id).length })).filter((c) => c.n > 0);
  const semPreco = incluidas.some((a) => !(unitDe(a) > 0));

  const tokens = (t: string) => semAc(t).replace(/[^a-z0-9, ]+/g, " ").split(/\s+/).filter((w) => w.length > 1 && !/^(de|da|do|com|sem|para|x|un|und|pc)$/.test(w));
  async function importarNota(file: File | null) {
    if (!file) return;
    setNfLendo(true); setErro(null);
    try {
      const nota = await lerNota(file);
      if (!nota || !nota.itens.length) { { const i = ultimoTexto.search(/DADOS DOS PRODUTOS/i); setErro("Não consegui ler os itens desta nota. Tente o arquivo XML da nota (o fornecedor costuma mandar junto com o PDF). Trecho lido do PDF: " + (i >= 0 ? ultimoTexto.slice(i, i + 380) : ultimoTexto.slice(0, 380))); } setNfLendo(false); return; }
      setNf(nota); setNfArq(file);
      // casa cada item da nota com um material pendente (nome parecido e mesma quantidade)
      const usados = new Set<string>(); const mapa: Record<number, string> = {};
      const pontos = nota.itens.flatMap((it, idx) => aqs.map((a) => {
        const ta = new Set(tokens(a.nome)), tn = tokens(it.descricao);
        const comuns = tn.filter((w) => ta.has(w)).length;
        const cobre = ta.size ? comuns / ta.size : 0;
        return { idx, id: a.id, pts: cobre * 10 + (Number(a.quantidade) === it.quantidade ? 4 : 0) + (comuns >= 2 ? 1 : 0), cobre };
      })).filter((x) => x.cobre >= 0.5).sort((a, b) => b.pts - a.pts);
      for (const c of pontos) { if (mapa[c.idx] !== undefined || usados.has(c.id)) continue; mapa[c.idx] = c.id; usados.add(c.id); }
      aplicarMapa(nota, mapa);
      if (nota.emitente) { const f = fornecedores.find((x) => semAc(nota.emitente!).includes(semAc(x).replace(/\s+/g, " "))) ?? fornecedores.find((x) => semAc(nota.emitente!).replace(/\s/g, "").includes(semAc(x).replace(/\s/g, ""))); if (f && !fornecedor) setFornecedor(f); }
      if (!titulo && nota.numero) setTitulo(`NF ${nota.numero}${nota.emitente ? " " + nota.emitente.split(/\s+/).slice(0, 2).join(" ") : ""}`);
    } catch (e) { setErro("Erro ao ler a nota: " + (e as Error).message); }
    setNfLendo(false);
  }
  function aplicarMapa(nota: Nota, mapa: Record<number, string>) {
    setNfMapa(mapa);
    const casados = Object.entries(mapa).filter(([, id]) => id);
    const idsCasados = new Set(casados.map(([, id]) => id));
    const pedidos = [...new Set(aqs.filter((a) => idsCasados.has(a.id)).map((a) => a.pedido_id))];
    setSel(pedidos);
    setFora(new Set(aqs.filter((a) => pedidos.includes(a.pedido_id) && !idsCasados.has(a.id)).map((a) => a.id)));
    const novos: Record<string, string> = {};
    casados.forEach(([idx, id]) => { novos[id] = String(nota.itens[Number(idx)].unitario).replace(".", ","); });
    setPrecoItem(novos);
  }

  async function salvar() {
    if (!incluidas.length) return;
    setSalvando(true); setErro(null);
    try {
      const dia = hoje(); const mm = dia.slice(5, 7), dd = dia.slice(8, 10);
      const tit = titulo.trim() || `Compra${fornecedor ? " " + fornecedor : ""} ${dd}/${mm}`;
      const resumo = grupos.map((g) => ({ n: g.nome, q: g.itens.filter((i) => !fora.has(i.id)).reduce((t, i) => t + i.quantidade, 0) })).filter((g) => g.q > 0).map((g) => `${g.q} ${g.n}`).join(", ");
      const { data: compra, error: e1 } = await supabase.from("logistica_compras").insert({
        titulo: tit, fornecedor: fornecedor || null, materiais: resumo, custo: Math.round(total * 100) / 100, status_entrega: "Não iniciada", previsao_chegada: previsao || null, observacoes: obs || null,
      }).select().single();
      if (e1 || !compra) throw new Error(e1?.message ?? "Não consegui criar a compra.");
      const { error: e2 } = await supabase.from("logistica_compra_itens").insert(incluidas.map((a) => ({
        compra_id: compra.id, aquisicao_id: a.id, pedido_id: a.pedido_id, nome: a.nome, quantidade: a.quantidade, unidade: a.unidade || "un", valor_unitario: unitDe(a),
      })));
      if (e2) { await supabase.from("logistica_compras").delete().eq("id", compra.id); throw new Error(/relation|does not exist|logistica_compra_itens/i.test(e2.message) ? "Falta rodar o SQL 20270123_compra_itens.sql no Supabase." : e2.message); }
      for (const a of incluidas) {
        const campos = { status: "pedido", custo_unitario: unitDe(a), ...(fornecedor ? { fornecedor } : {}) };
        let r = await supabase.from("logistica_aquisicoes").update({ ...campos, compra_id: compra.id }).eq("id", a.id);
        if (r.error && /compra_id|column/i.test(r.error.message)) r = await supabase.from("logistica_aquisicoes").update(campos).eq("id", a.id);
        if (r.error) throw new Error(r.error.message);
      }
      if (nf && nfArq) {
        const limpo = nfArq.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9._-]+/g, "-").slice(-80);
        await supabase.storage.from("dts-documentos").upload(`compras/${compra.id}/nf__compra__${Date.now()}__${limpo}`, nfArq, { contentType: nfArq.type || undefined });
        if (nfBoletos && nf.duplicatas.length) {
          const q = nf.duplicatas.length;
          const { error: e4 } = await supabase.from("financeiro_compras_pagar").insert(nf.duplicatas.map((d, i) => ({
            compra_id: compra.id, descricao: `${tit}${q > 1 ? ` — boleto ${i + 1}/${q}` : ""}`, fornecedor: fornecedor || null, valor: d.valor, vencimento: d.vencimento, status: "pendente", forma_pagamento: "boleto", parcela_num: i + 1, parcela_total: q,
          })));
          if (e4) setErro("Compra salva, mas não consegui lançar os boletos da nota: " + e4.message);
        }
      }
      const pedidosCompra = [...new Set(incluidas.map((a) => a.pedido_id))];
      await supabase.from("logistica_compras_atendimentos").insert(pedidosCompra.map((pid) => ({ compra_id: compra.id, pedido_id: pid })));
      onSalvo(); onFechar();
    } catch (e) { setErro((e as Error).message); }
    setSalvando(false);
  }

  const filtrados = clientes.filter((c) => !sel.includes(c.id) && semAc(c.nome).includes(semAc(busca)));

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-3" onClick={(e) => e.target === e.currentTarget && onFechar()}>
      <div className="flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl" style={{ backgroundColor: "var(--pd-solid, #fff)" }}>
        <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
          <div><p className="font-semibold text-gray-900">Registrar compra</p><p className="text-xs text-gray-500">Uma compra para um ou vários clientes: o valor é dividido por cliente e gravado no card de cada um.</p></div>
          <button onClick={onFechar} className="text-gray-400 hover:text-gray-700"><X className="h-5 w-5" /></button>
        </div>
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {carregando ? <p className="flex items-center gap-2 text-sm text-gray-400"><Loader2 className="h-4 w-4 animate-spin" /> Carregando…</p> : (
            <>
              <section className="grid gap-3 sm:grid-cols-3">
                <label className="text-xs text-gray-500 sm:col-span-1">Fornecedor
                  <select value={fornecedor} onChange={(e) => setFornecedor(e.target.value)} className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-800">
                    <option value="">Selecione…</option>{fornecedores.map((f) => <option key={f}>{f}</option>)}
                  </select>
                </label>
                <label className="text-xs text-gray-500">Título da compra <span className="text-gray-400">(opcional)</span>
                  <input value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Ex.: Compra G Sardou 29/12" className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-800" />
                </label>
                <label className="text-xs text-gray-500">Previsão de chegada
                  <input type="date" value={previsao} onChange={(e) => setPrevisao(e.target.value)} className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-800" />
                </label>
              </section>

              <section className="rounded-xl border border-dashed border-emerald-300 bg-emerald-50/40 p-3">
                <div className="flex flex-wrap items-center gap-3">
                  <label className="cursor-pointer rounded-lg bg-[#1a6b2f] px-3 py-2 text-xs font-semibold text-white hover:bg-[#155a27]">
                    {nfLendo ? "Lendo nota…" : nf ? "Trocar nota fiscal" : "📄 Puxar da nota fiscal (PDF ou XML)"}
                    <input type="file" accept=".pdf,.xml,application/pdf,text/xml" className="hidden" onChange={(e) => { void importarNota(e.target.files?.[0] ?? null); e.target.value = ""; }} />
                  </label>
                  <p className="flex-1 text-xs text-gray-500">Lê os produtos da nota, liga cada um ao material do cliente, preenche o valor unitário e anexa a nota à compra{nf?.duplicatas.length ? ", com os boletos (duplicatas)" : ""}.</p>
                </div>
                {nf && (
                  <div className="mt-3 space-y-2 text-xs">
                    <p className="font-semibold text-gray-700">Nota {nf.numero ?? ""}{nf.emitente ? ` · ${nf.emitente}` : ""} · total {nf.total != null ? brl(nf.total) : "—"}</p>
                    <ul className="space-y-1.5">
                      {nf.itens.map((it, idx) => {
                        const aq = aqs.find((a) => a.id === nfMapa[idx]);
                        const difQtd = aq && Number(aq.quantidade) !== it.quantidade;
                        return (
                          <li key={idx} className="rounded-lg bg-white/70 p-2">
                            <div className="flex flex-wrap items-center gap-2"><span className="flex-1 font-medium text-gray-800">{it.descricao}</span><span className="tabular-nums text-gray-500">{it.quantidade} × {brl(it.unitario)} = {brl(it.total)}</span></div>
                            <select value={nfMapa[idx] ?? ""} onChange={(e) => { const m = { ...nfMapa, [idx]: e.target.value }; if (!e.target.value) delete m[idx]; aplicarMapa(nf, m); }} className="mt-1 w-full rounded border border-gray-200 bg-white px-2 py-1 text-xs text-gray-800">
                              <option value="">— não é de nenhum pedido (ignorar) —</option>
                              {aqs.map((a) => <option key={a.id} value={a.id} disabled={Object.entries(nfMapa).some(([i, id]) => id === a.id && Number(i) !== idx)}>{nomes[a.pedido_id] ?? "Pedido"} · {a.nome} × {a.quantidade}</option>)}
                            </select>
                            {difQtd && <p className="mt-1 text-amber-600">A nota tem {it.quantidade} un e o pedido pede {aq!.quantidade}. Confira.</p>}
                          </li>
                        );
                      })}
                    </ul>
                    {nf.duplicatas.length > 0 && <label className="flex items-center gap-2 text-gray-700"><input type="checkbox" checked={nfBoletos} onChange={(e) => setNfBoletos(e.target.checked)} /> Lançar os {nf.duplicatas.length} boleto(s) da nota no contas a pagar: {nf.duplicatas.map((d) => `${d.vencimento.slice(8, 10)}/${d.vencimento.slice(5, 7)} ${brl(d.valor)}`).join(" · ")}</label>}
                    {nf.total != null && Math.abs(nf.total - total) > 0.01 && <p className="text-amber-600">O total dos itens ligados ({brl(total)}) é diferente do total da nota ({brl(nf.total)}). Itens da nota sem pedido ficam de fora; os boletos seguem o valor da nota.</p>}
                  </div>
                )}
              </section>

              <section>
                <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-gray-400">Clientes desta compra</p>
                <div className="flex flex-wrap items-center gap-2">
                  {sel.map((id) => <span key={id} className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">{nomes[id] ?? "Pedido"}<button onClick={() => setSel((s) => s.filter((x) => x !== id))}><X className="h-3 w-3" /></button></span>)}
                </div>
                <div className="relative mt-2">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                  <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar cliente com material a comprar…" className="w-full rounded-lg border border-gray-200 bg-white py-2 pl-9 pr-3 text-sm text-gray-800" />
                </div>
                <div className="mt-2 flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
                  {filtrados.length === 0 ? <p className="text-xs text-gray-400">{clientes.length === 0 ? "Nenhum cliente com material pendente de compra." : "Nenhum outro cliente encontrado."}</p> : filtrados.map((c) => (
                    <button key={c.id} onClick={() => { setSel((s) => [...s, c.id]); setBusca(""); }} className="rounded-full border border-gray-200 px-3 py-1 text-xs text-gray-700 hover:border-emerald-400 hover:bg-emerald-50">+ {c.nome} <span className="text-gray-400">({c.n})</span></button>
                  ))}
                </div>
              </section>

              {grupos.length > 0 && (
                <section>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-gray-400">Materiais e valor unitário</p>
                  <div className="space-y-2">
                    {grupos.map((g) => {
                      const qtd = g.itens.filter((i) => !fora.has(i.id)).reduce((t, i) => t + i.quantidade, 0);
                      const abre = aberto.has(g.key);
                      return (
                        <div key={g.key} className="rounded-xl border border-gray-100 p-3">
                          <div className="flex flex-wrap items-center gap-3">
                            <button onClick={() => setAberto((s) => { const n = new Set(s); n.has(g.key) ? n.delete(g.key) : n.add(g.key); return n; })} className="flex min-w-0 flex-1 items-center gap-2 text-left text-sm font-medium text-gray-800">
                              <ChevronDown className={cn("h-4 w-4 shrink-0 text-gray-400 transition", abre && "rotate-180")} />
                              <span className="truncate">{g.nome}</span><span className="shrink-0 text-gray-400">× {qtd} {g.unidade !== "un" ? g.unidade : ""}</span>
                            </button>
                            <label className="flex items-center gap-1.5 text-xs text-gray-500">Valor unitário R$
                              <input inputMode="decimal" value={precos[g.key] ?? ""} onChange={(e) => setPrecos((p) => ({ ...p, [g.key]: e.target.value }))} placeholder="0,00" className="w-28 rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-right text-sm text-gray-800" />
                            </label>
                            <strong className="w-28 text-right text-sm tabular-nums text-gray-800">{brl(g.itens.filter((i) => !fora.has(i.id)).reduce((t, i) => t + valorDe(i), 0))}</strong>
                          </div>
                          {abre && (
                            <ul className="mt-2 space-y-1 border-t border-gray-100 pt-2 pl-6 text-sm">
                              {g.itens.map((a) => (
                                <li key={a.id} className={cn("flex items-center gap-2", fora.has(a.id) && "opacity-40")}>
                                  <input type="checkbox" checked={!fora.has(a.id)} onChange={(e) => setFora((s) => { const n = new Set(s); e.target.checked ? n.delete(a.id) : n.add(a.id); return n; })} />
                                  <span className="flex-1 truncate text-gray-700">{nomes[a.pedido_id] ?? "Pedido"}</span>
                                  <span className="tabular-nums text-gray-500">{a.quantidade} un</span>
                                  <span className="flex items-center gap-1 text-xs text-gray-400">R$<input inputMode="decimal" value={precoItem[a.id] ?? precos[g.key] ?? ""} onChange={(e) => setPrecoItem((p) => ({ ...p, [a.id]: e.target.value }))} title="Valor unitário deste cliente (se diferente dos outros)" className="w-20 rounded border border-gray-200 bg-white px-1.5 py-0.5 text-right text-xs text-gray-700" />/un</span>
                                  <strong className="w-24 text-right tabular-nums text-gray-800">{brl(valorDe(a))}</strong>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {porCliente.length > 0 && (
                <section className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
                  <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-emerald-900"><PackageCheck className="h-4 w-4" /> Custo exato por cliente</p>
                  <ul className="space-y-1 text-sm">
                    {porCliente.map((c) => <li key={c.id} className="flex justify-between gap-3"><span className="truncate text-gray-700">{c.nome} <span className="text-gray-400">({c.n} {c.n === 1 ? "item" : "itens"})</span></span><strong className="tabular-nums text-gray-900">{brl(c.valor)}</strong></li>)}
                  </ul>
                  <p className="mt-2 flex justify-between border-t border-emerald-200 pt-2 text-sm font-bold text-emerald-900"><span>Total da compra</span><span className="tabular-nums">{brl(total)}</span></p>
                </section>
              )}
              <label className="block text-xs text-gray-500">Observações <span className="text-gray-400">(opcional)</span>
                <input value={obs} onChange={(e) => setObs(e.target.value)} className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-800" />
              </label>
              {erro && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>}
            </>
          )}
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-gray-100 px-5 py-3">
          <p className="text-xs text-gray-500">{semPreco && incluidas.length > 0 ? "Informe o valor unitário de todos os materiais para salvar." : `${incluidas.length} ite${incluidas.length === 1 ? "m" : "ns"} · ${porCliente.length} cliente${porCliente.length === 1 ? "" : "s"}`}</p>
          <div className="flex gap-2">
            <button onClick={onFechar} className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50">Cancelar</button>
            <button onClick={() => void salvar()} disabled={salvando || !incluidas.length || semPreco} className="inline-flex items-center gap-2 rounded-lg bg-[#1a6b2f] px-4 py-2 text-sm font-semibold text-white hover:bg-[#155a27] disabled:opacity-40">
              {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Registrar compra
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

type Item = { id: string; aquisicao_id: string | null; pedido_id: string | null; nome: string; quantidade: number; valor_unitario: number; recebido_em: string | null };

// Dentro da compra: o que veio para cada cliente, valor exato e registro de recebimento (sincroniza com o card do cliente).
export function ItensCompra({ compraId, onMudou }: { compraId: string; onMudou: () => void }) {
  const [itens, setItens] = useState<Item[] | null>(null);
  const [nomes, setNomes] = useState<Record<string, string>>({});
  const [ocupado, setOcupado] = useState(false);

  async function carregar() {
    const { data, error } = await supabase.from("logistica_compra_itens").select("*").eq("compra_id", compraId).order("criado_em");
    if (error) { setItens([]); return; }
    const lista = (data ?? []) as Item[]; setItens(lista);
    const ids = [...new Set(lista.map((i) => i.pedido_id).filter(Boolean))] as string[];
    if (ids.length) {
      const { data: p } = await supabase.from("logistica_pedidos").select("id,cliente_empresa,cliente_nome").in("id", ids);
      const m: Record<string, string> = {}; (p ?? []).forEach((x) => { m[x.id as string] = ((x.cliente_empresa as string) || (x.cliente_nome as string) || "Pedido"); }); setNomes(m);
    }
  }
  useEffect(() => { void carregar(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [compraId]);

  async function receber(alvo: Item[], recebido: boolean) {
    setOcupado(true);
    const dia = recebido ? hoje() : null;
    for (const it of alvo) {
      await supabase.from("logistica_compra_itens").update({ recebido_em: dia }).eq("id", it.id);
      if (it.aquisicao_id) await supabase.from("logistica_aquisicoes").update({ status: recebido ? "recebido" : "pedido" }).eq("id", it.aquisicao_id);
    }
    const novos = (itens ?? []).map((i) => (alvo.some((a) => a.id === i.id) ? { ...i, recebido_em: dia } : i));
    setItens(novos);
    const todos = novos.length > 0 && novos.every((i) => i.recebido_em);
    const algum = novos.some((i) => i.recebido_em);
    await supabase.from("logistica_compras").update({ status_entrega: todos ? "Concluído" : algum ? "Em andamento" : "Não iniciada", data_recebido: todos ? hoje() : null }).eq("id", compraId);
    setOcupado(false); onMudou();
  }

  async function mudarPreco(it: Item, texto: string) {
    const v = num(texto);
    if (!(v >= 0) || v === it.valor_unitario) return;
    await supabase.from("logistica_compra_itens").update({ valor_unitario: v }).eq("id", it.id);
    if (it.aquisicao_id) await supabase.from("logistica_aquisicoes").update({ custo_unitario: v }).eq("id", it.aquisicao_id);
    const novos = (itens ?? []).map((i) => (i.id === it.id ? { ...i, valor_unitario: v } : i));
    setItens(novos);
    await supabase.from("logistica_compras").update({ custo: Math.round(novos.reduce((t, i) => t + i.quantidade * i.valor_unitario, 0) * 100) / 100 }).eq("id", compraId);
    onMudou();
  }

  if (!itens || itens.length === 0) return null;
  const porPedido = new Map<string, Item[]>();
  itens.forEach((i) => { const k = i.pedido_id ?? "sem"; porPedido.set(k, [...(porPedido.get(k) ?? []), i]); });
  const totalGeral = itens.reduce((t, i) => t + i.quantidade * i.valor_unitario, 0);

  return (
    <div className="col-span-2 mt-1 space-y-3">
      <p className="text-[10px] font-semibold uppercase tracking-widest text-gray-400">Itens por cliente · recebimento</p>
      {[...porPedido.entries()].map(([pid, its]) => {
        const sub = its.reduce((t, i) => t + i.quantidade * i.valor_unitario, 0);
        const todos = its.every((i) => i.recebido_em);
        return (
          <div key={pid} className="rounded-lg border border-gray-100 p-2.5">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-gray-800">{nomes[pid] ?? "Pedido"}</span>
              <span className="flex items-center gap-3">
                <strong className="text-sm tabular-nums text-gray-800">{brl(sub)}</strong>
                <button disabled={ocupado} onClick={() => void receber(its, !todos)} className="rounded-md border border-emerald-300 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50">{todos ? "Desfazer recebimento" : "Receber tudo"}</button>
              </span>
            </div>
            <ul className="space-y-1 text-sm">
              {its.map((i) => (
                <li key={i.id} className="flex items-center gap-2.5">
                  <input type="checkbox" disabled={ocupado} checked={!!i.recebido_em} onChange={(e) => void receber([i], e.target.checked)} title="Registrar recebimento" />
                  <span className={cn("flex-1 truncate", i.recebido_em ? "text-gray-400 line-through" : "text-gray-700")}>{i.nome} <span className="text-gray-400">× {i.quantidade}</span></span>
                  <span className="flex items-center gap-1 text-gray-400">R$<input key={i.valor_unitario} inputMode="decimal" defaultValue={String(i.valor_unitario).replace(".", ",")} onBlur={(e) => void mudarPreco(i, e.target.value)} title="Valor unitário pago (editável)" className="w-20 rounded border border-gray-200 bg-transparent px-1.5 py-0.5 text-right text-xs tabular-nums text-gray-700" />/un</span>
                  <strong className="w-24 text-right tabular-nums text-gray-800">{brl(i.quantidade * i.valor_unitario)}</strong>
                  {i.recebido_em && <span className="text-[10px] text-emerald-600">{i.recebido_em.slice(8, 10)}/{i.recebido_em.slice(5, 7)}</span>}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      <p className="flex justify-between text-sm font-bold text-gray-800"><span>Total da compra</span><span className="tabular-nums">{brl(totalGeral)}</span></p>
    </div>
  );
}

// Traz para "Pedidos de Compra" as compras já lançadas direto no card/Plano (materiais marcados como Comprado/Recebido sem compra ligada).
// Agrupa por fornecedor + previsão + data da compra. Pode rodar várias vezes: só pega o que ainda não tem compra.
export async function sincronizarComprasAvulsas(): Promise<number> {
  const { data, error } = await supabase.from("logistica_aquisicoes").select("*").in("status", ["pedido", "recebido"]).is("compra_id", null);
  if (error || !data || data.length === 0) return 0;
  type R = { id: string; pedido_id: string; nome: string; quantidade: number; unidade: string | null; custo_unitario: number | null; status: string; fabrica?: string | null; fornecedor?: string | null; previsao_entrega?: string | null; comprado_em?: string | null };
  const grupos = new Map<string, R[]>();
  (data as R[]).forEach((a) => {
    const forn = (a.fabrica || a.fornecedor || "").trim();
    const k = `${forn}|${a.previsao_entrega ?? ""}|${(a.comprado_em ?? "").slice(0, 10)}`;
    grupos.set(k, [...(grupos.get(k) ?? []), a]);
  });
  let criadas = 0;
  for (const [k, itens] of grupos) {
    const [forn, prev, dia] = k.split("|");
    const total = itens.reduce((t, a) => t + a.quantidade * (a.custo_unitario ?? 0), 0);
    const todos = itens.every((a) => a.status === "recebido");
    const algum = itens.some((a) => a.status === "recebido");
    const dd = dia ? `${dia.slice(8, 10)}/${dia.slice(5, 7)}` : "";
    const { data: compra, error: e1 } = await supabase.from("logistica_compras").insert({
      titulo: `Compra${forn ? " " + forn : ""}${dd ? " " + dd : ""}`, fornecedor: forn || null,
      materiais: itens.map((a) => `${a.quantidade} ${a.nome}`).join(", "), custo: Math.round(total * 100) / 100,
      status_entrega: todos ? "Concluído" : algum ? "Em andamento" : "Não iniciada", previsao_chegada: prev || null, data_recebido: todos ? hoje() : null,
      observacoes: "Importada de compra lançada no card do cliente",
    }).select().single();
    if (e1 || !compra) continue;
    const { error: e2 } = await supabase.from("logistica_compra_itens").insert(itens.map((a) => ({
      compra_id: compra.id, aquisicao_id: a.id, pedido_id: a.pedido_id, nome: a.nome, quantidade: a.quantidade, unidade: a.unidade || "un",
      valor_unitario: a.custo_unitario ?? 0, recebido_em: a.status === "recebido" ? hoje() : null,
    })));
    if (e2) { await supabase.from("logistica_compras").delete().eq("id", compra.id); return criadas; }
    const { error: e3 } = await supabase.from("logistica_aquisicoes").update({ compra_id: compra.id }).in("id", itens.map((a) => a.id));
    if (e3) { await supabase.from("logistica_compras").delete().eq("id", compra.id); return criadas; }
    await supabase.from("logistica_compras_atendimentos").insert([...new Set(itens.map((a) => a.pedido_id))].map((pid) => ({ compra_id: compra.id, pedido_id: pid })));
    criadas++;
  }
  return criadas;
}

type Parcela = { id: string; descricao: string; valor: number; vencimento: string | null; status: string; pago_em: string | null; parcela_num: number | null; parcela_total: number | null };
const dmy = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "—");
const somaDias = (iso: string, dias: number) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + dias); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

// Pagamento da compra: à vista ou parcelado em boletos. Cada parcela vira uma conta a pagar no Financeiro (e entra na agenda de pagamentos).
export function PagamentoCompra({ compraId, titulo, fornecedor, total, onMudou }: { compraId: string; titulo: string; fornecedor: string | null; total: number; onMudou: () => void }) {
  const [parcelas, setParcelas] = useState<Parcela[] | null>(null);
  const [falta, setFalta] = useState(false);
  const [modo, setModo] = useState<"avista" | "parcelado">("parcelado");
  const [n, setN] = useState("3");
  const [primeiro, setPrimeiro] = useState("");
  const [intervalo, setIntervalo] = useState("30");
  const [edit, setEdit] = useState<{ valor: string; venc: string }[]>([]);
  const [arqsBoleto, setArqsBoleto] = useState<Record<number, File[]>>({});
  const [ocupado, setOcupado] = useState(false);
  const [achados, setAchados] = useState<Map<string, string>>(new Map());
  const [caOk, setCaOk] = useState(false);

  async function carregar() {
    const { data, error } = await supabase.from("financeiro_compras_pagar").select("id,descricao,valor,vencimento,status,pago_em,parcela_num,parcela_total").eq("compra_id", compraId).neq("status", "cancelado").order("vencimento");
    if (error) { setFalta(true); setParcelas([]); return; }
    const lista = (data ?? []) as Parcela[];
    setParcelas(lista);
    // confere com as contas a pagar do Conta Azul
    const pend = lista.filter((p) => p.status !== "pago" && p.vencimento);
    if (pend.length) {
      const ini = somaDias(pend.map((p) => p.vencimento!).sort()[0], -10), fim = somaDias(pend.map((p) => p.vencimento!).sort().slice(-1)[0], 10);
      const { data: ca, error: e2 } = await supabase.from("ca_contas_pagar").select("id,valor,vencimento").gte("vencimento", ini).lte("vencimento", fim).limit(2000);
      if (!e2) { setCaOk(true); setAchados(casarContas(pend.map((p) => ({ id: p.id, valor: p.valor, vencimento: p.vencimento })), (ca ?? []).map((c: { id: string; valor: number; vencimento: string | null }) => ({ id: String(c.id), valor: Number(c.valor) || 0, vencimento: c.vencimento })))); }
    }
  }
  useEffect(() => { void carregar(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [compraId]);

  function gerar() {
    const q = Math.max(1, Math.min(48, parseInt(n) || 1));
    const base = primeiro || hoje();
    const cent = Math.round(total * 100); const parte = Math.floor(cent / q);
    setEdit(Array.from({ length: q }, (_, i) => ({ valor: (((i === q - 1 ? cent - parte * (q - 1) : parte)) / 100).toFixed(2).replace(".", ","), venc: somaDias(base, i * (parseInt(intervalo) || 30)) })));
  }
  useEffect(() => { if (modo === "parcelado") gerar(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [n, primeiro, intervalo, modo, total]);

  async function salvar() {
    setOcupado(true);
    const lista = modo === "avista" ? [{ valor: total, venc: hoje() }] : edit.map((e) => ({ valor: num(e.valor), venc: e.venc }));
    const q = lista.length;
    const linhas = lista.map((p, i) => ({
      compra_id: compraId, descricao: `${titulo}${q > 1 ? ` — boleto ${i + 1}/${q}` : ""}`, fornecedor, valor: p.valor, vencimento: p.venc,
      status: modo === "avista" ? "pago" : "pendente", pago_em: modo === "avista" ? hoje() : null, valor_pago: modo === "avista" ? p.valor : null,
      forma_pagamento: modo === "avista" ? "à vista" : "boleto", parcela_num: i + 1, parcela_total: q,
    }));
    const { data: criadas, error } = await supabase.from("financeiro_compras_pagar").insert(linhas).select("id,parcela_num");
    if (error) { setOcupado(false); alert(/compra_id|parcela|column/i.test(error.message) ? "Falta rodar o SQL 20270124_pagamento_compra.sql no Supabase." : error.message); return; }
    // envia os boletos escolhidos para cada parcela
    for (const c of (criadas ?? []) as { id: string; parcela_num: number }[]) {
      for (const f of arqsBoleto[c.parcela_num - 1] ?? []) {
        const limpo = f.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9._-]+/g, "-").slice(-80);
        const { error: eu } = await supabase.storage.from(BUCKET).upload(`compras/${compraId}/boleto__${c.id}__${Date.now()}__${limpo}`, f, { contentType: f.type || undefined });
        if (eu) alert("Não consegui enviar o boleto " + f.name + ": " + eu.message);
      }
    }
    setArqsBoleto({});
    setOcupado(false);
    await carregar(); onMudou();
  }
  async function pagar(p: Parcela, pago: boolean) {
    await supabase.from("financeiro_compras_pagar").update({ status: pago ? "pago" : "pendente", pago_em: pago ? hoje() : null, valor_pago: pago ? p.valor : null, atualizado_em: new Date().toISOString() }).eq("id", p.id);
    await carregar(); onMudou();
  }
  async function refazer() {
    if (!confirm("Apagar o pagamento registrado desta compra para lançar de novo?")) return;
    await supabase.from("financeiro_compras_pagar").delete().eq("compra_id", compraId);
    await carregar(); onMudou();
  }

  if (!parcelas) return null;
  if (falta) return <p className="col-span-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700">Para registrar o pagamento, rode o SQL 20270124_pagamento_compra.sql no Supabase.</p>;
  const somaEdit = edit.reduce((t, e) => t + num(e.valor), 0);

  return (
    <div className="col-span-2 mt-1 space-y-2 rounded-lg border border-gray-100 p-2.5">
      <p className="text-[10px] font-semibold uppercase tracking-widest text-gray-400">Pagamento · vai para a agenda de contas a pagar</p>
      <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500"><span className="font-medium">Nota fiscal da compra:</span><Anexos compraId={compraId} tipo="nf" alvo="compra" rotulo="NF" /></div>
      {parcelas.length > 0 ? (
        <>
          <ul className="space-y-1 text-sm">
            {parcelas.map((p) => (
              <li key={p.id} className="flex items-center gap-2.5">
                <input type="checkbox" checked={p.status === "pago"} onChange={(e) => void pagar(p, e.target.checked)} title="Marcar como pago" />
                <span className={cn("flex-1", p.status === "pago" ? "text-gray-400 line-through" : "text-gray-700")}>{p.parcela_total && p.parcela_total > 1 ? `Boleto ${p.parcela_num}/${p.parcela_total}` : "Pagamento"} · vence {dmy(p.vencimento)}</span>
                <strong className="tabular-nums text-gray-800">{brl(p.valor)}</strong>
                <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold", p.status === "pago" ? "bg-emerald-100 text-emerald-700" : p.vencimento && p.vencimento < hoje() ? "bg-red-100 text-red-700" : "bg-orange-100 text-orange-700")}>{p.status === "pago" ? `Pago ${dmy(p.pago_em)}` : p.vencimento && p.vencimento < hoje() ? "Vencido" : "A pagar"}</span>
                {p.status !== "pago" && caOk && (achados.has(p.id)
                  ? <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-semibold text-sky-700" title="Existe uma conta a pagar com este valor e vencimento no Conta Azul">✓ no Conta Azul</span>
                  : <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-700" title="Não achei no Conta Azul uma conta a pagar com este valor e vencimento. Lance lá ou confira os dados">⚠ não está no Conta Azul</span>)}
                <Anexos compraId={compraId} tipo="boleto" alvo={p.id} rotulo="Boleto" />
              </li>
            ))}
          </ul>
          <button onClick={() => void refazer()} className="text-[11px] text-gray-400 underline hover:text-gray-600">Refazer lançamento do pagamento</button>
        </>
      ) : (
        <div className="space-y-2 text-xs text-gray-500">
          <div className="flex gap-2">
            {(["avista", "parcelado"] as const).map((m) => <button key={m} onClick={() => setModo(m)} className={cn("rounded-lg border px-3 py-1.5 font-semibold", modo === m ? "border-emerald-500 bg-emerald-50 text-emerald-700" : "border-gray-200")}>{m === "avista" ? "À vista (já pago)" : "Parcelado / boletos"}</button>)}
          </div>
          {modo === "parcelado" && (
            <>
              <div className="flex flex-wrap items-end gap-3">
                <label>Parcelas<input value={n} onChange={(e) => setN(e.target.value)} inputMode="numeric" className="ml-1 w-14 rounded border border-gray-200 bg-transparent px-1.5 py-1 text-sm text-gray-800" /></label>
                <label>1º vencimento<input type="date" value={primeiro} onChange={(e) => setPrimeiro(e.target.value)} className="ml-1 rounded border border-gray-200 bg-transparent px-1.5 py-1 text-sm text-gray-800" /></label>
                <label>A cada (dias)<input value={intervalo} onChange={(e) => setIntervalo(e.target.value)} inputMode="numeric" className="ml-1 w-14 rounded border border-gray-200 bg-transparent px-1.5 py-1 text-sm text-gray-800" /></label>
              </div>
              <ul className="space-y-1">
                {edit.map((e, i) => (
                  <li key={i} className="flex items-center gap-2"><span className="w-16 text-gray-400">Boleto {i + 1}</span>
                    <input type="date" value={e.venc} onChange={(ev) => setEdit((l) => l.map((x, j) => (j === i ? { ...x, venc: ev.target.value } : x)))} className="rounded border border-gray-200 bg-transparent px-1.5 py-1 text-sm text-gray-800" />
                    <span>R$</span><input value={e.valor} onChange={(ev) => setEdit((l) => l.map((x, j) => (j === i ? { ...x, valor: ev.target.value } : x)))} inputMode="decimal" className="w-24 rounded border border-gray-200 bg-transparent px-1.5 py-1 text-right text-sm text-gray-800" />
                    <span className="inline-flex flex-wrap items-center gap-1.5">
                      {(arqsBoleto[i] ?? []).map((f, k) => <span key={k} className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-[11px] text-gray-600"><span className="max-w-[130px] truncate" title={f.name}>Boleto: {f.name}</span><button type="button" onClick={() => setArqsBoleto((m) => ({ ...m, [i]: (m[i] ?? []).filter((_, z) => z !== k) }))} className="text-gray-400 hover:text-red-500"><X className="h-3 w-3" /></button></span>)}
                      <label className="cursor-pointer text-[11px] text-emerald-700 underline hover:text-emerald-900">{(arqsBoleto[i] ?? []).length ? "+ Boleto" : "Anexar boleto"}<input type="file" multiple accept=".pdf,image/*" className="hidden" onChange={(ev) => { const fs = Array.from(ev.target.files ?? []); if (fs.length) setArqsBoleto((m) => ({ ...m, [i]: [...(m[i] ?? []), ...fs] })); ev.target.value = ""; }} /></label>
                    </span></li>
                ))}
              </ul>
              {Math.abs(somaEdit - total) > 0.01 && <p className="text-amber-600">A soma dos boletos ({brl(somaEdit)}) difere do total da compra ({brl(total)}).</p>}
            </>
          )}
          <button disabled={ocupado || total <= 0 || (modo === "parcelado" && (!edit.length || edit.some((e) => !e.venc)))} onClick={() => void salvar()} className="rounded-lg bg-[#1a6b2f] px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-40">{ocupado ? "Salvando…" : "Registrar pagamento"}</button>
          {total <= 0 && <p className="text-amber-600">Informe o valor da compra antes de registrar o pagamento.</p>}
        </div>
      )}
    </div>
  );
}

type Arq = { nome: string; path: string; tipo: "nf" | "boleto"; alvo: string };
const BUCKET = "dts-documentos";

// Notas fiscais (da compra) e boletos (de cada parcela) enviados pelo fornecedor. Ficam guardados em compras/<id>/ no armazenamento.
function Anexos({ compraId, tipo, alvo, rotulo }: { compraId: string; tipo: "nf" | "boleto"; alvo: string; rotulo: string }) {
  const [arqs, setArqs] = useState<Arq[]>([]);
  const [envio, setEnvio] = useState(false);
  const pasta = `compras/${compraId}`;
  async function carregar() {
    const { data } = await supabase.storage.from(BUCKET).list(pasta, { limit: 200 });
    const lista: Arq[] = [];
    (data ?? []).forEach((f) => { const m = f.name.match(/^(nf|boleto)__([^_]+(?:-[^_]+)*)__\d+__(.+)$/); if (m) lista.push({ tipo: m[1] as "nf" | "boleto", alvo: m[2], nome: m[3], path: `${pasta}/${f.name}` }); });
    setArqs(lista);
  }
  useEffect(() => { void carregar(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [compraId]);
  async function enviar(files: FileList | null) {
    if (!files?.length) return;
    setEnvio(true);
    for (const f of Array.from(files)) {
      const limpo = f.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9._-]+/g, "-").slice(-80);
      const { error } = await supabase.storage.from(BUCKET).upload(`${pasta}/${tipo}__${alvo}__${Date.now()}__${limpo}`, f, { contentType: f.type || undefined });
      if (error) alert("Não consegui enviar o arquivo: " + error.message);
    }
    setEnvio(false); await carregar();
  }
  async function abrir(a: Arq) {
    const { data } = await supabase.storage.from(BUCKET).createSignedUrl(a.path, 300);
    if (data?.signedUrl) window.open(data.signedUrl, "_blank");
  }
  async function apagar(a: Arq) {
    if (!confirm(`Apagar o arquivo "${a.nome}"?`)) return;
    await supabase.storage.from(BUCKET).remove([a.path]); await carregar();
  }
  const meus = arqs.filter((a) => a.tipo === tipo && a.alvo === alvo);
  return (
    <span className="inline-flex flex-wrap items-center gap-2 text-[11px]">
      {meus.map((a) => (
        <span key={a.path} className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-gray-600">
          <button onClick={() => void abrir(a)} className="max-w-[140px] truncate underline" title={a.nome}>{rotulo}: {a.nome}</button>
          <button onClick={() => void apagar(a)} className="text-gray-400 hover:text-red-500" title="Apagar"><X className="h-3 w-3" /></button>
        </span>
      ))}
      <label className="cursor-pointer text-emerald-700 underline hover:text-emerald-900">
        {envio ? "Enviando…" : meus.length ? `+ ${rotulo}` : `Anexar ${rotulo.toLowerCase()}`}
        <input type="file" multiple className="hidden" onChange={(e) => { void enviar(e.target.files); e.target.value = ""; }} />
      </label>
    </span>
  );
}
