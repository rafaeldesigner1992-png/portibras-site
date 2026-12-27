import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BadgeCheck, CalendarX, Camera, ClipboardCheck, Loader2, Plus, Sparkles, Trash2, User, X } from "lucide-react";
import { supabase, type Usuario } from "@/lib/supabase";
import { useAuth } from "@/hooks/useAuth";
import { useFotoUsuario } from "@/lib/fotoUsuario";
import { cn } from "@/lib/utils";
import { faixaPeriodo, mesmoTecnico, calcularRanking } from "@/lib/ranking";
import { SeletorEsquema } from "@/components/painel/SeletorEsquema";
import { SITUACAO, fmtSemana, type Desempenho } from "@/components/painel/PainelIA";

export const Route = createFileRoute("/painel/perfil")({ component: PerfilPage });

type Aba = "resumo" | "dados" | "faltas" | "alinhamentos" | "aparencia";
interface Dados { telefone: string; data_nascimento: string; contato_emergencia_nome: string; contato_emergencia_tel: string; sobre_mim: string }
interface Falta { id: string; data: string; tipo: "falta" | "atraso" | "saida_antecipada"; justificada: boolean; motivo: string | null; justificativa_colaborador: string | null; justificativa_em: string | null }
interface Alinh { id: string; data: string; titulo: string; expectativas: string | null; combinados: string | null; prazo: string | null; status: "combinado" | "em_andamento" | "cumprido" | "nao_cumprido"; comentario_colaborador: string | null; ciente_em: string | null }
interface RelRow { semana: string; metricas: Record<string, number>; conteudo: { desempenho?: Desempenho | null } }

const TIPO_FALTA = { falta: "Falta", atraso: "Atraso", saida_antecipada: "Saída antecipada" } as const;
const STATUS_AL: Record<Alinh["status"], { r: string; c: string }> = {
  combinado: { r: "Combinado", c: "bg-sky-500/15 text-sky-600" }, em_andamento: { r: "Em andamento", c: "bg-amber-500/15 text-amber-600" },
  cumprido: { r: "Cumprido", c: "bg-emerald-500/15 text-emerald-600" }, nao_cumprido: { r: "Não cumprido", c: "bg-red-500/15 text-red-500" },
};
const VAZIO: Dados = { telefone: "", data_nascimento: "", contato_emergencia_nome: "", contato_emergencia_tel: "", sobre_mim: "" };
const dataBR = (iso: string) => { const [y, m, d] = iso.slice(0, 10).split("-"); return `${d}/${m}/${y}`; };
const campo = "w-full rounded-lg border border-gray-200 bg-transparent px-3 py-2 text-sm text-gray-900";

function PerfilPage() {
  const { usuario } = useAuth();
  const admin = usuario?.perfil === "admin";
  const gestao = admin || usuario?.cargo?.visao === "gerencia";
  const [pessoas, setPessoas] = useState<Usuario[]>([]);
  const [alvoId, setAlvoId] = useState<string | null>(null);
  const [aba, setAba] = useState<Aba>("resumo");

  useEffect(() => { if (gestao) supabase.from("usuarios").select("id, nome, email, perfil, ativo, foto_url, cargo_acesso_id").order("nome").then(({ data }) => setPessoas((data ?? []) as Usuario[])); }, [gestao]);
  if (!usuario) return null;
  const alvoId2 = alvoId ?? usuario.id;
  const proprio = alvoId2 === usuario.id;
  const alvo = proprio ? usuario : pessoas.find(p => p.id === alvoId2) ?? usuario;
  const podeEditarTudo = admin;           // faltas e alinhamentos: só administração
  const ABAS: [Aba, string][] = [["resumo", "Resumo"], ["dados", "Dados"], ["faltas", "Faltas"], ["alinhamentos", "Alinhamentos"], ...(proprio ? [["aparencia", "Aparência"] as [Aba, string]] : [])];

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 sm:p-5">
      {gestao && pessoas.length > 0 && (
        <label className="block text-xs font-semibold text-gray-500">Ver o painel de
          <select value={alvoId2} onChange={e => setAlvoId(e.target.value)} className={cn(campo, "mt-1")}>
            {pessoas.filter(p => p.ativo !== false).map(p => <option key={p.id} value={p.id}>{p.id === usuario.id ? `${p.nome} (eu)` : p.nome}</option>)}
          </select>
        </label>
      )}
      <Cabecalho alvo={alvo} proprio={proprio} />
      <div className="flex gap-1.5 overflow-x-auto">
        {ABAS.map(([k, r]) => <button key={k} onClick={() => setAba(k)} className={cn("shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold", aba === k ? "bg-[#1a6b2f] text-white" : "bg-gray-500/10 text-gray-600")}>{r}</button>)}
      </div>
      {aba === "resumo" && <Resumo alvo={alvo} />}
      {aba === "dados" && <MeusDados alvoId={alvo.id} podeEditar={proprio || admin} />}
      {aba === "faltas" && <Faltas alvoId={alvo.id} proprio={proprio} admin={podeEditarTudo} />}
      {aba === "aparencia" && proprio && (
        <section className="rounded-xl border border-gray-200 bg-white p-4">
          <h2 className="mb-1 text-sm font-bold text-gray-900">Aparência do seu painel</h2>
          <p className="mb-3 text-xs text-gray-500">Escolha o tema e as cores do seu ambiente de trabalho. A escolha vale em todos os seus aparelhos.</p>
          <SeletorEsquema colunas={5} />
        </section>
      )}
      {aba === "alinhamentos" && <Alinhamentos alvoId={alvo.id} proprio={proprio} admin={podeEditarTudo} />}
    </div>
  );
}

