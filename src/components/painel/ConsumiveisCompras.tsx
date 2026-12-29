import { useEffect, useMemo, useState } from "react";
import { Loader2, Plus, Pencil, Trash2, ShoppingCart, MinusCircle, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

const brl = (v: number, casas = 2) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: casas, maximumFractionDigits: casas });
const num = (t: string) => { const n = parseFloat(String(t).replace(/\./g, "").replace(",", ".")); return Number.isFinite(n) ? n : 0; };
const txt = (n: number | null | undefined) => (n == null ? "" : String(n).replace(".", ","));
const CATS = ["Fixação (parafusos)", "Lubrificação", "Vedação", "Pintura", "Limpeza", "Outros"];

type Item = { id: string; nome: string; categoria: string; unidade_compra: string; custo_unidade: number; uso_por_porta: number; portas_media: number | null; portas_max: number | null; estoque: number; estoque_minimo: number; observacoes: string | null };
type Form = { nome: string; categoria: string; unidade_compra: string; custo: string; modo: "rende" | "usa"; portas_media: string; portas_max: string; uso: string; estoque_minimo: string; observacoes: string };
const VAZIO: Form = { nome: "", categoria: CATS[0], unidade_compra: "un", custo: "", modo: "usa", portas_media: "", portas_max: "", uso: "", estoque_minimo: "", observacoes: "" };

// Materiais de uso comum (parafusos, lubrificantes...): custo, quanto cada porta consome, estoque e compras.
export function ConsumiveisCompras({ fornecedores }: { fornecedores: string[] }) {
  const [itens, setItens] = useState<Item[] | null>(null);
  const [falta, setFalta] = useState(false);
  const [form, setForm] = useState<Form | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [compra, setCompra] = useState<Item | null>(null);
  const [cForm, setCForm] = useState({ quantidade: "", valor: "", fornecedor: "" });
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
      nome: form.nome.trim(), categoria: form.categoria, unidade_compra: form.unidade_compra.trim() || "un", custo_unidade: num(form.custo),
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
    setForm({ nome: i.nome, categoria: i.categoria, unidade_compra: i.unidade_compra, custo: txt(i.custo_unidade), modo: i.portas_media ? "rende" : "usa", portas_media: txt(i.portas_media), portas_max: txt(i.portas_max), uso: txt(i.uso_por_porta), estoque_minimo: txt(i.estoque_minimo), observacoes: i.observacoes ?? "" });
  }
  async function excluir(i: Item) {
    if (!confirm(`Remover "${i.nome}" da lista? As compras registradas dele também saem.`)) return;
    await supabase.from("logistica_consumiveis").delete().eq("id", i.id); await carregar();
  }
  async function registrarCompra() {
    if (!compra) return;
    const q = num(cForm.quantidade), v = num(cForm.valor);
    if (q <= 0 || v <= 0) return;
    setSalvando(true);
    const { error } = await supabase.from("logistica_consumiveis_compras").insert({ consumivel_id: compra.id, quantidade: q, valor_total: v, fornecedor: cForm.fornecedor || null });
    if (error) { setSalvando(false); alert(error.message); return; }
    await supabase.from("logistica_consumiveis").update({ custo_unidade: Math.round((v / q) * 10000) / 10000, estoque: compra.estoque + q }).eq("id", compra.id);
    setSalvando(false); setCompra(null); setCForm({ quantidade: "", valor: "", fornecedor: "" }); await carregar();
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
                    <p className="truncate text-sm font-semibold text-gray-900">{i.nome} <span className="font-normal text-gray-400">· {brl(i.custo_unidade)} / {i.unidade_compra}</span></p>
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
                    <button onClick={() => { setCompra(i); setCForm({ quantidade: "", valor: "", fornecedor: "" }); }} title="Registrar compra" className="rounded-lg border border-emerald-300 p-1.5 text-emerald-700 hover:bg-emerald-50"><ShoppingCart className="h-4 w-4" /></button>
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
              <label className="block">Custo de 1 {form.unidade_compra || "unidade"} (R$)<input className={campo} inputMode="decimal" value={form.custo} onChange={(e) => setForm({ ...form, custo: e.target.value })} placeholder="0,00" /></label>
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
              <p className="rounded-lg bg-emerald-50 px-3 py-2 text-emerald-800">Custo por porta: <strong>{brl(num(form.custo) * usoCalc, 3)}</strong>{form.modo === "rende" && num(form.portas_max) > 0 && <> · até <strong>{brl(num(form.custo) / num(form.portas_max), 3)}</strong> no melhor caso</>}</p>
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
              <label className="block">Quantidade comprada ({compra.unidade_compra})<input className={campo} inputMode="decimal" value={cForm.quantidade} onChange={(e) => setCForm({ ...cForm, quantidade: e.target.value })} /></label>
              <label className="block">Valor total pago (R$)<input className={campo} inputMode="decimal" value={cForm.valor} onChange={(e) => setCForm({ ...cForm, valor: e.target.value })} /></label>
              <label className="block">Fornecedor<select className={campo} value={cForm.fornecedor} onChange={(e) => setCForm({ ...cForm, fornecedor: e.target.value })}><option value="">—</option>{fornecedores.map((f) => <option key={f}>{f}</option>)}</select></label>
              {num(cForm.quantidade) > 0 && num(cForm.valor) > 0 && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-emerald-800">Custo de 1 {compra.unidade_compra}: <strong>{brl(num(cForm.valor) / num(cForm.quantidade), 3)}</strong> · entra no estoque: {cForm.quantidade}</p>}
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
