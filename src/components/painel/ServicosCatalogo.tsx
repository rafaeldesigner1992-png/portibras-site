import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, Pencil, Plus, Trash2, X } from "lucide-react";
import { supabase } from "@/lib/supabase";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const num = (t: string) => { const n = parseFloat(String(t).replace(/\./g, "").replace(",", ".")); return Number.isFinite(n) ? n : 0; };
const txt = (n: number | null | undefined) => (n == null ? "" : String(n).replace(".", ","));

type Sup = { id: string; nome: string; codigo: string | null; categoria: string | null; unidade: string; custo_unitario: number; mo_unitario: number | null; tempo_instalacao_min: number; tipo?: string | null };
type Cons = { id: string; nome: string; unidade_compra: string; custo_unidade: number; uso_por_porta: number };
type Lig = { id: string; servico_id: string; material_id: string | null; consumivel_id: string | null; quantidade: number };
// ref: "p:<id>" produto do catálogo · "c:<id>" material de uso comum
type FormL = { ref: string; quantidade: string };
type Form = { nome: string; codigo: string; unidade: string; mo: string; tempo: string; materiais: FormL[] };
const VAZIO: Form = { nome: "", codigo: "", unidade: "un", mo: "", tempo: "", materiais: [] };

// Serviços do catálogo: mão de obra + materiais usados na execução (ligados aos produtos já cadastrados).
export function ServicosCatalogo() {
  const [carregando, setCarregando] = useState(true);
  const [falta, setFalta] = useState(false);
  const [todos, setTodos] = useState<Sup[]>([]);
  const [ligs, setLigs] = useState<Lig[]>([]);
  const [cons, setCons] = useState<Cons[]>([]);
  const [form, setForm] = useState<Form | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(async () => {
    const [a, b, c] = await Promise.all([
      supabase.from("logistica_suprimentos").select("id,nome,codigo,categoria,unidade,custo_unitario,mo_unitario,tempo_instalacao_min,tipo").order("nome"),
      supabase.from("logistica_servico_materiais").select("id,servico_id,material_id,consumivel_id,quantidade"),
      supabase.from("logistica_consumiveis").select("id,nome,unidade_compra,custo_unidade,uso_por_porta").eq("ativo", true).order("nome"),
    ]);
    if (a.error || b.error) { setFalta(true); setCarregando(false); return; }
    setCons(((c.data ?? []) as Cons[]).map((x) => ({ ...x, custo_unidade: Number(x.custo_unidade) || 0, uso_por_porta: Number(x.uso_por_porta) || 0 })));
    setTodos(((a.data ?? []) as Sup[]).map((s) => ({ ...s, custo_unitario: Number(s.custo_unitario) || 0, mo_unitario: s.mo_unitario != null ? Number(s.mo_unitario) : null })));
    setLigs(((b.data ?? []) as Lig[]).map((l) => ({ ...l, quantidade: Number(l.quantidade) || 0 })));
    setCarregando(false);
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  const servicos = useMemo(() => todos.filter((s) => s.tipo === "servico"), [todos]);
  const produtos = useMemo(() => todos.filter((s) => s.tipo !== "servico"), [todos]);
  const matDe = useCallback((sid: string) => ligs.filter((l) => l.servico_id === sid).map((l) => {
    const p = l.material_id ? todos.find((t) => t.id === l.material_id) : null; const c = l.consumivel_id ? cons.find((t) => t.id === l.consumivel_id) : null;
    return { ...l, nome: p?.nome ?? c?.nome ?? null, custo: p?.custo_unitario ?? c?.custo_unidade ?? 0, comum: !!l.consumivel_id };
  }), [ligs, todos, cons]);
  const custoMat = (sid: string) => matDe(sid).reduce((t, l) => t + l.quantidade * l.custo, 0);
  const custoRef = (ref: string) => (ref.startsWith("p:") ? produtos.find((x) => x.id === ref.slice(2))?.custo_unitario : cons.find((x) => x.id === ref.slice(2))?.custo_unidade) ?? 0;

  function editar(s: Sup) {
    setEditId(s.id);
    setForm({ nome: s.nome, codigo: s.codigo ?? "", unidade: s.unidade, mo: txt(s.mo_unitario), tempo: txt(s.tempo_instalacao_min || null), materiais: matDe(s.id).map((l) => ({ ref: l.consumivel_id ? "c:" + l.consumivel_id : "p:" + l.material_id, quantidade: txt(l.quantidade) })) });
  }
  const custoForm = form ? form.materiais.reduce((t, l) => t + num(l.quantidade) * custoRef(l.ref), 0) : 0;

  async function salvar() {
    if (!form || !form.nome.trim()) return;
    setSalvando(true);
    const payload = { nome: form.nome.trim(), codigo: form.codigo.trim() || null, categoria: "Serviços", unidade: form.unidade || "un", tipo: "servico", custo_unitario: Math.round(custoForm * 100) / 100, mo_unitario: form.mo ? num(form.mo) : null, tempo_instalacao_min: Math.round(num(form.tempo)) };
    let id = editId;
    if (editId) { const r = await supabase.from("logistica_suprimentos").update(payload).eq("id", editId); if (r.error) { setSalvando(false); alert(r.error.message); return; } }
    else { const r = await supabase.from("logistica_suprimentos").insert(payload).select("id").single(); if (r.error || !r.data) { setSalvando(false); alert(r.error?.message ?? "Erro"); return; } id = r.data.id as string; }
    await supabase.from("logistica_servico_materiais").delete().eq("servico_id", id!);
    const linhas = form.materiais.filter((l) => l.ref && num(l.quantidade) > 0);
    if (linhas.length) {
      const m = new Map<string, number>(); linhas.forEach((l) => m.set(l.ref, (m.get(l.ref) ?? 0) + num(l.quantidade)));
      const r = await supabase.from("logistica_servico_materiais").insert([...m.entries()].map(([ref, quantidade]) => ({ servico_id: id, material_id: ref.startsWith("p:") ? ref.slice(2) : null, consumivel_id: ref.startsWith("c:") ? ref.slice(2) : null, quantidade })));
      if (r.error) alert("O serviço foi salvo, mas os materiais não: " + r.error.message + (/consumivel_id/i.test(r.error.message) ? "\n\nRode o SQL 20270128_servico_consumiveis.sql no Supabase." : ""));
    }
    setSalvando(false); setForm(null); setEditId(null); await carregar();
  }
  async function excluir(s: Sup) {
    if (!confirm(`Remover o serviço "${s.nome}" do catálogo?\nPedidos que já usaram esse serviço mantêm os custos lançados.`)) return;
    await supabase.from("logistica_suprimentos").delete().eq("id", s.id); await carregar();
  }

  if (carregando) return <div className="flex items-center gap-2 py-10 text-sm text-gray-400"><Loader2 className="h-4 w-4 animate-spin" /> Carregando…</div>;
  if (falta) return <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-700">Falta rodar o SQL <b>20270127_servicos_catalogo.sql</b> no Supabase para usar os serviços.</p>;
  const campo = "w-full rounded-lg border border-gray-300 px-3.5 py-2.5 text-sm outline-none focus:border-[#1a6b2f] bg-white";
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-gray-500">Cada serviço tem a <b>mão de obra</b> e os <b>materiais</b> gastos para executá-lo. No card do pedido, ao lançar o serviço, esses custos entram sozinhos.</p>
        <button onClick={() => { setEditId(null); setForm({ ...VAZIO }); }} className="flex shrink-0 items-center gap-2 rounded-lg bg-[#1a6b2f] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#155824]"><Plus className="h-4 w-4" /> Novo serviço</button>
      </div>
      {servicos.length === 0 ? <div className="rounded-xl border border-dashed border-gray-200 py-12 text-center text-sm text-gray-400">Nenhum serviço cadastrado. Ex.: Troca de dobradiça, Instalação de fechadura, Pintura de porta.</div> : (
        <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-gray-100 bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500"><th className="px-4 py-3">Serviço</th><th className="px-4 py-3">Materiais</th><th className="px-4 py-3">Mão de obra</th><th className="px-4 py-3">Custo total</th><th className="w-20" /></tr></thead>
            <tbody className="divide-y divide-gray-50">{servicos.map((s) => {
              const ms = matDe(s.id); const cm = custoMat(s.id); const mo = s.mo_unitario ?? 0;
              return (
                <tr key={s.id} className="align-top hover:bg-gray-50/60">
                  <td className="px-4 py-3"><p className="font-medium text-gray-900">{s.nome}</p><p className="text-xs text-gray-400">por {s.unidade}{s.tempo_instalacao_min > 0 && ` · ${s.tempo_instalacao_min} min`}{s.codigo && ` · ${s.codigo}`}</p></td>
                  <td className="px-4 py-3 text-xs text-gray-600">{ms.length === 0 ? <span className="text-gray-300">—</span> : <><p className="font-semibold text-gray-800">{brl(cm)}</p>{ms.map((l) => <p key={l.id}>{String(l.quantidade).replace(".", ",")}× {l.nome ?? "material removido"}{l.comum && <span className="text-gray-400"> (uso comum)</span>} · {brl(l.quantidade * l.custo)}</p>)}</>}</td>
                  <td className="px-4 py-3 font-semibold text-gray-800">{brl(mo)}</td>
                  <td className="px-4 py-3 font-bold text-emerald-700">{brl(cm + mo)}</td>
                  <td className="px-4 py-3"><div className="flex justify-end gap-1"><button onClick={() => editar(s)} className="rounded p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700"><Pencil className="h-3.5 w-3.5" /></button><button onClick={() => void excluir(s)} className="rounded p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="h-3.5 w-3.5" /></button></div></td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      )}
      {form && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={(e) => e.target === e.currentTarget && setForm(null)}>
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-semibold text-gray-900">{editId ? "Editar serviço" : "Novo serviço"}</h2><button onClick={() => setForm(null)}><X className="h-5 w-5 text-gray-400" /></button></div>
            <div className="space-y-3 text-sm text-gray-700">
              <label className="block">Nome do serviço *<input className={campo} value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} placeholder="Ex.: Troca de dobradiça" /></label>
              <div className="grid grid-cols-3 gap-3">
                <label className="block">Cobrado por<select className={campo} value={form.unidade} onChange={(e) => setForm({ ...form, unidade: e.target.value })}>{["un", "porta", "m", "m²", "visita", "dia", "h"].map((u) => <option key={u}>{u}</option>)}</select></label>
                <label className="block">Mão de obra (R$)<input className={campo} inputMode="decimal" value={form.mo} onChange={(e) => setForm({ ...form, mo: e.target.value })} placeholder="0,00" /></label>
                <label className="block">Tempo (min)<input className={campo} inputMode="decimal" value={form.tempo} onChange={(e) => setForm({ ...form, tempo: e.target.value })} placeholder="0" /></label>
              </div>
              <label className="block">Código / Ref.<input className={campo} value={form.codigo} onChange={(e) => setForm({ ...form, codigo: e.target.value })} /></label>
              <div>
                <p className="mb-1 font-medium">Materiais gastos em 1 {form.unidade}</p>
                {form.materiais.length === 0 && <p className="mb-2 text-xs text-gray-400">Nenhum material. Adicione produtos do catálogo e materiais de uso comum (lubrificante, parafusos…) que o serviço consome.</p>}
                {form.materiais.map((l, i) => (
                  <div key={i} className="mb-2 flex items-center gap-2">
                    <select className={campo} value={l.ref} onChange={(e) => {
                      const ref = e.target.value; const c = ref.startsWith("c:") ? cons.find((x) => x.id === ref.slice(2)) : null;
                      setForm({ ...form, materiais: form.materiais.map((x, j) => j === i ? { ref, quantidade: c && c.uso_por_porta > 0 ? txt(Math.round(c.uso_por_porta * 1000) / 1000) : x.quantidade } : x) });
                    }}>
                      <option value="">Escolha o material…</option>
                      <optgroup label="Produtos do catálogo">{produtos.map((x) => <option key={x.id} value={"p:" + x.id}>{x.nome} · {brl(x.custo_unitario)}/{x.unidade}</option>)}</optgroup>
                      <optgroup label="Materiais de uso comum (Compras)">{cons.map((x) => <option key={x.id} value={"c:" + x.id}>{x.nome} · {brl(x.custo_unidade)}/{x.unidade_compra}</option>)}</optgroup>
                    </select>
                    <input className={campo + " !w-20 text-right"} inputMode="decimal" value={l.quantidade} onChange={(e) => setForm({ ...form, materiais: form.materiais.map((x, j) => j === i ? { ...x, quantidade: e.target.value } : x) })} placeholder="Qtd" />
                    <span className="w-20 shrink-0 text-right text-xs tabular-nums text-gray-500">{l.ref ? brl(num(l.quantidade) * custoRef(l.ref)) : ""}</span>
                    <button onClick={() => setForm({ ...form, materiais: form.materiais.filter((_, j) => j !== i) })} className="text-gray-400 hover:text-red-500"><Trash2 className="h-4 w-4" /></button>
                  </div>
                ))}
                <button onClick={() => setForm({ ...form, materiais: [...form.materiais, { ref: "", quantidade: "1" }] })} className="text-xs font-semibold text-[#1a6b2f] hover:underline">+ Adicionar material</button>
              </div>
              <p className="rounded-lg bg-emerald-50 px-3 py-2 text-emerald-800">Custo de 1 {form.unidade}: materiais <b>{brl(custoForm)}</b> + mão de obra <b>{brl(num(form.mo))}</b> = <b>{brl(custoForm + num(form.mo))}</b></p>
            </div>
            <div className="mt-5 flex justify-end gap-2"><button onClick={() => setForm(null)} className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600">Cancelar</button><button disabled={salvando || !form.nome.trim()} onClick={() => void salvar()} className="rounded-lg bg-[#1a6b2f] px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">{salvando ? "Salvando…" : "Salvar serviço"}</button></div>
          </div>
        </div>
      )}
    </div>
  );
}

type CustoLote = { id: string; descricao: string; valor: number; quantidade: number; categoria: string; servico_lote?: string | null };

// No card do pedido (aba Custos): escolhe um serviço do catálogo e lança de uma vez a mão de obra + os materiais dele.
export function LancarServicoNoPedido({ pedidoId, custos, onMudou }: { pedidoId: string; custos: CustoLote[]; onMudou: () => void | Promise<void> }) {
  const [servicos, setServicos] = useState<Sup[]>([]);
  const [mats, setMats] = useState<Record<string, { nome: string; custo: number; unidade: string; quantidade: number }[]>>({});
  const [sel, setSel] = useState("");
  const [qtd, setQtd] = useState("1");
  const [salvando, setSalvando] = useState(false);
  const [semSql, setSemSql] = useState(false);

  useEffect(() => {
    void (async () => {
      const [a, b] = await Promise.all([
        supabase.from("logistica_suprimentos").select("id,nome,codigo,categoria,unidade,custo_unitario,mo_unitario,tempo_instalacao_min,tipo").eq("tipo", "servico").order("nome"),
        supabase.from("logistica_servico_materiais").select("servico_id,quantidade,material:material_id(nome,custo_unitario,unidade),consumivel:consumivel_id(nome,custo_unidade,unidade_compra)"),
      ]);
      if (a.error || b.error) { setSemSql(true); return; }
      setServicos(((a.data ?? []) as Sup[]).map((s) => ({ ...s, custo_unitario: Number(s.custo_unitario) || 0, mo_unitario: s.mo_unitario != null ? Number(s.mo_unitario) : null })));
      const m: typeof mats = {};
      for (const l of (b.data ?? []) as unknown as { servico_id: string; quantidade: number; material: { nome: string; custo_unitario: number; unidade: string } | { nome: string; custo_unitario: number; unidade: string }[] | null; consumivel: { nome: string; custo_unidade: number; unidade_compra: string } | { nome: string; custo_unidade: number; unidade_compra: string }[] | null }[]) {
        const mat = Array.isArray(l.material) ? l.material[0] : l.material;
        const cn = Array.isArray(l.consumivel) ? l.consumivel[0] : l.consumivel;
        if (mat) (m[l.servico_id] ??= []).push({ nome: mat.nome, custo: Number(mat.custo_unitario) || 0, unidade: mat.unidade, quantidade: Number(l.quantidade) || 0 });
        else if (cn) (m[l.servico_id] ??= []).push({ nome: cn.nome + " (uso comum)", custo: Number(cn.custo_unidade) || 0, unidade: cn.unidade_compra, quantidade: Number(l.quantidade) || 0 });
      }
      setMats(m);
    })();
  }, []);

  const s = servicos.find((x) => x.id === sel);
  const q = num(qtd) || 0;
  const ms = s ? mats[s.id] ?? [] : [];
  const totalMat = ms.reduce((t, m) => t + m.custo * m.quantidade * q, 0);
  const totalMo = s ? (s.mo_unitario ?? 0) * q : 0;

  async function lancar() {
    if (!s || q <= 0) return;
    setSalvando(true);
    const lote = crypto.randomUUID();
    const base = { pedido_id: pedidoId, origem: "logistica" as const, automatico: false, servico_id: s.id, servico_lote: lote };
    const linhas = [
      ...((s.mo_unitario ?? 0) > 0 ? [{ ...base, categoria: "mao_obra", descricao: `Serviço: ${s.nome} · mão de obra`, valor: s.mo_unitario, quantidade: q, obs: null }] : []),
      ...ms.filter((m) => m.custo > 0 && m.quantidade > 0).map((m) => ({ ...base, categoria: "material", descricao: `Serviço: ${s.nome} · ${m.nome}`, valor: m.custo, quantidade: Math.round(m.quantidade * q * 1000) / 1000, obs: null })),
    ];
    if (!linhas.length) { setSalvando(false); alert("Este serviço não tem mão de obra nem materiais com valor. Complete em Configurações → Produtos e Serviços → Serviços."); return; }
    let r = await supabase.from("pedido_custos").insert(linhas);
    if (r.error && /servico_|column/i.test(r.error.message)) r = await supabase.from("pedido_custos").insert(linhas.map(({ servico_id: _a, servico_lote: _b, ...x }) => x));
    setSalvando(false);
    if (r.error) { alert("Erro ao lançar: " + r.error.message); return; }
    setSel(""); setQtd("1"); await onMudou();
  }
  async function removerLote(lote: string) {
    if (!confirm("Remover todos os custos deste serviço do pedido?")) return;
    await supabase.from("pedido_custos").delete().eq("servico_lote", lote); await onMudou();
  }

  if (semSql) return null;
  const lotes = new Map<string, CustoLote[]>();
  custos.filter((c) => c.servico_lote).forEach((c) => lotes.set(c.servico_lote!, [...(lotes.get(c.servico_lote!) ?? []), c]));
  const campo = "rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm text-gray-800 focus:border-[#1a6b2f] focus:outline-none";
  return (
    <div className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/40 p-4">
      <p className="text-xs font-semibold text-indigo-800">🛠 Lançar serviço do catálogo (puxa mão de obra + materiais)</p>
      {servicos.length === 0 ? <p className="text-xs text-gray-500">Nenhum serviço cadastrado ainda. Cadastre em Configurações → Logística → Produtos e Serviços → Serviços.</p> : (
        <div className="grid grid-cols-[1fr_90px] gap-2">
          <select className={campo} value={sel} onChange={(e) => setSel(e.target.value)}><option value="">Escolha o serviço…</option>{servicos.map((x) => <option key={x.id} value={x.id}>{x.nome} (por {x.unidade})</option>)}</select>
          <input className={campo} inputMode="decimal" value={qtd} onChange={(e) => setQtd(e.target.value)} placeholder="Qtd" />
        </div>
      )}
      {s && (
        <div className="rounded-lg bg-white p-3 text-xs text-gray-600">
          <p className="flex justify-between"><span>Mão de obra ({String(q).replace(".", ",")} × {brl(s.mo_unitario ?? 0)})</span><b>{brl(totalMo)}</b></p>
          {ms.map((m, i) => <p key={i} className="flex justify-between"><span>{String(Math.round(m.quantidade * q * 1000) / 1000).replace(".", ",")} {m.unidade} · {m.nome}</span><b>{brl(m.custo * m.quantidade * q)}</b></p>)}
          {ms.length === 0 && <p className="text-gray-400">Sem materiais cadastrados neste serviço.</p>}
          <p className="mt-1 flex justify-between border-t border-gray-100 pt-1 text-sm"><span className="font-semibold">Total do serviço</span><b className="text-emerald-700">{brl(totalMo + totalMat)}</b></p>
        </div>
      )}
      <button disabled={!s || q <= 0 || salvando} onClick={() => void lancar()} className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-40">{salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Lançar custos do serviço</button>
      {lotes.size > 0 && (
        <div className="space-y-1 border-t border-indigo-100 pt-2">
          <p className="text-[11px] font-semibold uppercase text-gray-400">Serviços lançados neste pedido</p>
          {[...lotes.entries()].map(([lote, l]) => (
            <div key={lote} className="flex items-center justify-between gap-2 text-xs text-gray-700">
              <span className="truncate">{l[0].descricao.split(" · ")[0].replace("Serviço: ", "")} · {l.length} lançamento(s)</span>
              <span className="flex items-center gap-2"><b className="tabular-nums">{brl(l.reduce((t, c) => t + c.valor * c.quantidade, 0))}</b><button onClick={() => void removerLote(lote)} className="text-gray-400 hover:text-red-500"><Trash2 className="h-3.5 w-3.5" /></button></span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
