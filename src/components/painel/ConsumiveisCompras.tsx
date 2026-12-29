import { useEffect, useMemo, useState } from "react";
import { Loader2, Plus, Pencil, Trash2, ShoppingCart, MinusCircle, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { batePalavras } from "@/lib/consumoAuto";

const brl = (v: number, casas = 2) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: casas, maximumFractionDigits: casas });
const num = (t: string) => { const n = parseFloat(String(t).replace(/\./g, "").replace(",", ".")); return Number.isFinite(n) ? n : 0; };
const txt = (n: number | null | undefined) => (n == null ? "" : String(n).replace(".", ","));
const CATS = ["Fixação (parafusos)", "Lubrificação", "Vedação", "Pintura", "Limpeza", "Outros"];

type Item = { id: string; nome: string; categoria: string; unidade_compra: string; custo_unidade: number; uso_por_porta: number; portas_media: number | null; portas_max: number | null; estoque: number; estoque_minimo: number; observacoes: string | null };
type Form = { nome: string; categoria: string; unidade_compra: string; custo: string; custoPor: string; modo: "rende" | "usa"; portas_media: string; portas_max: string; uso: string; estoque_minimo: string; observacoes: string };
const VAZIO: Form = { nome: "", categoria: CATS[0], unidade_compra: "un", custo: "", custoPor: "1", modo: "usa", portas_media: "", portas_max: "", uso: "", estoque_minimo: "", observacoes: "" };

