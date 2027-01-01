import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Compass, Megaphone, Handshake, Truck, DollarSign, Plus, Pencil, Trash2, X, Loader2, Target, Flag, AlertTriangle, LayoutGrid, Lightbulb, CalendarCheck } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";
import { PainelVarredura } from "@/components/painel/MetasSetor";
import { QuadroMetas } from "@/components/painel/QuadroMetas";
import { AgendaAnual } from "@/components/painel/AgendaAnual";
import { OrcamentoPlanejamento } from "@/components/painel/OrcamentoPlanejamento";
import { MarketingInvestimento, CrescimentoContratos, SlaEntrega } from "@/components/painel/PlanejamentoModelos";

export const Route = createFileRoute("/painel/planejamento")({ component: PlanejamentoPage });

type Area = "marketing" | "comercial" | "logistica" | "financeiro";
type Tipo = "objetivo" | "meta" | "iniciativa" | "risco";
type Status = "ideia" | "planejado" | "andamento" | "concluido" | "bloqueado";
type Unid = "brl" | "numero" | "pct";
interface Item {
  id: string; ano: number; area: Area; tipo: Tipo; titulo: string; detalhe: string | null; responsavel: string | null;
  trimestre: number | null; status: Status; alvo: number | null; atual: number | null; unidade: Unid | null; ordem: number;
}

const AREAS: { id: Area; nome: string; icon: typeof Megaphone; cor: string; guia: string[] }[] = [
  { id: "marketing", nome: "Marketing", icon: Megaphone, cor: "#f97316", guia: [
    "Que imagem e posicionamento a PORTIBRAS quer ter no mercado em 2027?",
    "Quais canais trazem pedido de orçamento hoje e quais vale dobrar a aposta?",
    "Quantos contatos qualificados por mês o comercial precisa receber para bater a meta de vendas?",
    "Qual o orçamento de marketing e o custo aceitável por contato?" ] },
  { id: "comercial", nome: "Comercial", icon: Handshake, cor: "#8b5cf6", guia: [
    "Qual a meta de faturamento do ano e quanto vem de cliente novo, recorrente e manutenção preventiva?",
    "Qual a taxa de conversão de orçamento em venda hoje e qual queremos?",
    "Quais segmentos e regiões priorizar (condomínios, indústrias, etc.)?",
    "Como transformar serviço avulso em contrato recorrente?" ] },
  { id: "logistica", nome: "Logística", icon: Truck, cor: "#0ea5e9", guia: [
    "Qual a capacidade de atendimento por equipe e o que limita crescer (pessoas, veículos, material)?",
    "Como reduzir o custo médio por atendimento (rotas, pedágio, combustível)?",
    "Qual prazo médio entre venda e execução e qual o objetivo?",
    "Quais fornecedores e estoques são críticos?" ] },
  { id: "financeiro", nome: "Financeiro", icon: DollarSign, cor: "#10b981", guia: [
    "Qual o faturamento, o lucro e o piso de caixa (novo zero) desejados no fim de 2027?",
    "Qual o ponto de equilíbrio mensal e a margem mínima por pedido?",
    "Quanto de dívida quitar e em que ordem?",
    "Qual a retirada segura de pró-labore e como crescer a reserva?" ] },
];
const STATUS: Record<Status, { nome: string; cls: string }> = {
  ideia: { nome: "Ideia", cls: "bg-gray-100 text-gray-600" },
  planejado: { nome: "Planejado", cls: "bg-sky-100 text-sky-700" },
  andamento: { nome: "Em andamento", cls: "bg-amber-100 text-amber-700" },
  concluido: { nome: "Concluído", cls: "bg-emerald-100 text-emerald-700" },
  bloqueado: { nome: "Bloqueado", cls: "bg-red-100 text-red-700" },
};
const TIPOS: Record<Tipo, { plural: string; novo: string; icon: typeof Target; ajuda: string }> = {
  objetivo: { plural: "Objetivos", novo: "Novo objetivo", icon: Compass, ajuda: "Onde queremos chegar em 2027, em uma frase." },
  meta: { plural: "Metas (números)", novo: "Nova meta", icon: Target, ajuda: "Resultado que queremos medir em 2027: o valor alvo." },
  iniciativa: { plural: "Iniciativas (plano de ação)", novo: "Nova iniciativa", icon: Flag, ajuda: "O que será feito, por quem e em qual trimestre." },
  risco: { plural: "Riscos e premissas", novo: "Novo risco ou premissa", icon: AlertTriangle, ajuda: "O que pode atrapalhar ou o que estamos assumindo como verdade." },
};
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const fmt = (n: number | null, u: Unid | null) => (n === null ? "—" : u === "brl" ? brl(n) : u === "pct" ? `${n.toLocaleString("pt-BR")}%` : n.toLocaleString("pt-BR"));
const num = (s: string) => { const t = s.trim(); if (!t) return null; const v = Number(t.replace(/\./g, "").replace(",", ".")); return Number.isFinite(v) ? v : null; };

