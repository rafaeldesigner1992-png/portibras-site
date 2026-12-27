import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { Calculator, Loader2, Plus, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/hooks/useAuth";
import { AgenteChat } from "@/components/painel/AgenteChat";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/painel/contabilidade")({ component: ContabilidadePage });

type Empresa = { razao_social: string; cnpj: string; cnae_principal: string; cnaes_secundarios: string; regime_tributario: string; anexo_simples: string; uf: string; municipio: string; num_funcionarios: string; sindicato: string; convencao_coletiva: string; observacoes: string };
const VAZIA: Empresa = { razao_social: "", cnpj: "", cnae_principal: "", cnaes_secundarios: "", regime_tributario: "", anexo_simples: "", uf: "RJ", municipio: "Rio de Janeiro", num_funcionarios: "", sindicato: "", convencao_coletiva: "", observacoes: "" };
type CS = { id: string; cargo: string; piso_convencao: number | null; salario_praticado: number | null; observacao: string | null };
type Parecer = { id: string; titulo: string; conteudo: string; criado_em: string };
const brl = (n: number | null) => n == null ? "—" : n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const inp = "w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-base text-gray-900 md:text-sm";

function ContabilidadePage() {
  const { usuario } = useAuth();
  const [aba, setAba] = useState<"agente" | "empresa" | "salarios" | "pareceres">("agente");
  const [emp, setEmp] = useState<Empresa>(VAZIA);
  const [semTabela, setSemTabela] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [cs, setCs] = useState<CS[]>([]);
  const [novo, setNovo] = useState({ cargo: "", piso: "", pago: "", obs: "" });
  const [pareceres, setPareceres] = useState<Parecer[]>([]);

  const carregar = useCallback(async () => {
    const [e, c, p] = await Promise.all([
      supabase.from("empresa_dados").select("*").eq("id", 1).maybeSingle(),
      supabase.from("cargos_salarios").select("*").order("cargo"),
      supabase.from("agente_pareceres").select("id, titulo, conteudo, criado_em").eq("agente", "contabilidade").order("criado_em", { ascending: false }),
    ]);
    if (e.error) { setSemTabela(true); return; }
    setSemTabela(false);
    if (e.data) setEmp(Object.fromEntries(Object.keys(VAZIA).map(k => [k, String((e.data as Record<string, unknown>)[k] ?? "")])) as Empresa);
    setCs((c.data ?? []) as CS[]); setPareceres((p.data ?? []) as Parecer[]);
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);
  if (usuario && usuario.perfil !== "admin") return null;

  async function salvarEmpresa() {
    setSalvando(true); setMsg(null);
    const reg = { ...emp, num_funcionarios: emp.num_funcionarios ? Number(emp.num_funcionarios) : null, atualizado_em: new Date().toISOString() };
    const { error } = await supabase.from("empresa_dados").upsert({ id: 1, ...Object.fromEntries(Object.entries(reg).map(([k, v]) => [k, v === "" ? null : v])) });
    setSalvando(false); setMsg(error ? "Não consegui salvar: " + error.message : "Dados salvos. O agente já usa estas informações.");
  }
  async function addCargo() {
    if (!novo.cargo.trim()) return;
    const n = (s: string) => s.trim() ? Number(s.replace(/\./g, "").replace(",", ".")) : null;
    const { error } = await supabase.from("cargos_salarios").insert({ cargo: novo.cargo.trim(), piso_convencao: n(novo.piso), salario_praticado: n(novo.pago), observacao: novo.obs.trim() || null });
    if (error) setMsg(error.message); else { setNovo({ cargo: "", piso: "", pago: "", obs: "" }); void carregar(); }
  }
  const set = (k: keyof Empresa) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setEmp({ ...emp, [k]: e.target.value });
  const faltando = [!emp.cnae_principal && "CNAE principal", !emp.regime_tributario && "regime tributário", !emp.sindicato && "sindicato"].filter(Boolean);

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 sm:p-5">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700"><Calculator className="h-6 w-6" /></span>
        <div><h1 className="text-xl font-bold text-gray-900">Contabilidade</h1><p className="text-sm text-gray-500">Tributação por CNAE, folha, convenção coletiva, cargos e salários</p></div>
      </div>
      {semTabela && <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">Falta rodar o SQL <strong>20270105_administracao.sql</strong> no Supabase.</p>}
      {!semTabela && faltando.length > 0 && aba === "agente" && <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">Para o agente acertar, preencha em “Dados da empresa”: {faltando.join(", ")}.</p>}

      <div className="flex gap-1.5 overflow-x-auto">
        {([["agente", "Agente"], ["empresa", "Dados da empresa"], ["salarios", "Cargos e salários"], ["pareceres", `Pareceres (${pareceres.length})`]] as const).map(([k, l]) => (
          <button key={k} onClick={() => setAba(k)} className={cn("shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold", aba === k ? "bg-gray-900 text-white" : "bg-gray-100 text-gray-600")}>{l}</button>
        ))}
      </div>

      {aba === "agente" && <AgenteChat agente="contabilidade" titulo="Agente de Contabilidade" salvarParecer
        sugestoes={["Qual o melhor enquadramento tributário para o meu CNAE?", "Quais impostos são retidos nas minhas NFS-e de serviço?", "Quanto custa contratar um técnico com carteira assinada?", "Qual o piso da convenção coletiva da minha categoria?"]} />}

      {aba === "empresa" && (
        <section className="space-y-3 rounded-2xl border border-gray-200 bg-white p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-semibold text-gray-500">Razão social<input className={inp} value={emp.razao_social} onChange={set("razao_social")} /></label>
            <label className="text-xs font-semibold text-gray-500">CNPJ<input className={inp} value={emp.cnpj} onChange={set("cnpj")} /></label>
            <label className="text-xs font-semibold text-gray-500">CNAE principal (código e descrição)<input className={inp} value={emp.cnae_principal} onChange={set("cnae_principal")} placeholder="ex.: 4330-4/99 …" /></label>
            <label className="text-xs font-semibold text-gray-500">CNAEs secundários<input className={inp} value={emp.cnaes_secundarios} onChange={set("cnaes_secundarios")} /></label>
            <label className="text-xs font-semibold text-gray-500">Regime tributário
              <select className={inp} value={emp.regime_tributario} onChange={set("regime_tributario")}><option value="">Selecione</option><option value="mei">MEI</option><option value="simples">Simples Nacional</option><option value="presumido">Lucro Presumido</option><option value="real">Lucro Real</option></select></label>
            <label className="text-xs font-semibold text-gray-500">Anexo do Simples (se for o caso)<input className={inp} value={emp.anexo_simples} onChange={set("anexo_simples")} placeholder="III, IV, V…" /></label>
            <label className="text-xs font-semibold text-gray-500">UF<input className={inp} value={emp.uf} onChange={set("uf")} /></label>
            <label className="text-xs font-semibold text-gray-500">Município<input className={inp} value={emp.municipio} onChange={set("municipio")} /></label>
            <label className="text-xs font-semibold text-gray-500">Nº de funcionários (CLT)<input type="number" inputMode="numeric" className={inp} value={emp.num_funcionarios} onChange={set("num_funcionarios")} /></label>
            <label className="text-xs font-semibold text-gray-500">Sindicato da categoria<input className={inp} value={emp.sindicato} onChange={set("sindicato")} /></label>
          </div>
          <label className="block text-xs font-semibold text-gray-500">Convenção coletiva (nome/ano ou resumo do que vale)<textarea rows={2} className={inp} value={emp.convencao_coletiva} onChange={set("convencao_coletiva")} /></label>
          <label className="block text-xs font-semibold text-gray-500">Observações para o agente<textarea rows={2} className={inp} value={emp.observacoes} onChange={set("observacoes")} /></label>
          <div className="flex items-center gap-3">
            <button onClick={salvarEmpresa} disabled={salvando} className="flex items-center gap-1.5 rounded-lg bg-[#1a6b2f] px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{salvando && <Loader2 className="h-4 w-4 animate-spin" />}Salvar</button>
            {msg && <p className="text-xs text-gray-600">{msg}</p>}
          </div>
        </section>
      )}

      {aba === "salarios" && (
        <section className="space-y-3 rounded-2xl border border-gray-200 bg-white p-4">
          <div className="space-y-2">
            {cs.length === 0 && <p className="text-sm text-gray-500">Nenhum cargo cadastrado. Cadastre abaixo; o agente compara piso x praticado.</p>}
            {cs.map(c => (
              <div key={c.id} className="flex items-center gap-3 rounded-xl border border-gray-100 p-3">
                <div className="mr-auto min-w-0"><p className="text-sm font-bold text-gray-900">{c.cargo}</p><p className="text-xs text-gray-500">Piso: {brl(c.piso_convencao)} · Praticado: {brl(c.salario_praticado)}{c.observacao ? ` · ${c.observacao}` : ""}</p></div>
                <button onClick={async () => { if (window.confirm(`Remover "${c.cargo}"?`)) { await supabase.from("cargos_salarios").delete().eq("id", c.id); void carregar(); } }} className="p-2 text-gray-400 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
              </div>
            ))}
          </div>
          <div className="grid gap-2 sm:grid-cols-4">
            <input className={inp} placeholder="Cargo" value={novo.cargo} onChange={e => setNovo({ ...novo, cargo: e.target.value })} />
            <input className={inp} inputMode="decimal" placeholder="Piso da convenção" value={novo.piso} onChange={e => setNovo({ ...novo, piso: e.target.value })} />
            <input className={inp} inputMode="decimal" placeholder="Salário praticado" value={novo.pago} onChange={e => setNovo({ ...novo, pago: e.target.value })} />
            <button onClick={addCargo} className="flex items-center justify-center gap-1.5 rounded-lg bg-[#1a6b2f] px-3 py-2 text-sm font-bold text-white"><Plus className="h-4 w-4" />Adicionar</button>
          </div>
          {msg && <p className="text-xs text-red-600">{msg}</p>}
        </section>
      )}

      {aba === "pareceres" && (
        <section className="space-y-2">
          {pareceres.length === 0 && <p className="rounded-xl bg-gray-50 p-4 text-sm text-gray-500">Nenhum parecer salvo. No chat do agente, use “Salvar como parecer” numa resposta que valeu. O Jurídico usa estes pareceres como base.</p>}
          {pareceres.map(p => (
            <details key={p.id} className="rounded-2xl border border-gray-200 bg-white p-4">
              <summary className="cursor-pointer text-sm font-bold text-gray-900">{p.titulo} <span className="ml-1 text-xs font-normal text-gray-400">{p.criado_em.slice(0, 10).split("-").reverse().join("/")}</span></summary>
              <p className="mt-2 whitespace-pre-wrap text-sm text-gray-700">{p.conteudo}</p>
              <button onClick={async () => { if (window.confirm("Remover este parecer?")) { await supabase.from("agente_pareceres").delete().eq("id", p.id); void carregar(); } }} className="mt-2 text-xs font-semibold text-red-600">Remover</button>
            </details>
          ))}
        </section>
      )}
    </div>
  );
}