// Materiais de uso comum (parafusos, lubrificantes...): custo, quanto cada porta consome, estoque e compras.
function Materiais({ fornecedores }: { fornecedores: string[] }) {
  const [itens, setItens] = useState<Item[] | null>(null);
  const [falta, setFalta] = useState(false);
  const [form, setForm] = useState<Form | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [compra, setCompra] = useState<Item | null>(null);
  const [cForm, setCForm] = useState({ quantidade: "", porEmb: "1", valor: "", fornecedor: "" });
  const [uso, setUso] = useState<Item | null>(null);
  const [portasUsadas, setPortasUsadas] = useState("");
  const [salvando, setSalvando] = useState(false);

  async function carregar() {
    const { data, error } = await supabase.from("logistica_consumiveis").select("*").eq("ativo", true).order("categoria").order("nome");
    if (error) { setFalta(true); setItens([]); return; }
    setItens(((data ?? []) as Item[]).map((i) => ({ ...i, custo_unidade: Number(i.custo_unidade), uso_por_porta: Number(i.uso_por_porta), estoque: Number(i.estoque), estoque_minimo: Number(i.estoque_minimo), portas_media: i.portas_media != null ? Number(i.portas_media) : null, portas_max: i.portas_max != null ? Number(i.portas_max) : null })));
  }
  useEffect(() => { void carregar(); }, []);

  const usoCalc = useMemo(() => {
    if (!form) return 0;
    return form.modo === "rende" ? (num(form.portas_media) > 0 ? 1 / num(form.portas_media) : 0) : num(form.uso);
  }, [form]);

  async function salvar() {
    if (!form || !form.nome.trim()) return;
    setSalvando(true);
    const payload = {
      nome: form.nome.trim(), categoria: form.categoria, unidade_compra: form.unidade_compra.trim() || "un", custo_unidade: Math.round((num(form.custo) / Math.max(num(form.custoPor), 1)) * 1e6) / 1e6,
      uso_por_porta: usoCalc, portas_media: form.modo === "rende" ? num(form.portas_media) || null : null, portas_max: form.modo === "rende" ? num(form.portas_max) || null : null,
      estoque_minimo: num(form.estoque_minimo), observacoes: form.observacoes.trim() || null,
    };
    const r = editId ? await supabase.from("logistica_consumiveis").update(payload).eq("id", editId) : await supabase.from("logistica_consumiveis").insert(payload);
    setSalvando(false);
    if (r.error) { alert(r.error.message); return; }
    setForm(null); setEditId(null); await carregar();
  }
  function editar(i: Item) {
    setEditId(i.id);
    setForm({ nome: i.nome, categoria: i.categoria, unidade_compra: i.unidade_compra, custo: txt(i.custo_unidade), custoPor: "1", modo: i.portas_media ? "rende" : "usa", portas_media: txt(i.portas_media), portas_max: txt(i.portas_max), uso: txt(i.uso_por_porta), estoque_minimo: txt(i.estoque_minimo), observacoes: i.observacoes ?? "" });
  }
  async function excluir(i: Item) {
    if (!confirm(`Remover "${i.nome}" da lista? As compras registradas dele também saem.`)) return;
    await supabase.from("logistica_consumiveis").delete().eq("id", i.id); await carregar();
  }
  async function registrarCompra() {
    if (!compra) return;
    const q = num(cForm.quantidade) * Math.max(num(cForm.porEmb), 1), v = num(cForm.valor);
    if (q <= 0 || v <= 0) return;
    setSalvando(true);
    const { error } = await supabase.from("logistica_consumiveis_compras").insert({ consumivel_id: compra.id, quantidade: q, valor_total: v, fornecedor: cForm.fornecedor || null });
    if (error) { setSalvando(false); alert(error.message); return; }
    await supabase.from("logistica_consumiveis").update({ custo_unidade: Math.round((v / q) * 10000) / 10000, estoque: compra.estoque + q }).eq("id", compra.id);
    setSalvando(false); setCompra(null); setCForm({ quantidade: "", porEmb: "1", valor: "", fornecedor: "" }); await carregar();
  }
  async function registrarUso() {
    if (!uso) return;
    const p = num(portasUsadas);
    if (p <= 0) return;
    const gasto = p * uso.uso_por_porta;
    await supabase.from("logistica_consumiveis").update({ estoque: Math.max(0, Math.round((uso.estoque - gasto) * 100) / 100) }).eq("id", uso.id);
    setUso(null); setPortasUsadas(""); await carregar();
  }

  if (!itens) return <div className="flex items-center gap-2 text-gray-400"><Loader2 className="h-4 w-4 animate-spin" /> Carregando…</div>;
  if (falta) return <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-700">Falta rodar o SQL 20270125_consumiveis.sql no Supabase para usar esta aba.</p>;

  const campo = "mt-1 w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-800";
  const porCat = new Map<string, Item[]>();
  itens.forEach((i) => porCat.set(i.categoria, [...(porCat.get(i.categoria) ?? []), i]));
  const custoPorPorta = (i: Item) => i.custo_unidade * i.uso_por_porta;
  const somaPorPorta = itens.reduce((t, i) => t + custoPorPorta(i), 0);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-gray-500">{itens.length} material{itens.length !== 1 ? "is" : ""} de uso comum{itens.length > 0 && <> · se usasse todos em uma porta: <strong className="text-gray-700">{brl(somaPorPorta)}</strong></>}</p>
        <button onClick={() => { setEditId(null); setForm({ ...VAZIO }); }} className="flex items-center gap-2 rounded-lg bg-[#1a6b2f] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#155824]"><Plus className="h-4 w-4" /> Novo material</button>
      </div>

      {itens.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gray-200 py-14 text-center text-sm text-gray-400">Nenhum material de uso comum cadastrado. Ex.: parafusos de dobradiça, lubrificante de manutenção.</div>
      ) : [...porCat.entries()].map(([cat, lista]) => (
        <section key={cat} className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-widest text-gray-400">{cat}</p>
          {lista.map((i) => {
            const baixo = i.estoque_minimo > 0 && i.estoque <= i.estoque_minimo;
            const pMax = i.portas_max && i.portas_max > 0 ? i.custo_unidade / i.portas_max : null;
            return (
              <div key={i.id} className="rounded-xl border border-gray-100 bg-white p-3">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-gray-900">{i.nome} <span className="font-normal text-gray-400">· {brl(i.custo_unidade, 3)} / {i.unidade_compra}</span></p>
                    <p className="text-xs text-gray-500">
                      {i.portas_media ? <>1 {i.unidade_compra} rende ~{i.portas_media} portas{i.portas_max ? ` (até ${i.portas_max})` : ""}</> : <>Usa {String(i.uso_por_porta).replace(".", ",")} {i.unidade_compra} por porta</>}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] uppercase text-gray-400">Custo por porta</p>
                    <p className="text-sm font-bold text-emerald-700">{brl(custoPorPorta(i), 3)}</p>
                    {pMax != null && <p className="text-[10px] text-gray-400">até {brl(pMax, 3)} no melhor caso</p>}
                  </div>
                  <div className="w-24 text-right">
                    <p className="text-[10px] uppercase text-gray-400">Estoque</p>
                    <p className={cn("text-sm font-bold", baixo ? "text-red-600" : "text-gray-800")}>{String(i.estoque).replace(".", ",")} {i.unidade_compra}</p>
                    {baixo && <p className="text-[10px] font-semibold text-red-500">comprar</p>}
                  </div>
                  <div className="flex items-center gap-1">
                    <button onClick={() => { setCompra(i); setCForm({ quantidade: "", porEmb: "1", valor: "", fornecedor: "" }); }} title="Registrar compra" className="rounded-lg border border-emerald-300 p-1.5 text-emerald-700 hover:bg-emerald-50"><ShoppingCart className="h-4 w-4" /></button>
                    <button onClick={() => setUso(i)} title="Dar baixa pelo uso" className="rounded-lg border border-gray-200 p-1.5 text-gray-500 hover:bg-gray-50"><MinusCircle className="h-4 w-4" /></button>
                    <button onClick={() => editar(i)} title="Editar" className="rounded p-1.5 text-gray-400 hover:text-[#1a6b2f]"><Pencil className="h-3.5 w-3.5" /></button>
                    <button onClick={() => void excluir(i)} title="Remover" className="rounded p-1.5 text-gray-400 hover:text-red-500"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                </div>
              </div>
            );
          })}
        </section>
      ))}

      {form && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-3" onClick={(e) => e.target === e.currentTarget && setForm(null)}>
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl" style={{ backgroundColor: "var(--pd-solid, #fff)" }}>
            <div className="mb-3 flex items-center justify-between"><h3 className="font-semibold text-gray-900">{editId ? "Editar material" : "Novo material de uso comum"}</h3><button onClick={() => setForm(null)}><X className="h-5 w-5 text-gray-400" /></button></div>
            <div className="space-y-3 text-xs text-gray-500">
              <label className="block">Nome<input className={campo} value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} placeholder="Ex.: Parafuso de dobradiça 4,5x40" /></label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">Categoria<select className={campo} value={form.categoria} onChange={(e) => setForm({ ...form, categoria: e.target.value })}>{CATS.map((c) => <option key={c}>{c}</option>)}</select></label>
                <label className="block">Como compra (unidade)<input className={campo} value={form.unidade_compra} onChange={(e) => setForm({ ...form, unidade_compra: e.target.value })} placeholder="un, frasco, caixa…" /></label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">Preço pago (R$)<input className={campo} inputMode="decimal" value={form.custo} onChange={(e) => setForm({ ...form, custo: e.target.value })} placeholder="Ex.: 236,99" /></label>
                <label className="block">Esse preço vale por quantas {form.unidade_compra || "un"}?<input className={campo} inputMode="decimal" value={form.custoPor} onChange={(e) => setForm({ ...form, custoPor: e.target.value })} placeholder="Ex.: 1000 (caixa com 1000)" /></label>
              </div>
              <p className="-mt-1 text-[11px] text-gray-400">Custo de 1 {form.unidade_compra || "un"}: <strong className="text-gray-600">{brl(num(form.custo) / Math.max(num(form.custoPor), 1), 4)}</strong>. Ex.: caixa de 1000 parafusos a R$ 236,99 → preço 236,99 por 1000.</p>
              <div>
                <p className="mb-1">Como é consumido</p>
                <div className="flex gap-2">
                  {([["usa", "Usa N por porta (ex.: parafusos)"], ["rende", "1 unidade rende X portas (ex.: lubrificante)"]] as const).map(([m, r]) => <button key={m} type="button" onClick={() => setForm({ ...form, modo: m })} className={cn("flex-1 rounded-lg border px-2 py-2 text-left font-semibold", form.modo === m ? "border-emerald-500 bg-emerald-50 text-emerald-700" : "border-gray-200")}>{r}</button>)}
                </div>
              </div>
              {form.modo === "usa" ? (
                <label className="block">Unidades usadas por porta<input className={campo} inputMode="decimal" value={form.uso} onChange={(e) => setForm({ ...form, uso: e.target.value })} placeholder="Ex.: 6" /></label>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <label className="block">Rende, em média (portas)<input className={campo} inputMode="decimal" value={form.portas_media} onChange={(e) => setForm({ ...form, portas_media: e.target.value })} placeholder="Ex.: 20" /></label>
                  <label className="block">Rende, no máximo (portas)<input className={campo} inputMode="decimal" value={form.portas_max} onChange={(e) => setForm({ ...form, portas_max: e.target.value })} placeholder="Ex.: 40" /></label>
                </div>
              )}
              <label className="block">Avisar quando o estoque chegar a<input className={campo} inputMode="decimal" value={form.estoque_minimo} onChange={(e) => setForm({ ...form, estoque_minimo: e.target.value })} placeholder="0 = não avisar" /></label>
              <label className="block">Observações<input className={campo} value={form.observacoes} onChange={(e) => setForm({ ...form, observacoes: e.target.value })} /></label>
              <p className="rounded-lg bg-emerald-50 px-3 py-2 text-emerald-800">Custo por porta: <strong>{brl((num(form.custo) / Math.max(num(form.custoPor), 1)) * usoCalc, 3)}</strong>{form.modo === "rende" && num(form.portas_max) > 0 && <> · até <strong>{brl(num(form.custo) / Math.max(num(form.custoPor), 1) / num(form.portas_max), 3)}</strong> no melhor caso</>}</p>
            </div>
            <div className="mt-4 flex justify-end gap-2"><button onClick={() => setForm(null)} className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600">Cancelar</button><button disabled={salvando || !form.nome.trim()} onClick={() => void salvar()} className="rounded-lg bg-[#1a6b2f] px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">Salvar</button></div>
          </div>
        </div>
      )}

      {compra && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-3" onClick={(e) => e.target === e.currentTarget && setCompra(null)}>
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl" style={{ backgroundColor: "var(--pd-solid, #fff)" }}>
            <div className="mb-3 flex items-center justify-between"><h3 className="font-semibold text-gray-900">Registrar compra · {compra.nome}</h3><button onClick={() => setCompra(null)}><X className="h-5 w-5 text-gray-400" /></button></div>
            <div className="space-y-3 text-xs text-gray-500">
              <div className="grid grid-cols-2 gap-3">
                <label className="block">Quantas embalagens/caixas comprou?<input className={campo} inputMode="decimal" value={cForm.quantidade} onChange={(e) => setCForm({ ...cForm, quantidade: e.target.value })} placeholder="Ex.: 1" /></label>
                <label className="block">Quantas {compra.unidade_compra} em cada?<input className={campo} inputMode="decimal" value={cForm.porEmb} onChange={(e) => setCForm({ ...cForm, porEmb: e.target.value })} placeholder="Ex.: 1000" /></label>
              </div>
              <label className="block">Valor total pago (R$)<input className={campo} inputMode="decimal" value={cForm.valor} onChange={(e) => setCForm({ ...cForm, valor: e.target.value })} /></label>
              <label className="block">Fornecedor<select className={campo} value={cForm.fornecedor} onChange={(e) => setCForm({ ...cForm, fornecedor: e.target.value })}><option value="">—</option>{fornecedores.map((f) => <option key={f}>{f}</option>)}</select></label>
              {num(cForm.quantidade) > 0 && num(cForm.valor) > 0 && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-emerald-800">Entram no estoque: <strong>{(num(cForm.quantidade) * Math.max(num(cForm.porEmb), 1))} {compra.unidade_compra}</strong> · custo de 1 {compra.unidade_compra}: <strong>{brl(num(cForm.valor) / (num(cForm.quantidade) * Math.max(num(cForm.porEmb), 1)), 4)}</strong></p>}
            </div>
            <div className="mt-4 flex justify-end gap-2"><button onClick={() => setCompra(null)} className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600">Cancelar</button><button disabled={salvando || num(cForm.quantidade) <= 0 || num(cForm.valor) <= 0} onClick={() => void registrarCompra()} className="rounded-lg bg-[#1a6b2f] px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">Registrar</button></div>
          </div>
        </div>
      )}

      {uso && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-3" onClick={(e) => e.target === e.currentTarget && setUso(null)}>
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl" style={{ backgroundColor: "var(--pd-solid, #fff)" }}>
            <div className="mb-3 flex items-center justify-between"><h3 className="font-semibold text-gray-900">Dar baixa · {uso.nome}</h3><button onClick={() => setUso(null)}><X className="h-5 w-5 text-gray-400" /></button></div>
            <label className="block text-xs text-gray-500">Quantas portas foram atendidas?<input className={campo} inputMode="decimal" value={portasUsadas} onChange={(e) => setPortasUsadas(e.target.value)} /></label>
            {num(portasUsadas) > 0 && <p className="mt-2 rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-600">Baixa de {String(Math.round(num(portasUsadas) * uso.uso_por_porta * 100) / 100).replace(".", ",")} {uso.unidade_compra} · custo {brl(num(portasUsadas) * custoPorPorta(uso))}</p>}
            <div className="mt-4 flex justify-end gap-2"><button onClick={() => setUso(null)} className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600">Cancelar</button><button disabled={num(portasUsadas) <= 0} onClick={() => void registrarUso()} className="rounded-lg bg-[#1a6b2f] px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">Dar baixa</button></div>
          </div>
        </div>
      )}
    </div>
  );
}

type Regra = { id: string; nome: string; palavras: string; aplica_em: "servico" | "material" | "ambos"; itens: { id: string; consumivel_id: string; quantidade: number }[] };
type Cons = { id: string; nome: string; unidade_compra: string; custo_unidade: number };

// O que cada serviço (ou material) do pedido leva de materiais de uso comum. O custo entra sozinho no pedido.
function Regras() {
  const [regras, setRegras] = useState<Regra[] | null>(null);
  const [cons, setCons] = useState<Cons[]>([]);
  const [falta, setFalta] = useState(false);
  const [aberta, setAberta] = useState<string | null>(null);
  const [teste, setTeste] = useState("");

  async function carregar() {
    const [r, i, c] = await Promise.all([
      supabase.from("logistica_consumo_regras").select("*").eq("ativo", true).order("nome"),
      supabase.from("logistica_consumo_regra_itens").select("*"),
      supabase.from("logistica_consumiveis").select("id,nome,unidade_compra,custo_unidade").eq("ativo", true).order("nome"),
    ]);
    if (r.error || i.error) { setFalta(true); setRegras([]); return; }
    setCons(((c.data ?? []) as Cons[]).map((x) => ({ ...x, custo_unidade: Number(x.custo_unidade) })));
    const itens = (i.data ?? []) as { id: string; regra_id: string; consumivel_id: string; quantidade: number }[];
    setRegras(((r.data ?? []) as Omit<Regra, "itens">[]).map((x) => ({ ...x, itens: itens.filter((y) => y.regra_id === x.id).map((y) => ({ id: y.id, consumivel_id: y.consumivel_id, quantidade: Number(y.quantidade) })) })));
  }
  useEffect(() => { void carregar(); }, []);

  async function nova() {
    const nome = prompt("Nome do serviço ou material (ex.: Troca de dobradiça):"); if (!nome?.trim()) return;
    const palavras = prompt("Palavras que aparecem no orçamento/plano para identificar, separadas por vírgula (ex.: dobradiça, dobradica):", nome.trim().toLowerCase()); if (palavras == null) return;
    const { data, error } = await supabase.from("logistica_consumo_regras").insert({ nome: nome.trim(), palavras: palavras.trim() }).select().single();
    if (error) { alert(error.message); return; }
    await carregar(); setAberta(data.id);
  }
  async function campoRegra(id: string, patch: Partial<Pick<Regra, "nome" | "palavras" | "aplica_em">>) {
    await supabase.from("logistica_consumo_regras").update(patch).eq("id", id);
    setRegras((l) => (l ?? []).map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }
  async function apagar(r: Regra) { if (!confirm(`Apagar a regra "${r.nome}"?`)) return; await supabase.from("logistica_consumo_regras").delete().eq("id", r.id); await carregar(); }
  async function addItem(r: Regra, consumivel_id: string) {
    if (!consumivel_id) return;
    const { error } = await supabase.from("logistica_consumo_regra_itens").insert({ regra_id: r.id, consumivel_id, quantidade: 1 });
    if (error) { alert(error.message); return; } await carregar();
  }
  async function qtdItem(id: string, v: string) { const q = num(v); if (q <= 0) return; await supabase.from("logistica_consumo_regra_itens").update({ quantidade: q }).eq("id", id); await carregar(); }
  async function delItem(id: string) { await supabase.from("logistica_consumo_regra_itens").delete().eq("id", id); await carregar(); }

  if (!regras) return <div className="flex items-center gap-2 text-gray-400"><Loader2 className="h-4 w-4 animate-spin" /> Carregando…</div>;
  if (falta) return <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-700">Falta rodar o SQL 20270126_consumo_regras.sql no Supabase (depois do 20270125_consumiveis.sql).</p>;
  const campo = "rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-sm text-gray-800";
  const custoRegra = (r: Regra) => r.itens.reduce((t, it) => t + it.quantidade * (cons.find((c) => c.id === it.consumivel_id)?.custo_unidade ?? 0), 0);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-gray-500">Defina o que cada serviço ou material leva de materiais de uso comum. O sistema reconhece pelo texto do orçamento/plano e soma o custo em cada pedido.</p>
        <button onClick={() => void nova()} className="flex shrink-0 items-center gap-2 rounded-lg bg-[#1a6b2f] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#155824]"><Plus className="h-4 w-4" /> Nova regra</button>
      </div>
      <div className="flex items-center gap-2 text-xs text-gray-500">Testar um texto:<input value={teste} onChange={(e) => setTeste(e.target.value)} placeholder="Ex.: Troca de dobradiça com mola" className={cn(campo, "flex-1")} />
        {teste.trim() && <span className="font-semibold text-emerald-700">{regras.filter((r) => batePalavras(teste, r.palavras)).map((r) => r.nome).join(", ") || "nenhuma regra reconhece"}</span>}</div>
      {regras.length === 0 && <div className="rounded-xl border border-dashed border-gray-200 py-12 text-center text-sm text-gray-400">Nenhuma regra ainda. Ex.: "Troca de dobradiça" leva 6 parafusos por dobradiça; "Manutenção" leva lubrificante.</div>}
      {regras.map((r) => {
        const ab = aberta === r.id;
        return (
          <div key={r.id} className="rounded-xl border border-gray-100 bg-white">
            <div className="flex cursor-pointer items-center gap-3 px-3 py-2.5" onClick={() => setAberta(ab ? null : r.id)}>
              <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-gray-900">{r.nome}</p><p className="truncate text-xs text-gray-500">Reconhece: {r.palavras || "—"} · {r.itens.length} material(is)</p></div>
              <div className="text-right"><p className="text-[10px] uppercase text-gray-400">Custo por unidade</p><p className="text-sm font-bold text-emerald-700">{brl(custoRegra(r), 3)}</p></div>
              <button onClick={(e) => { e.stopPropagation(); void apagar(r); }} className="rounded p-1.5 text-gray-400 hover:text-red-500"><Trash2 className="h-3.5 w-3.5" /></button>
            </div>
            {ab && (
              <div className="space-y-3 border-t border-gray-100 px-3 py-3 text-xs text-gray-500">
                <div className="grid gap-3 sm:grid-cols-3">
                  <label>Nome<input className={cn(campo, "mt-1 w-full")} defaultValue={r.nome} onBlur={(e) => e.target.value.trim() && e.target.value !== r.nome && void campoRegra(r.id, { nome: e.target.value.trim() })} /></label>
                  <label className="sm:col-span-1">Palavras (vírgula)<input className={cn(campo, "mt-1 w-full")} defaultValue={r.palavras} onBlur={(e) => e.target.value !== r.palavras && void campoRegra(r.id, { palavras: e.target.value })} /></label>
                  <label>Vale para<select className={cn(campo, "mt-1 w-full")} value={r.aplica_em} onChange={(e) => void campoRegra(r.id, { aplica_em: e.target.value as Regra["aplica_em"] })}><option value="servico">Serviço (mão de obra)</option><option value="material">Material fornecido</option><option value="ambos">Os dois</option></select></label>
                </div>
                <ul className="space-y-1.5">
                  {r.itens.map((it) => { const c = cons.find((x) => x.id === it.consumivel_id); return (
                    <li key={it.id} className="flex items-center gap-2"><span className="flex-1 truncate text-sm text-gray-800">{c?.nome ?? "(material removido)"}</span>
                      <input key={it.quantidade} defaultValue={txt(it.quantidade)} inputMode="decimal" onBlur={(e) => void qtdItem(it.id, e.target.value)} className={cn(campo, "w-20 text-right")} /><span>{c?.unidade_compra} por unidade</span>
                      <strong className="w-24 text-right tabular-nums text-gray-700">{brl(it.quantidade * (c?.custo_unidade ?? 0), 3)}</strong>
                      <button onClick={() => void delItem(it.id)} className="text-gray-400 hover:text-red-500"><X className="h-3.5 w-3.5" /></button></li>); })}
                </ul>
                <select className={campo} value="" onChange={(e) => void addItem(r, e.target.value)}><option value="">+ Adicionar material de uso comum…</option>{cons.filter((c) => !r.itens.some((it) => it.consumivel_id === c.id)).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select>
                <p>"Por unidade" = por unidade do serviço no plano (ex.: 1 dobradiça trocada, 1 porta com manutenção). Para um lubrificante que rende 20 portas, use 0,05 (1 ÷ 20); o cadastro do material mostra esse número em "Usa … por porta".</p>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function ConsumiveisCompras({ fornecedores }: { fornecedores: string[] }) {
  const [vista, setVista] = useState<"materiais" | "regras">("materiais");
  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        {([["materiais", "Materiais e estoque"], ["regras", "O que cada serviço leva"]] as const).map(([k, r]) => <button key={k} onClick={() => setVista(k)} className={cn("rounded-full border px-4 py-1.5 text-sm font-medium", vista === k ? "border-[#1a6b2f] bg-[#1a6b2f] text-white" : "border-gray-200 bg-white text-gray-600")}>{r}</button>)}
      </div>
      {vista === "materiais" ? <Materiais fornecedores={fornecedores} /> : <Regras />}
    </div>
  );
}