function PlanejamentoPage() {
  const { usuario } = useAuth();
  const [ano, setAno] = useState(2027);
  const [aba, setAba] = useState<"geral" | "agenda" | Area>("geral");
  const [itens, setItens] = useState<Item[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [semTabela, setSemTabela] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [edicao, setEdicao] = useState<Partial<Item> | null>(null);
  const [membros, setMembros] = useState<string[]>([]);

  const carregar = useCallback(async () => {
    setCarregando(true); setErro(null);
    const { data, error } = await supabase.from("planejamento_itens").select("*").eq("ano", ano).order("ordem").order("criado_em");
    if (error) { if (/planejamento_itens|relation|schema cache/i.test(error.message)) setSemTabela(true); else setErro(error.message); setItens([]); }
    else { setSemTabela(false); setItens((data ?? []) as Item[]); }
    setCarregando(false);
  }, [ano]);
  useEffect(() => { carregar(); }, [carregar]);
  // Pessoas já cadastradas no sistema: usuários ativos e membros da equipe (sem repetir nomes)
  useEffect(() => {
    (async () => {
      const [u, m] = await Promise.all([
        supabase.from("usuarios").select("nome, ativo").limit(500),
        supabase.from("equipe_membros").select("nome, tipo, situacao").limit(500),
      ]);
      const nomes = [
        ...(u.data ?? []).filter((x: { ativo: boolean | null }) => x.ativo !== false).map((x: { nome: string }) => x.nome),
        ...(m.data ?? []).filter((x: { tipo: string; situacao: string }) => x.tipo === "pessoa" && x.situacao !== "pausado").map((x: { nome: string }) => x.nome),
      ].map((n) => String(n ?? "").trim()).filter(Boolean);
      const vistos = new Set<string>();
      setMembros(nomes.filter((n) => { const k = n.toLowerCase(); if (vistos.has(k)) return false; vistos.add(k); return true; }).sort((a, b) => a.localeCompare(b, "pt-BR")));
    })();
  }, []);

  async function salvar(i: Partial<Item>) {
    const base = { titulo: (i.titulo ?? "").trim(), detalhe: i.detalhe?.trim() || null, responsavel: i.responsavel?.trim() || null, trimestre: i.trimestre ?? null, status: i.status ?? "planejado", alvo: i.alvo ?? null, atual: i.atual ?? null, unidade: i.unidade ?? null, atualizado_em: new Date().toISOString() };
    if (!base.titulo) return;
    const r = i.id
      ? await supabase.from("planejamento_itens").update(base).eq("id", i.id)
      : await supabase.from("planejamento_itens").insert({ ...base, ano, area: i.area, tipo: i.tipo, ordem: itens.filter((x) => x.area === i.area && x.tipo === i.tipo).length });
    if (r.error) { setErro(r.error.message); return; }
    setEdicao(null); carregar();
  }
  async function apagar(i: Item) {
    if (!window.confirm(`Apagar "${i.titulo}"?`)) return;
    const r = await supabase.from("planejamento_itens").delete().eq("id", i.id);
    if (r.error) setErro(r.error.message); else carregar();
  }
  async function mudarStatus(i: Item, status: Status) {
    setItens((l) => l.map((x) => (x.id === i.id ? { ...x, status } : x)));
    const r = await supabase.from("planejamento_itens").update({ status, atualizado_em: new Date().toISOString() }).eq("id", i.id);
    if (r.error) { setErro(r.error.message); carregar(); }
  }

  const resumo = useMemo(() => AREAS.map((a) => {
    const l = itens.filter((i) => i.area === a.id);
    const metas = l.filter((i) => i.tipo === "meta");
    const ini = l.filter((i) => i.tipo === "iniciativa");
    return { ...a, objetivos: l.filter((i) => i.tipo === "objetivo"), metas, ini, feitas: ini.filter((i) => i.status === "concluido").length, progresso: ini.length ? Math.round((ini.filter((i) => i.status === "concluido").length / ini.length) * 100) : null };
  }), [itens]);

  if (usuario && usuario.perfil !== "admin") return <div className="p-6 text-sm text-gray-600">O planejamento estratégico é restrito à administração.</div>;

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-gray-900"><Compass className="h-5 w-5 text-orange-500" /> Planejamento estratégico {ano}</h1>
          <p className="mt-1 text-sm text-gray-500">Um só lugar para definir o que a empresa quer em {ano}: objetivos, metas, plano de ação e riscos de cada área.</p>
        </div>
        <select value={ano} onChange={(e) => setAno(Number(e.target.value))} className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm">
          {[2026, 2027, 2028].map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
      </div>

      {semTabela && <div className="rounded-xl bg-amber-50 p-4 text-sm text-amber-800">Falta criar a tabela no Supabase. Rode uma vez o arquivo <code>supabase/migrations/20261224_planejamento_estrategico.sql</code> no SQL Editor e atualize esta página.</div>}
      {erro && <div className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{erro}</div>}

      <div className="flex gap-1 overflow-x-auto rounded-xl bg-gray-100 p-1">
        <Aba ativo={aba === "geral"} onClick={() => setAba("geral")} icon={LayoutGrid} nome="Visão geral" />
        <Aba ativo={aba === "agenda"} onClick={() => setAba("agenda")} icon={CalendarCheck} nome="Agenda do ano" />
        {AREAS.map((a) => <Aba key={a.id} ativo={aba === a.id} onClick={() => setAba(a.id)} icon={a.icon} nome={a.nome} />)}
      </div>

      {carregando ? <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-gray-400" /></div> : aba === "agenda" ? <AgendaAnual ano={ano} /> : aba === "geral" ? (
        <VisaoGeral resumo={resumo} abrir={setAba} quadro={<><PainelVarredura /><QuadroMetas ano={ano} itens={itens} abrir={setAba} /></>} />
      ) : (
        <PaginaArea ano={ano} membros={membros} area={AREAS.find((a) => a.id === aba)!} itens={itens.filter((i) => i.area === aba)} novo={(tipo) => setEdicao({ area: aba, tipo, status: "planejado", unidade: tipo === "meta" ? "brl" : null })} editar={setEdicao} apagar={apagar} mudarStatus={mudarStatus} desabilitado={semTabela} />
      )}

      {edicao && <Editor item={edicao} membros={membros} fechar={() => setEdicao(null)} salvar={salvar} />}
    </div>
  );
}

