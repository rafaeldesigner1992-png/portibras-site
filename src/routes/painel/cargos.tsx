import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { Check, Loader2, Plus, ShieldCheck, Users } from "lucide-react";
import { supabase, type Cargo, type Usuario } from "@/lib/supabase";
import { useAuth } from "@/hooks/useAuth";
import { MODULOS } from "@/lib/modulos";
import { VISOES, type Visao } from "@/lib/visoes";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/painel/cargos")({ component: CargosPage });

type Edicao = { id: string | null; nome: string; descricao: string; perfil_base: Cargo["perfil_base"]; modulos: string[]; visao: Cargo["visao"]; ativo: boolean };
const VAZIO: Edicao = { id: null, nome: "", descricao: "", perfil_base: "vendedor", modulos: ["meritos"], visao: "comercial", ativo: true };
const VISOES_CARGO: Visao[] = ["gerencia", "comercial", "logistica", "financeiro", "marketing"];

function CargosPage() {
  const { usuario } = useAuth();
  const [cargos, setCargos] = useState<Cargo[]>([]);
  const [pessoas, setPessoas] = useState<Usuario[]>([]);
  const [semTabela, setSemTabela] = useState(false);
  const [ed, setEd] = useState<Edicao | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    const [c, u] = await Promise.all([
      supabase.from("cargos_acesso").select("*").order("nome"),
      supabase.from("usuarios").select("id, nome, email, perfil, ativo, cargo_acesso_id").order("nome"),
    ]);
    if (c.error) setSemTabela(true); else { setSemTabela(false); setCargos((c.data ?? []) as Cargo[]); }
    setPessoas((u.data ?? []) as Usuario[]);
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  if (usuario && usuario.perfil !== "admin") return null;

  const admins = pessoas.filter(p => p.perfil === "admin" && p.ativo);
  const abrir = (c: Cargo | null) => { setMsg(null); setEd(c ? { id: c.id, nome: c.nome, descricao: c.descricao ?? "", perfil_base: c.perfil_base, modulos: c.modulos, visao: c.visao, ativo: c.ativo } : { ...VAZIO }); };
  const alternar = (m: string) => ed && setEd({ ...ed, modulos: ed.modulos.includes(m) ? ed.modulos.filter(x => x !== m) : [...ed.modulos, m] });

  async function salvar() {
    if (!ed) return;
    if (!ed.nome.trim()) { setMsg("Dê um nome ao cargo."); return; }
    setSalvando(true);
    const reg = { nome: ed.nome.trim(), descricao: ed.descricao.trim() || null, perfil_base: ed.perfil_base, modulos: ed.modulos, visao: ed.visao, ativo: ed.ativo, atualizado_em: new Date().toISOString() };
    const { error } = ed.id ? await supabase.from("cargos_acesso").update(reg).eq("id", ed.id) : await supabase.from("cargos_acesso").insert(reg);
    setSalvando(false);
    if (error) { setMsg(error.code === "23505" ? "Já existe um cargo com esse nome." : "Não consegui salvar: " + error.message); return; }
    setEd(null); void carregar();
  }
  async function excluir(c: Cargo) {
    const n = pessoas.filter(p => p.cargo_acesso_id === c.id).length;
    if (n > 0) { setMsg(`"${c.nome}" tem ${n} pessoa(s). Mude o cargo delas antes de excluir (ou desative o cargo).`); return; }
    if (!window.confirm(`Excluir o cargo "${c.nome}"? Não dá para desfazer.`)) return;
    const { error } = await supabase.from("cargos_acesso").delete().eq("id", c.id);
    if (error) setMsg("Não consegui excluir: " + error.message); else void carregar();
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5 p-4 sm:p-5">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700"><ShieldCheck className="h-6 w-6" /></span>
        <div className="mr-auto"><h1 className="text-xl font-bold text-gray-900">Cargos e acessos</h1><p className="text-sm text-gray-500">Cada cargo libera só as áreas que a função precisa ver</p></div>
        {!semTabela && <button onClick={() => abrir(null)} className="flex items-center gap-1.5 rounded-xl bg-[#1a6b2f] px-3 py-2 text-xs font-bold text-white"><Plus className="h-4 w-4" />Novo cargo</button>}
      </div>

      {semTabela && <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">Falta rodar o SQL <strong>20261230_cargos.sql</strong> no Supabase. Até lá, o acesso continua pelo perfil antigo.</p>}

      <p className="rounded-xl bg-gray-50 p-3 text-xs text-gray-600">
        <strong>Administradores</strong> ({admins.map(a => a.nome.split(" ")[0]).join(", ") || "nenhum"}) veem tudo e são os únicos que editam cargos. Para tornar alguém administrador ou trocar o cargo de uma pessoa, use{" "}
        <Link to="/painel/pessoas" className="font-semibold text-emerald-700 underline">Gestão de Equipe</Link>.
      </p>
      {msg && !ed && <p className="text-xs text-red-600">{msg}</p>}

      <div className="grid gap-3 sm:grid-cols-2">
        {cargos.map(c => {
          const gente = pessoas.filter(p => p.cargo_acesso_id === c.id);
          return (
            <div key={c.id} className={cn("rounded-2xl border bg-white p-4", c.ativo ? "border-gray-200" : "border-dashed border-gray-300 opacity-60")}>
              <div className="flex items-start gap-2">
                <div className="mr-auto min-w-0">
                  <p className="text-base font-bold text-gray-900">{c.nome}{!c.ativo && <span className="ml-2 text-[10px] font-semibold uppercase text-gray-400">desativado</span>}</p>
                  {c.descricao && <p className="text-xs text-gray-500">{c.descricao}</p>}
                </div>
                <button onClick={() => abrir(c)} className="rounded-lg bg-gray-100 px-2.5 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-200">Editar</button>
              </div>
              <p className="mt-2 text-[11px] font-semibold uppercase tracking-wide text-gray-400">Painel: {VISOES[c.visao]?.label}</p>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {c.modulos.length === 0 ? <span className="text-xs text-gray-400">Nenhuma área liberada</span> : c.modulos.map(m => <span key={m} className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800">{MODULOS.find(x => x.id === m)?.label ?? m}</span>)}
              </div>
              <p className="mt-3 flex items-center gap-1.5 text-xs text-gray-500"><Users className="h-3.5 w-3.5" />{gente.length === 0 ? "Ninguém neste cargo" : gente.map(g => g.nome.split(" ")[0]).join(", ")}</p>
            </div>
          );
        })}
      </div>

      {ed && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" onClick={() => setEd(null)}>
          <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 sm:rounded-3xl" onClick={e => e.stopPropagation()}>
            <h2 className="mb-3 text-lg font-bold text-gray-900">{ed.id ? "Editar cargo" : "Novo cargo"}</h2>
            <div className="space-y-3">
              <input value={ed.nome} onChange={e => setEd({ ...ed, nome: e.target.value })} placeholder="Nome do cargo" className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm" />
              <input value={ed.descricao} onChange={e => setEd({ ...ed, descricao: e.target.value })} placeholder="Descrição (opcional)" className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm" />
              <label className="block text-xs font-semibold text-gray-500">Painel (Dashboard) que abre para este cargo
                <select value={ed.visao} onChange={e => setEd({ ...ed, visao: e.target.value as Cargo["visao"] })} className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm font-normal text-gray-800">
                  {VISOES_CARGO.map(v => <option key={v} value={v}>{VISOES[v].label} — {VISOES[v].descricao}</option>)}
                </select>
              </label>
              <div>
                <p className="mb-1.5 text-xs font-semibold text-gray-500">Áreas liberadas</p>
                <div className="space-y-1.5">
                  {MODULOS.map(m => {
                    const on = ed.modulos.includes(m.id);
                    return (
                      <button key={m.id} type="button" onClick={() => alternar(m.id)} className={cn("flex w-full items-center gap-3 rounded-xl border px-3 py-2 text-left", on ? "border-emerald-300 bg-emerald-50" : "border-gray-200")}>
                        <span className={cn("flex h-5 w-5 shrink-0 items-center justify-center rounded-md", on ? "bg-emerald-600 text-white" : "bg-gray-100")}>{on && <Check className="h-3.5 w-3.5" />}</span>
                        <span className="min-w-0"><span className="block text-sm font-semibold text-gray-800">{m.label}</span><span className="block text-[11px] text-gray-500">{m.detalhe}</span></span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm text-gray-700"><input type="checkbox" checked={ed.ativo} onChange={e => setEd({ ...ed, ativo: e.target.checked })} className="accent-[#1a6b2f]" />Cargo ativo</label>
              {msg && <p className="text-xs text-red-600">{msg}</p>}
              <div className="flex flex-wrap gap-2 pt-1">
                <button onClick={salvar} disabled={salvando} className="flex items-center gap-1.5 rounded-lg bg-[#1a6b2f] px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{salvando && <Loader2 className="h-4 w-4 animate-spin" />}Salvar</button>
                <button onClick={() => setEd(null)} className="rounded-lg bg-gray-100 px-4 py-2 text-sm font-semibold text-gray-600">Cancelar</button>
                {ed.id && <button onClick={() => { const c = cargos.find(x => x.id === ed.id); if (c) { setEd(null); void excluir(c); } }} className="ml-auto rounded-lg px-3 py-2 text-sm font-semibold text-red-600 hover:bg-red-50">Excluir</button>}
              </div>
              <p className="text-[11px] text-gray-400">A mudança vale no próximo login ou ao atualizar a página de quem tem o cargo.</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