function Cabecalho({ alvo, proprio }: { alvo: Usuario; proprio: boolean }) {
  const { foto, salvar, remover } = useFotoUsuario(alvo.id, alvo.foto_url);
  const input = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<string | null>(null);
  async function escolher(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; e.target.value = ""; if (!f) return;
    const r = await salvar(f);
    setMsg(!r.ok ? (r.erro ?? "Não consegui salvar a foto.") : r.noCadastro ? "Foto atualizada ✓" : "Foto salva só neste navegador.");
    setTimeout(() => setMsg(null), 4000);
  }
  return (
    <div className="flex items-center gap-4 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
      <div className="relative shrink-0">
        <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-full bg-[#1a6b2f]/15 text-2xl font-black text-[#1a6b2f] ring-4 ring-white/60">
          {(proprio ? foto : alvo.foto_url) ? <img src={(proprio ? foto : alvo.foto_url) as string} alt={alvo.nome} className="h-full w-full object-cover" /> : alvo.nome.charAt(0).toUpperCase()}
        </div>
        {proprio && (<>
          <input ref={input} type="file" accept="image/*" className="hidden" onChange={escolher} />
          <button onClick={() => input.current?.click()} aria-label="Trocar foto" className="absolute -bottom-1 -right-1 flex h-8 w-8 items-center justify-center rounded-full bg-[#1a6b2f] text-white shadow"><Camera className="h-4 w-4" /></button>
        </>)}
      </div>
      <div className="min-w-0">
        <h1 className="truncate text-lg font-bold text-gray-900">{alvo.nome}</h1>
        <p className="truncate text-sm text-gray-500">{alvo.perfil === "admin" ? "Administrador" : alvo.cargo?.nome ?? alvo.perfil}</p>
        <p className="truncate text-xs text-gray-400">{alvo.email}</p>
        {proprio && foto && <button onClick={() => void remover()} className="mt-1 flex items-center gap-1 text-[11px] font-semibold text-gray-400 hover:text-red-500"><X className="h-3 w-3" />Remover foto</button>}
        {msg && <p className="mt-1 text-[11px] text-emerald-600">{msg}</p>}
      </div>
    </div>
  );
}

function Resumo({ alvo }: { alvo: Usuario }) {
  const [rel, setRel] = useState<RelRow | null | undefined>(undefined);
  const [pos, setPos] = useState<{ p: number | null; de: number; c: number } | null>(null);
  const [nFaltas, setNFaltas] = useState<number | null>(null);
  const [nAbertos, setNAbertos] = useState<number | null>(null);
  useEffect(() => {
    let vivo = true;
    (async () => {
      const r = await supabase.from("relatorios_semanais").select("semana, metricas, conteudo").eq("tipo", "colaborador").eq("usuario_id", alvo.id).order("semana", { ascending: false }).limit(1);
      if (vivo) setRel((r.data?.[0] as RelRow | undefined) ?? null);
      const ano = `${new Date().getFullYear()}-01-01`;
      const f = await supabase.from("colaborador_faltas").select("id", { count: "exact", head: true }).eq("usuario_id", alvo.id).gte("data", ano);
      const a = await supabase.from("alinhamentos_expectativa").select("id", { count: "exact", head: true }).eq("usuario_id", alvo.id).in("status", ["combinado", "em_andamento"]);
      if (vivo) { setNFaltas(f.count ?? 0); setNAbertos(a.count ?? 0); }
      try {
        const t = faixaPeriodo("trimestre"); const lista = await calcularRanking(t.ini, t.fim);
        const i = lista.findIndex(l => mesmoTecnico(l.nome, alvo.nome));
        if (vivo) setPos({ p: i >= 0 ? i + 1 : null, de: lista.length, c: i >= 0 ? lista[i].concluidos : 0 });
      } catch { /* sem ranking */ }
    })();
    return () => { vivo = false; };
  }, [alvo.id, alvo.nome]);
  const d = rel?.conteudo.desempenho; const sit = d ? SITUACAO[d.situacao] ?? SITUACAO.sem_medicao : null;
  const Cx = ({ r, v, s }: { r: string; v: string | number; s?: string }) => <div className="rounded-xl border border-gray-200 bg-white p-3 text-center"><p className="text-2xl font-black text-gray-900">{v}</p><p className="text-[11px] font-semibold text-gray-500">{r}</p>{s && <p className="text-[10px] text-gray-400">{s}</p>}</div>;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2">
        <Cx r="Ranking do trimestre" v={pos ? (pos.p ? `#${pos.p}` : "—") : "…"} s={pos ? `${pos.c} concluído${pos.c !== 1 ? "s" : ""}` : undefined} />
        <Cx r="Faltas e atrasos no ano" v={nFaltas ?? "…"} />
        <Cx r="Alinhamentos em aberto" v={nAbertos ?? "…"} />
      </div>
      <section className="rounded-xl border border-gray-200 bg-white p-4">
        <h2 className="mb-2 flex items-center gap-2 text-sm font-bold text-gray-900"><Sparkles className="h-4 w-4 text-violet-500" />Desempenho e feedback{rel ? ` · semana de ${fmtSemana(rel.semana)}` : ""}</h2>
        {rel === undefined ? <Loader2 className="h-5 w-5 animate-spin text-gray-300" />
          : !d ? <p className="text-sm text-gray-500">O primeiro feedback sai na próxima segunda-feira, às 7h.</p>
          : <div className="space-y-1.5 text-sm text-gray-700">
              {sit && <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${sit.cor}`}>{sit.rotulo}</span>}
              <p>{d.desempenho}</p>
              <p><strong className="text-gray-900">Feedback:</strong> {d.feedback}</p>
              {d.acoes && <ul className="list-disc space-y-0.5 pl-5 text-xs text-gray-600">{d.acoes.map((x, i) => <li key={i}>{x}</li>)}</ul>}
              {d.impacto_objetivo_anual && <p className="text-xs text-violet-500">→ {d.impacto_objetivo_anual}</p>}
            </div>}
      </section>
    </div>
  );
}

function MeusDados({ alvoId, podeEditar }: { alvoId: string; podeEditar: boolean }) {
  const [f, setF] = useState<Dados>(VAZIO);
  const [carregando, setCarregando] = useState(true);
  const [semTabela, setSemTabela] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    setCarregando(true);
    supabase.from("colaborador_perfil").select("*").eq("usuario_id", alvoId).maybeSingle().then(({ data, error }) => {
      if (error) setSemTabela(true);
      setF(data ? { telefone: data.telefone ?? "", data_nascimento: data.data_nascimento ?? "", contato_emergencia_nome: data.contato_emergencia_nome ?? "", contato_emergencia_tel: data.contato_emergencia_tel ?? "", sobre_mim: data.sobre_mim ?? "" } : VAZIO);
      setCarregando(false);
    });
  }, [alvoId]);
  async function salvar() {
    const reg = { usuario_id: alvoId, telefone: f.telefone || null, data_nascimento: f.data_nascimento || null, contato_emergencia_nome: f.contato_emergencia_nome || null, contato_emergencia_tel: f.contato_emergencia_tel || null, sobre_mim: f.sobre_mim || null, atualizado_em: new Date().toISOString() };
    const { error } = await supabase.from("colaborador_perfil").upsert(reg);
    setMsg(error ? "Não consegui salvar: " + error.message : "Dados salvos ✓"); setTimeout(() => setMsg(null), 3500);
  }
  if (carregando) return <Loader2 className="mx-auto h-5 w-5 animate-spin text-gray-300" />;
  const I = ({ k, r, tipo = "text" }: { k: keyof Dados; r: string; tipo?: string }) => (
    <label className="block text-xs font-semibold text-gray-500">{r}<input type={tipo} disabled={!podeEditar} value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} className={cn(campo, "mt-1 font-normal disabled:opacity-60")} /></label>
  );
  return (
    <section className="space-y-3 rounded-xl border border-gray-200 bg-white p-4">
      {semTabela && <p className="rounded-lg bg-amber-500/10 p-2.5 text-xs text-amber-600">Falta rodar o SQL <strong>20261231_painel_colaborador.sql</strong> no Supabase.</p>}
      <div className="grid gap-3 sm:grid-cols-2"><I k="telefone" r="Telefone / WhatsApp" tipo="tel" /><I k="data_nascimento" r="Data de nascimento" tipo="date" /><I k="contato_emergencia_nome" r="Contato de emergência" /><I k="contato_emergencia_tel" r="Telefone do contato de emergência" tipo="tel" /></div>
      <label className="block text-xs font-semibold text-gray-500">Sobre mim<textarea rows={3} disabled={!podeEditar} value={f.sobre_mim} onChange={e => setF({ ...f, sobre_mim: e.target.value })} placeholder="Experiência, o que gosta de fazer, o que quer aprender…" className={cn(campo, "mt-1 font-normal disabled:opacity-60")} /></label>
      {podeEditar && <div className="flex items-center gap-3"><button onClick={salvar} className="rounded-lg bg-[#1a6b2f] px-4 py-2 text-sm font-bold text-white">Salvar</button>{msg && <span className="text-xs text-gray-500">{msg}</span>}</div>}
      <p className="text-[11px] text-gray-400">Estes dados ficam visíveis só para você e para a administração.</p>
    </section>
  );
}

function Faltas({ alvoId, proprio, admin }: { alvoId: string; proprio: boolean; admin: boolean }) {
  const { usuario } = useAuth();
  const [lista, setLista] = useState<Falta[]>([]);
  const [semTabela, setSemTabela] = useState(false);
  const [novo, setNovo] = useState<{ data: string; tipo: Falta["tipo"]; justificada: boolean; motivo: string } | null>(null);
  const [just, setJust] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const carregar = useCallback(async () => {
    const { data, error } = await supabase.from("colaborador_faltas").select("*").eq("usuario_id", alvoId).order("data", { ascending: false });
    if (error) setSemTabela(true); else { setSemTabela(false); setLista((data ?? []) as Falta[]); }
  }, [alvoId]);
  useEffect(() => { void carregar(); }, [carregar]);
  const ano = new Date().getFullYear(), mes = new Date().getMonth() + 1;
  const doAno = lista.filter(x => x.data.startsWith(String(ano)));
  const doMes = doAno.filter(x => Number(x.data.slice(5, 7)) === mes);
  const cont = (l: Falta[], t: Falta["tipo"]) => l.filter(x => x.tipo === t).length;

  async function adicionar() {
    if (!novo) return;
    const { error } = await supabase.from("colaborador_faltas").insert({ usuario_id: alvoId, data: novo.data, tipo: novo.tipo, justificada: novo.justificada, motivo: novo.motivo.trim() || null, registrado_por: usuario?.id });
    if (error) { setErro("Não consegui registrar: " + error.message); return; }
    setNovo(null); setErro(null); void carregar();
  }
  async function alternarJustificada(x: Falta) { await supabase.from("colaborador_faltas").update({ justificada: !x.justificada }).eq("id", x.id); void carregar(); }
  async function excluir(x: Falta) { if (window.confirm("Excluir este registro?")) { await supabase.from("colaborador_faltas").delete().eq("id", x.id); void carregar(); } }
  async function enviarJust(x: Falta) {
    const { error } = await supabase.rpc("fn_justificar_falta", { p_id: x.id, p_texto: (just[x.id] ?? x.justificativa_colaborador ?? "").trim() || null });
    if (error) setErro("Não consegui enviar: " + error.message); else { setErro(null); void carregar(); }
  }

  return (
    <section className="space-y-3">
      {semTabela && <p className="rounded-lg bg-amber-500/10 p-2.5 text-xs text-amber-600">Falta rodar o SQL <strong>20261231_painel_colaborador.sql</strong> no Supabase.</p>}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {([["No mês", doMes.length], ["No ano", doAno.length], ["Faltas no ano", cont(doAno, "falta")], ["Atrasos no ano", cont(doAno, "atraso")]] as const).map(([r, v]) => (
          <div key={r} className="rounded-xl border border-gray-200 bg-white p-3 text-center"><p className="text-2xl font-black text-gray-900">{v}</p><p className="text-[11px] font-semibold text-gray-500">{r}</p></div>
        ))}
      </div>
      {admin && !novo && <button onClick={() => setNovo({ data: new Date().toISOString().slice(0, 10), tipo: "falta", justificada: false, motivo: "" })} className="flex items-center gap-1.5 rounded-lg bg-[#1a6b2f] px-3 py-2 text-xs font-bold text-white"><Plus className="h-4 w-4" />Registrar</button>}
      {novo && (
        <div className="space-y-2 rounded-xl border border-gray-200 bg-white p-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <input type="date" value={novo.data} onChange={e => setNovo({ ...novo, data: e.target.value })} className={campo} />
            <select value={novo.tipo} onChange={e => setNovo({ ...novo, tipo: e.target.value as Falta["tipo"] })} className={campo}>{Object.entries(TIPO_FALTA).map(([k, r]) => <option key={k} value={k}>{r}</option>)}</select>
          </div>
          <input value={novo.motivo} onChange={e => setNovo({ ...novo, motivo: e.target.value })} placeholder="Motivo (opcional)" className={campo} />
          <label className="flex items-center gap-2 text-sm text-gray-700"><input type="checkbox" checked={novo.justificada} onChange={e => setNovo({ ...novo, justificada: e.target.checked })} className="accent-[#1a6b2f]" />Justificada</label>
          <div className="flex gap-2"><button onClick={adicionar} className="rounded-lg bg-[#1a6b2f] px-3 py-1.5 text-xs font-bold text-white">Salvar</button><button onClick={() => setNovo(null)} className="rounded-lg bg-gray-500/10 px-3 py-1.5 text-xs font-semibold text-gray-600">Cancelar</button></div>
        </div>
      )}
      {erro && <p className="text-xs text-red-500">{erro}</p>}
      {lista.length === 0 && !semTabela && <p className="rounded-xl border border-dashed border-gray-300 p-6 text-center text-sm text-gray-500">Nenhum registro. 👏</p>}
      <div className="space-y-2">
        {lista.map(x => (
          <div key={x.id} className="rounded-xl border border-gray-200 bg-white p-3">
            <div className="flex items-center gap-2">
              <CalendarX className="h-4 w-4 shrink-0 text-gray-400" />
              <p className="mr-auto text-sm font-bold text-gray-900">{dataBR(x.data)} · {TIPO_FALTA[x.tipo]}</p>
              <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold", x.justificada ? "bg-emerald-500/15 text-emerald-600" : "bg-amber-500/15 text-amber-600")}>{x.justificada ? "Justificada" : "Sem justificativa"}</span>
              {admin && <><button onClick={() => alternarJustificada(x)} className="text-[11px] font-semibold text-violet-500">{x.justificada ? "Desmarcar" : "Marcar justificada"}</button><button onClick={() => excluir(x)} aria-label="Excluir" className="text-gray-400 hover:text-red-500"><Trash2 className="h-4 w-4" /></button></>}
            </div>
            {x.motivo && <p className="mt-1 text-xs text-gray-600">{x.motivo}</p>}
            {x.justificativa_colaborador && !proprio && <p className="mt-1 rounded-lg bg-gray-500/10 p-2 text-xs text-gray-700"><strong>Justificativa do colaborador:</strong> {x.justificativa_colaborador}</p>}
            {proprio && (
              <div className="mt-2 flex gap-2">
                <input value={just[x.id] ?? x.justificativa_colaborador ?? ""} onChange={e => setJust({ ...just, [x.id]: e.target.value })} placeholder="Escreva sua justificativa" className={campo} />
                <button onClick={() => enviarJust(x)} className="shrink-0 rounded-lg bg-[#1a6b2f] px-3 text-xs font-bold text-white">Enviar</button>
              </div>
            )}
          </div>
        ))}
      </div>
      <p className="text-[11px] text-gray-400">Não coloque atestados nem detalhes de saúde no texto: informe só que há justificativa.</p>
    </section>
  );
}

function Alinhamentos({ alvoId, proprio, admin }: { alvoId: string; proprio: boolean; admin: boolean }) {
  const [lista, setLista] = useState<Alinh[]>([]);
  const [semTabela, setSemTabela] = useState(false);
  const [novo, setNovo] = useState<{ titulo: string; expectativas: string; combinados: string; prazo: string } | null>(null);
  const [com, setCom] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const { usuario } = useAuth();
  const carregar = useCallback(async () => {
    const { data, error } = await supabase.from("alinhamentos_expectativa").select("*").eq("usuario_id", alvoId).order("data", { ascending: false });
    if (error) setSemTabela(true); else { setSemTabela(false); setLista((data ?? []) as Alinh[]); }
  }, [alvoId]);
  useEffect(() => { void carregar(); }, [carregar]);
  const abertos = useMemo(() => lista.filter(a => a.status === "combinado" || a.status === "em_andamento").length, [lista]);

  async function criar() {
    if (!novo || !novo.titulo.trim()) { setErro("Dê um título ao alinhamento."); return; }
    const { error } = await supabase.from("alinhamentos_expectativa").insert({ usuario_id: alvoId, titulo: novo.titulo.trim(), expectativas: novo.expectativas.trim() || null, combinados: novo.combinados.trim() || null, prazo: novo.prazo || null, criado_por: usuario?.id });
    if (error) { setErro("Não consegui salvar: " + error.message); return; }
    setNovo(null); setErro(null); void carregar();
  }
  async function status(a: Alinh, s: Alinh["status"]) { await supabase.from("alinhamentos_expectativa").update({ status: s }).eq("id", a.id); void carregar(); }
  async function excluir(a: Alinh) { if (window.confirm("Excluir este alinhamento?")) { await supabase.from("alinhamentos_expectativa").delete().eq("id", a.id); void carregar(); } }
  async function ciente(a: Alinh) {
    const { error } = await supabase.rpc("fn_alinhamento_ciente", { p_id: a.id, p_comentario: (com[a.id] ?? a.comentario_colaborador ?? "").trim() || null });
    if (error) setErro("Não consegui enviar: " + error.message); else { setErro(null); void carregar(); }
  }

  return (
    <section className="space-y-3">
      {semTabela && <p className="rounded-lg bg-amber-500/10 p-2.5 text-xs text-amber-600">Falta rodar o SQL <strong>20261231_painel_colaborador.sql</strong> no Supabase.</p>}
      <div className="flex items-center gap-2">
        <p className="mr-auto text-sm text-gray-500">{abertos} em aberto · {lista.length} no total</p>
        {admin && !novo && <button onClick={() => setNovo({ titulo: "", expectativas: "", combinados: "", prazo: "" })} className="flex items-center gap-1.5 rounded-lg bg-[#1a6b2f] px-3 py-2 text-xs font-bold text-white"><Plus className="h-4 w-4" />Novo alinhamento</button>}
      </div>
      {novo && (
        <div className="space-y-2 rounded-xl border border-gray-200 bg-white p-3">
          <input value={novo.titulo} onChange={e => setNovo({ ...novo, titulo: e.target.value })} placeholder="Título (ex.: Expectativas do 1º trimestre)" className={campo} />
          <textarea rows={3} value={novo.expectativas} onChange={e => setNovo({ ...novo, expectativas: e.target.value })} placeholder="O que a empresa espera" className={campo} />
          <textarea rows={3} value={novo.combinados} onChange={e => setNovo({ ...novo, combinados: e.target.value })} placeholder="O que ficou combinado (metas, prazos, apoio)" className={campo} />
          <label className="block text-xs font-semibold text-gray-500">Prazo<input type="date" value={novo.prazo} onChange={e => setNovo({ ...novo, prazo: e.target.value })} className={cn(campo, "mt-1")} /></label>
          <div className="flex gap-2"><button onClick={criar} className="rounded-lg bg-[#1a6b2f] px-3 py-1.5 text-xs font-bold text-white">Salvar</button><button onClick={() => setNovo(null)} className="rounded-lg bg-gray-500/10 px-3 py-1.5 text-xs font-semibold text-gray-600">Cancelar</button></div>
        </div>
      )}
      {erro && <p className="text-xs text-red-500">{erro}</p>}
      {lista.length === 0 && !semTabela && <p className="rounded-xl border border-dashed border-gray-300 p-6 text-center text-sm text-gray-500">Nenhum alinhamento registrado ainda.</p>}
      {lista.map(a => (
        <div key={a.id} className="rounded-xl border border-gray-200 bg-white p-4">
          <div className="flex items-start gap-2">
            <ClipboardCheck className="mt-0.5 h-4 w-4 shrink-0 text-gray-400" />
            <div className="mr-auto min-w-0"><p className="text-sm font-bold text-gray-900">{a.titulo}</p><p className="text-[11px] text-gray-500">{dataBR(a.data)}{a.prazo ? ` · prazo ${dataBR(a.prazo)}` : ""}</p></div>
            {admin ? (
              <select value={a.status} onChange={e => status(a, e.target.value as Alinh["status"])} className={cn("rounded-full border-0 px-2 py-0.5 text-[10px] font-bold", STATUS_AL[a.status].c)}>{Object.entries(STATUS_AL).map(([k, v]) => <option key={k} value={k}>{v.r}</option>)}</select>
            ) : <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold", STATUS_AL[a.status].c)}>{STATUS_AL[a.status].r}</span>}
            {admin && <button onClick={() => excluir(a)} aria-label="Excluir" className="text-gray-400 hover:text-red-500"><Trash2 className="h-4 w-4" /></button>}
          </div>
          {a.expectativas && <div className="mt-2"><p className="text-[10px] font-bold uppercase tracking-wide text-gray-400">A empresa espera</p><p className="whitespace-pre-line text-sm text-gray-700">{a.expectativas}</p></div>}
          {a.combinados && <div className="mt-2"><p className="text-[10px] font-bold uppercase tracking-wide text-gray-400">Combinado</p><p className="whitespace-pre-line text-sm text-gray-700">{a.combinados}</p></div>}
          <div className="mt-3 border-t border-gray-200 pt-2">
            {a.ciente_em && <p className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-emerald-600"><BadgeCheck className="h-3.5 w-3.5" />Ciente em {dataBR(a.ciente_em)}</p>}
            {proprio ? (
              <div className="flex gap-2">
                <input value={com[a.id] ?? a.comentario_colaborador ?? ""} onChange={e => setCom({ ...com, [a.id]: e.target.value })} placeholder="Seu comentário (opcional)" className={campo} />
                <button onClick={() => ciente(a)} className="shrink-0 rounded-lg bg-[#1a6b2f] px-3 text-xs font-bold text-white">{a.ciente_em ? "Atualizar" : "Estou ciente"}</button>
              </div>
            ) : a.comentario_colaborador ? <p className="text-xs text-gray-700"><strong>Comentário do colaborador:</strong> {a.comentario_colaborador}</p> : !a.ciente_em && <p className="text-[11px] text-gray-400">Aguardando o ciente do colaborador.</p>}
          </div>
        </div>
      ))}
    </section>
  );
}

export { User };