function Aba({ ativo, onClick, icon: Icon, nome }: { ativo: boolean; onClick: () => void; icon: typeof Megaphone; nome: string }) {
  return <button onClick={onClick} className={cn("flex shrink-0 items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold", ativo ? "bg-white text-gray-900 shadow-sm" : "text-gray-500 hover:text-gray-800")}><Icon className="h-4 w-4" /> {nome}</button>;
}

function VisaoGeral({ resumo, abrir, quadro }: { resumo: ResumoItem[]; abrir: (a: Area) => void; quadro: React.ReactNode }) {
  const trimestres = [1, 2, 3, 4];
  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {resumo.map((a) => (
          <button key={a.id} onClick={() => abrir(a.id)} className="rounded-2xl bg-[#0d0d11] p-5 text-left text-white ring-1 ring-white/5 transition hover:ring-white/20">
            <div className="flex items-center gap-2"><span className="flex h-8 w-8 items-center justify-center rounded-lg" style={{ background: `${a.cor}33`, color: a.cor }}><a.icon className="h-4 w-4" /></span><b>{a.nome}</b></div>
            <p className="mt-4 line-clamp-2 min-h-[2.5rem] text-sm text-white/70">{a.objetivos[0]?.titulo ?? "Objetivo ainda não definido"}</p>
            <div className="mt-4 h-1.5 rounded-full bg-white/10"><div className="h-full rounded-full" style={{ width: `${a.progresso ?? 0}%`, background: a.cor }} /></div>
            <div className="mt-2 flex justify-between text-xs text-white/50"><span>{a.metas.length} meta(s)</span><span>{a.feitas}/{a.ini.length} iniciativas{a.progresso !== null ? ` · ${a.progresso}%` : ""}</span></div>
          </button>
        ))}
      </div>
      {quadro}
      <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
        <p className="mb-3 text-[11px] font-semibold uppercase tracking-wide text-gray-400">Linha do tempo das iniciativas</p>
        <div className="grid gap-3 md:grid-cols-4">
          {trimestres.map((t) => (
            <div key={t} className="rounded-xl bg-gray-50 p-3">
              <p className="text-xs font-bold text-gray-700">{t}º trimestre</p>
              <ul className="mt-2 space-y-1.5">
                {resumo.flatMap((a) => a.ini.filter((i) => i.trimestre === t).map((i) => ({ i, a }))).map(({ i, a }) => (
                  <li key={i.id} className="flex items-start gap-2 text-xs text-gray-700"><span className="mt-1 h-2 w-2 shrink-0 rounded-full" style={{ background: a.cor }} /><span className={i.status === "concluido" ? "line-through opacity-60" : ""}>{i.titulo}</span></li>
                ))}
              </ul>
              {resumo.every((a) => !a.ini.some((i) => i.trimestre === t)) && <p className="mt-2 text-xs text-gray-400">Nada planejado.</p>}
            </div>
          ))}
        </div>
        {resumo.some((a) => a.ini.some((i) => !i.trimestre)) && <p className="mt-3 text-xs text-gray-500">Iniciativas sem trimestre definido não aparecem aqui.</p>}
      </div>
      <p className="text-sm text-gray-500">Comece pelo <b>Financeiro</b> (o orçamento 2027 está em <Link to="/painel/financeiro" className="text-orange-600 underline">Financeiro → Dashboard</Link>), depois defina as metas de Comercial, Marketing e Logística a partir dele.</p>
    </div>
  );
}
type ResumoItem = { id: Area; nome: string; icon: typeof Megaphone; cor: string; objetivos: Item[]; metas: Item[]; ini: Item[]; feitas: number; progresso: number | null };

function PaginaArea({ ano, membros, area, itens, novo, editar, apagar, mudarStatus, desabilitado }: { ano: number; membros: string[]; area: (typeof AREAS)[number]; itens: Item[]; novo: (t: Tipo) => void; editar: (i: Item) => void; apagar: (i: Item) => void; mudarStatus: (i: Item, s: Status) => void; desabilitado: boolean }) {
  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
        <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-gray-400"><Lightbulb className="h-3.5 w-3.5" /> Perguntas para guiar o planejamento de {area.nome}</p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-gray-600">{area.guia.map((g) => <li key={g}>{g}</li>)}</ul>
      </div>
      {area.id === "financeiro" && <OrcamentoPlanejamento ano={ano} />}
      {area.id === "marketing" && <MarketingInvestimento ano={ano} />}
      {area.id === "comercial" && <CrescimentoContratos ano={ano} />}
      {area.id === "logistica" && <SlaEntrega ano={ano} membros={membros} />}
      {(Object.keys(TIPOS) as Tipo[]).map((tipo) => {
        const T = TIPOS[tipo], lista = itens.filter((i) => i.tipo === tipo);
        return (
          <section key={tipo} className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div><h2 className="flex items-center gap-2 text-sm font-bold text-gray-900"><T.icon className="h-4 w-4" style={{ color: area.cor }} /> {T.plural}</h2><p className="text-xs text-gray-500">{T.ajuda}</p></div>
              <button disabled={desabilitado} onClick={() => novo(tipo)} className="flex items-center gap-1.5 rounded-lg bg-gray-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-gray-700 disabled:opacity-40"><Plus className="h-3.5 w-3.5" /> {T.novo}</button>
            </div>
            {lista.length === 0 ? <p className="mt-3 text-sm text-gray-400">Nada cadastrado ainda.</p> : (
              <ul className="mt-3 divide-y divide-gray-100">
                {lista.map((i) => (
                  <li key={i.id} className="py-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold text-gray-900">{i.titulo}</p>
                        {i.detalhe && <p className="mt-0.5 whitespace-pre-line text-sm text-gray-600">{i.detalhe}</p>}
                        <p className="mt-1 text-xs text-gray-500">{[i.responsavel && `Responsável: ${i.responsavel}`, i.trimestre && `${i.trimestre}º trimestre`].filter(Boolean).join(" · ")}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {tipo !== "objetivo" && (
                          <select value={i.status} onChange={(e) => mudarStatus(i, e.target.value as Status)} className={cn("rounded-full px-2.5 py-1 text-xs font-semibold outline-none", STATUS[i.status].cls)}>
                            {(Object.keys(STATUS) as Status[]).map((s) => <option key={s} value={s}>{STATUS[s].nome}</option>)}
                          </select>
                        )}
                        <button onClick={() => editar(i)} className="rounded-md p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700" aria-label="Editar"><Pencil className="h-3.5 w-3.5" /></button>
                        <button onClick={() => apagar(i)} className="rounded-md p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-600" aria-label="Apagar"><Trash2 className="h-3.5 w-3.5" /></button>
                      </div>
                    </div>
                    {tipo === "meta" && <p className="mt-1.5 text-sm font-semibold" style={{ color: area.cor }}>Alvo: {fmt(i.alvo, i.unidade)}</p>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

function Editor({ item, membros, fechar, salvar }: { item: Partial<Item>; membros: string[]; fechar: () => void; salvar: (i: Partial<Item>) => void }) {
  const [f, setF] = useState({ titulo: item.titulo ?? "", detalhe: item.detalhe ?? "", responsavel: item.responsavel ?? "", trimestre: item.trimestre ? String(item.trimestre) : "", status: (item.status ?? "planejado") as Status, alvo: item.alvo != null ? String(item.alvo).replace(".", ",") : "", unidade: (item.unidade ?? "brl") as Unid });
  const tipo = item.tipo!;
  const campo = "mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:border-orange-400";
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" onClick={fechar}>
      <div className="max-h-[92vh] w-full max-w-lg overflow-auto rounded-t-2xl bg-white p-5 sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between"><h3 className="font-bold text-gray-900">{item.id ? "Editar" : TIPOS[tipo].novo}</h3><button onClick={fechar} aria-label="Fechar"><X className="h-5 w-5 text-gray-400" /></button></div>
        <div className="mt-4 space-y-3 text-sm">
          <label className="block text-gray-600">Título<input autoFocus value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} className={campo} /></label>
          <label className="block text-gray-600">Detalhes<textarea rows={3} value={f.detalhe} onChange={(e) => setF({ ...f, detalhe: e.target.value })} className={campo} /></label>
          {tipo === "meta" && (
            <div className="grid grid-cols-2 gap-2">
              <label className="block text-gray-600">Unidade<select value={f.unidade} onChange={(e) => setF({ ...f, unidade: e.target.value as Unid })} className={campo}><option value="brl">R$</option><option value="numero">Número</option><option value="pct">%</option></select></label>
              <label className="block text-gray-600">Alvo<input value={f.alvo} onChange={(e) => setF({ ...f, alvo: e.target.value })} inputMode="decimal" className={campo} /></label>
            </div>
          )}
          {(tipo === "iniciativa" || tipo === "meta") && (
            <div className="grid grid-cols-2 gap-2">
              <label className="block text-gray-600">Responsável<select value={f.responsavel} onChange={(e) => setF({ ...f, responsavel: e.target.value })} className={campo}>
                <option value="">Sem responsável</option>
                {f.responsavel && !membros.includes(f.responsavel) && <option value={f.responsavel}>{f.responsavel}</option>}
                {membros.map((m) => <option key={m} value={m}>{m}</option>)}
              </select></label>
              <label className="block text-gray-600">Trimestre<select value={f.trimestre} onChange={(e) => setF({ ...f, trimestre: e.target.value })} className={campo}><option value="">Sem prazo</option>{[1, 2, 3, 4].map((t) => <option key={t} value={t}>{t}º trimestre</option>)}</select></label>
            </div>
          )}
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button onClick={fechar} className="rounded-lg px-4 py-2 text-sm text-gray-600 hover:bg-gray-100">Cancelar</button>
          <button onClick={() => salvar({ ...item, titulo: f.titulo, detalhe: f.detalhe, responsavel: f.responsavel, trimestre: f.trimestre ? Number(f.trimestre) : null, status: f.status, alvo: tipo === "meta" ? num(f.alvo) : null, unidade: tipo === "meta" ? f.unidade : null })} className="rounded-lg bg-orange-500 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-400">Salvar</button>
        </div>
      </div>
    </div>
  );
}
