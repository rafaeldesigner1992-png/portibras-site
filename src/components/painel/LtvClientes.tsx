import { useEffect, useMemo, useState, useCallback } from "react";
import { Plus, Pencil, Trash2, X, Loader2, Search, Trophy, AlertTriangle } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";
import {
  type ServicoAnterior, type ClienteBase, type LinhaLtv, type VendaLtv,
  TIPOS_SERVICO, carregarServicosAnteriores, carregarRankingLtv, montarLinha, vendaConta, classificarABC,
} from "@/lib/ltv";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const brlK = (n: number) => (Math.abs(n) >= 1000 ? `R$ ${(n / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil` : brl(n));
const dataBR = (d: string | null) => (d ? new Date(String(d).slice(0, 10) + "T00:00:00").toLocaleDateString("pt-BR") : "—");
const pct = (n: number | null) => (n === null ? "—" : `${n.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}%`);

const COR_CLASSE: Record<string, string> = {
  A: "bg-emerald-100 text-emerald-700", B: "bg-amber-100 text-amber-700", C: "bg-gray-100 text-gray-500", "-": "bg-gray-100 text-gray-400",
};

function Cartao({ titulo, valor, sub, destaque }: { titulo: string; valor: string; sub?: string; destaque?: boolean }) {
  return (
    <div className={cn("rounded-xl border px-3 py-2.5", destaque ? "border-emerald-200 bg-emerald-50" : "border-gray-100 bg-gray-50")}>
      <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">{titulo}</p>
      <p className={cn("mt-0.5 text-base font-bold tabular-nums", destaque ? "text-emerald-700" : "text-gray-900")}>{valor}</p>
      {sub && <p className="text-[11px] text-gray-500">{sub}</p>}
    </div>
  );
}

// ── Formulário de serviço anterior ────────────────────────────────────────────

function FormServico({ clienteId, inicial, onFechar, onSalvo }: {
  clienteId: string; inicial: ServicoAnterior | null; onFechar: () => void; onSalvo: () => void;
}) {
  const { usuario } = useAuth();
  const [f, setF] = useState({
    data_servico: inicial?.data_servico ?? "",
    tipo: inicial?.tipo ?? TIPOS_SERVICO[0],
    descricao: inicial?.descricao ?? "",
    valor: inicial ? String(inicial.valor).replace(".", ",") : "",
    custo: inicial ? String(inicial.custo).replace(".", ",") : "",
    observacoes: inicial?.observacoes ?? "",
  });
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const num = (s: string) => { const n = Number(String(s).replace(/\./g, "").replace(",", ".")); return Number.isFinite(n) ? n : NaN; };

  async function salvar() {
    setErro(null);
    if (!f.data_servico) return setErro("Informe a data do serviço.");
    const valor = num(f.valor || "0"), custo = num(f.custo || "0");
    if (!(valor >= 0) || !(custo >= 0)) return setErro("Valor e custo precisam ser números (ex.: 1.500,00).");
    if (valor === 0 && custo === 0) return setErro("Informe pelo menos o valor cobrado.");
    setSalvando(true);
    const dados = {
      cliente_id: clienteId, data_servico: f.data_servico, tipo: f.tipo || null, descricao: f.descricao.trim() || null,
      valor, custo, observacoes: f.observacoes.trim() || null,
    };
    const { error } = inicial
      ? await supabase.from("cliente_servicos_anteriores").update(dados).eq("id", inicial.id)
      : await supabase.from("cliente_servicos_anteriores").insert({ ...dados, criado_por: usuario?.nome ?? null });
    setSalvando(false);
    if (error) return setErro(`Não foi possível salvar: ${error.message}`);
    onSalvo();
  }

  const campo = "w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-base sm:text-sm focus:border-[#1a6b2f] focus:outline-none";
  const rotulo = "mb-1 block text-xs font-medium text-gray-600";
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-gray-100 px-5 py-3.5">
          <h3 className="font-bold text-gray-900">{inicial ? "Editar serviço anterior" : "Novo serviço anterior"}</h3>
          <button onClick={onFechar} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100"><X className="h-4 w-4" /></button>
        </div>
        <div className="space-y-3 px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="grid grid-cols-2 gap-3">
            <div><label className={rotulo}>Data do serviço *</label><input type="date" className={campo} value={f.data_servico} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setF({ ...f, data_servico: e.target.value })} /></div>
            <div><label className={rotulo}>Tipo</label>
              <select className={campo} value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })}>{TIPOS_SERVICO.map((t) => <option key={t}>{t}</option>)}</select></div>
          </div>
          <div><label className={rotulo}>O que foi feito</label><input className={campo} placeholder="Ex.: Troca de 12 portas corta-fogo, blocos A e B" value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className={rotulo}>Valor cobrado (R$) *</label><input inputMode="decimal" className={campo} placeholder="0,00" value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} /></div>
            <div><label className={rotulo}>Custo (R$)</label><input inputMode="decimal" className={campo} placeholder="material + mão de obra" value={f.custo} onChange={(e) => setF({ ...f, custo: e.target.value })} /></div>
          </div>
          <p className="-mt-1 text-[11px] text-gray-400">O custo é o que gastou com material, equipe e terceiros nesse serviço. Sem ele, a margem fica superestimada.</p>
          <div><label className={rotulo}>Observações</label><textarea rows={2} className={campo} value={f.observacoes} onChange={(e) => setF({ ...f, observacoes: e.target.value })} /></div>
          {erro && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{erro}</p>}
          <div className="flex justify-end gap-2 pt-1">
            <button onClick={onFechar} className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50">Cancelar</button>
            <button onClick={salvar} disabled={salvando} className="flex items-center gap-2 rounded-lg bg-[#1a6b2f] px-4 py-2 text-sm font-semibold text-white hover:bg-[#155a27] disabled:opacity-60">
              {salvando && <Loader2 className="h-4 w-4 animate-spin" />}Salvar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Aba "LTV" dentro do cliente ───────────────────────────────────────────────

export function AbaLtv({ cliente, vendas, custoDeslocamento }: {
  cliente: ClienteBase;
  vendas: { id: string; numero: string | number | null; valor_total: number | string | null; status: string | null; data_emissao: string | null }[];
  custoDeslocamento: number;
}) {
  const [manuais, setManuais] = useState<ServicoAnterior[]>([]);
  const [tabelaOk, setTabelaOk] = useState(true);
  const [carregando, setCarregando] = useState(true);
  const [form, setForm] = useState<{ aberto: boolean; item: ServicoAnterior | null }>({ aberto: false, item: null });

  const carregar = useCallback(async () => {
    const r = await carregarServicosAnteriores(cliente.id);
    setManuais(r.lista); setTabelaOk(r.tabelaOk); setCarregando(false);
  }, [cliente.id]);
  useEffect(() => { setCarregando(true); void carregar(); }, [carregar]);

  const vendasLtv: VendaLtv[] = useMemo(() => vendas.map((v) => ({ id: v.id, valor: Number(v.valor_total) || 0, data: v.data_emissao, status: v.status })), [vendas]);
  const l = useMemo(() => montarLinha(cliente, vendasLtv, custoDeslocamento, manuais), [cliente, vendasLtv, custoDeslocamento, manuais]);
  const anos = Object.entries(l.porAno).sort((a, b) => b[0].localeCompare(a[0]));
  const maxAno = Math.max(1, ...anos.map(([, v]) => v));

  type Item = { chave: string; data: string; titulo: string; sub: string; valor: number; origem: "ca" | "manual"; manual?: ServicoAnterior };
  const linhaTempo: Item[] = [
    ...vendas.filter((v) => vendaConta(v.status)).map<Item>((v) => ({
      chave: "ca" + v.id, data: String(v.data_emissao ?? "").slice(0, 10), titulo: `Venda ${v.numero ?? ""}`.trim(), sub: "Conta Azul", valor: Number(v.valor_total) || 0, origem: "ca",
    })),
    ...manuais.map<Item>((m) => ({
      chave: "m" + m.id, data: m.data_servico, titulo: m.descricao || m.tipo || "Serviço", sub: m.tipo ?? "Serviço anterior", valor: m.valor, origem: "manual", manual: m,
    })),
  ].sort((a, b) => b.data.localeCompare(a.data));

  async function excluir(m: ServicoAnterior) {
    if (!window.confirm(`Excluir este serviço de ${brl(m.valor)} (${dataBR(m.data_servico)})? Isso não pode ser desfeito.`)) return;
    const { error } = await supabase.from("cliente_servicos_anteriores").delete().eq("id", m.id);
    if (error) alert(`Não foi possível excluir: ${error.message}`); else void carregar();
  }

  return (
    <div className="space-y-3">
      {!tabelaOk && !carregando && (
        <div className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Para lançar serviços anteriores, rode no Supabase o arquivo <b>20261218_servicos_anteriores.sql</b>. Até lá o LTV mostra só o Conta Azul.</span>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Cartao destaque titulo="LTV (receita total)" valor={brl(l.receita)} sub={`${l.nServicos} serviço${l.nServicos !== 1 ? "s" : ""}`} />
        <Cartao titulo="Margem" valor={brl(l.margem)} sub={l.margemPct === null ? "—" : `${pct(l.margemPct)} da receita`} />
        <Cartao titulo="Ticket médio" valor={brl(l.ticket)} />
        <Cartao titulo="Cliente desde" valor={l.primeira ? dataBR(l.primeira) : "—"} sub={l.ultima ? `último: ${dataBR(l.ultima)}` : undefined} />
      </div>

      <div className="rounded-xl border border-gray-100 px-3 py-2.5 text-xs text-gray-600">
        <div className="flex justify-between"><span>Conta Azul ({l.nCA})</span><span className="tabular-nums">{brl(l.receitaCA)}</span></div>
        <div className="flex justify-between"><span>Serviços anteriores ({l.nManual})</span><span className="tabular-nums">{brl(l.receitaManual)}</span></div>
        <div className="mt-1 flex justify-between text-gray-500"><span>− Deslocamento rateado</span><span className="tabular-nums">{brl(l.custoDeslocamento)}</span></div>
        <div className="flex justify-between text-gray-500"><span>− Custo dos serviços anteriores</span><span className="tabular-nums">{brl(l.custoManual)}</span></div>
        {l.nCA > 0 && <p className="mt-1.5 text-[11px] text-gray-400">Vendas do Conta Azul não trazem custo de material e equipe; para uma margem exata nelas, o custo ainda precisa ser lançado.</p>}
      </div>

      {anos.length > 1 && (
        <div className="rounded-xl border border-gray-100 px-3 py-2.5">
          <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-gray-400">Receita por ano</p>
          {anos.map(([a, v]) => (
            <div key={a} className="mb-1 flex items-center gap-2 text-xs">
              <span className="w-9 text-gray-500">{a}</span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-gray-100"><div className="h-full rounded-full bg-[#1a6b2f]" style={{ width: `${(v / maxAno) * 100}%` }} /></div>
              <span className="w-24 text-right tabular-nums text-gray-700">{brl(v)}</span>
            </div>
          ))}
        </div>
      )}

      <button onClick={() => setForm({ aberto: true, item: null })} disabled={!tabelaOk}
        className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-[#1a6b2f] px-4 py-2.5 text-sm font-medium text-[#1a6b2f] transition-colors hover:bg-[#1a6b2f]/5 disabled:opacity-40">
        <Plus className="h-4 w-4" /> Adicionar serviço anterior
      </button>

      <p className="px-1 pt-1 text-[11px] font-semibold uppercase tracking-wide text-gray-400">Histórico completo</p>
      {carregando && <p className="py-4 text-center text-sm text-gray-400">Carregando...</p>}
      {!carregando && linhaTempo.length === 0 && <p className="py-4 text-center text-sm text-gray-400">Nenhum serviço registrado ainda</p>}
      {linhaTempo.map((i) => (
        <div key={i.chave} className={cn("rounded-lg border px-3 py-2.5", i.origem === "manual" ? "border-sky-100 bg-sky-50/50" : "border-emerald-100 bg-emerald-50/40")}>
          <div className="flex items-start justify-between gap-2">
            <p className="flex-1 text-sm font-medium text-gray-800">{i.titulo}</p>
            <span className="shrink-0 text-sm font-semibold text-gray-800 tabular-nums">{brl(i.valor)}</span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-gray-500">
            <span className={cn("rounded-full px-2 py-0.5 font-medium", i.origem === "manual" ? "bg-sky-100 text-sky-700" : "bg-emerald-100 text-emerald-700")}>{i.origem === "manual" ? "Manual" : "Conta Azul"}</span>
            <span>{i.sub}</span><span>{dataBR(i.data)}</span>
            {i.manual && i.manual.custo > 0 && <span>custo {brl(i.manual.custo)}</span>}
            {i.manual && (
              <span className="ml-auto flex gap-1">
                <button onClick={() => setForm({ aberto: true, item: i.manual! })} className="rounded p-1 text-gray-400 hover:bg-white hover:text-gray-700"><Pencil className="h-3.5 w-3.5" /></button>
                <button onClick={() => excluir(i.manual!)} className="rounded p-1 text-gray-400 hover:bg-white hover:text-red-600"><Trash2 className="h-3.5 w-3.5" /></button>
              </span>
            )}
          </div>
          {i.manual?.observacoes && <p className="mt-1 text-xs text-gray-500">{i.manual.observacoes}</p>}
        </div>
      ))}

      {form.aberto && (
        <FormServico clienteId={cliente.id} inicial={form.item} onFechar={() => setForm({ aberto: false, item: null })}
          onSalvo={() => { setForm({ aberto: false, item: null }); void carregar(); }} />
      )}
    </div>
  );
}

// ── Ranking geral (melhores clientes) ─────────────────────────────────────────

type Ordem = "receita" | "margem" | "margemPct" | "nServicos" | "ultima";

export function RankingLtv({ clientes, onAbrir }: { clientes: ClienteBase[]; onAbrir: (id: string) => void }) {
  const [linhas, setLinhas] = useState<LinhaLtv[] | null>(null);
  const [manualOk, setManualOk] = useState(true);
  const [ordem, setOrdem] = useState<Ordem>("receita");
  const [classe, setClasse] = useState<"todas" | "A" | "B" | "C">("todas");
  const [busca, setBusca] = useState("");

  useEffect(() => {
    let vivo = true;
    carregarRankingLtv(clientes).then((r) => { if (vivo) { setLinhas(r.linhas); setManualOk(r.tabelaManualOk); } }).catch(() => vivo && setLinhas([]));
    return () => { vivo = false; };
  }, [clientes]);

  const comReceita = useMemo(() => (linhas ?? []).filter((l) => l.receita > 0), [linhas]);
  const resumo = useMemo(() => {
    const total = comReceita.reduce((t, l) => t + l.receita, 0);
    const custo = comReceita.reduce((t, l) => t + l.custo, 0);
    const n = comReceita.reduce((t, l) => t + l.nServicos, 0);
    const top10 = [...comReceita].sort((a, b) => b.receita - a.receita).slice(0, 10).reduce((t, l) => t + l.receita, 0);
    return {
      total, custo, margem: total - custo, margemPct: total > 0 ? ((total - custo) / total) * 100 : null,
      clientes: comReceita.length, ltvMedio: comReceita.length ? total / comReceita.length : 0,
      ticket: n ? total / n : 0, concTop10: total > 0 ? (top10 / total) * 100 : 0,
      nA: comReceita.filter((l) => l.classe === "A").length,
    };
  }, [comReceita]);

  const porTipo = useMemo(() => {
    const m = new Map<string, { receita: number; n: number }>();
    comReceita.forEach((l) => { const k = l.tipo_edificio || "Não informado"; const a = m.get(k) ?? { receita: 0, n: 0 }; a.receita += l.receita; a.n += 1; m.set(k, a); });
    return [...m.entries()].sort((a, b) => b[1].receita - a[1].receita).slice(0, 6);
  }, [comReceita]);

  const lista = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const f = comReceita.filter((l) => (classe === "todas" || l.classe === classe) && (!q || l.nome.toLowerCase().includes(q)));
    const chave = (l: LinhaLtv) => ordem === "margemPct" ? (l.margemPct ?? -Infinity) : ordem === "ultima" ? Number((l.ultima ?? "").replace(/-/g, "")) : (l[ordem] as number);
    return f.sort((a, b) => chave(b) - chave(a));
  }, [comReceita, ordem, classe, busca]);

  if (linhas === null) return <div className="flex items-center justify-center gap-2 py-16 text-sm text-gray-400"><Loader2 className="h-4 w-4 animate-spin" />Calculando o LTV de cada cliente...</div>;

  const maxTipo = Math.max(1, ...porTipo.map(([, v]) => v.receita));
  return (
    <div className="space-y-4">
      {!manualOk && (
        <div className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Serviços anteriores ainda não habilitados: rode <b>20261218_servicos_anteriores.sql</b> no Supabase. O ranking usa só o Conta Azul.</span>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Cartao destaque titulo="LTV total" valor={brlK(resumo.total)} sub={`${resumo.clientes} clientes com receita`} />
        <Cartao titulo="LTV médio por cliente" valor={brlK(resumo.ltvMedio)} sub={`ticket médio ${brlK(resumo.ticket)}`} />
        <Cartao titulo="Margem" valor={brlK(resumo.margem)} sub={`${pct(resumo.margemPct)} · custos conhecidos`} />
        <Cartao titulo="Concentração" valor={pct(resumo.concTop10)} sub={`top 10 clientes · ${resumo.nA} na classe A`} />
      </div>

      {porTipo.length > 0 && (
        <div className="rounded-xl border border-gray-100 bg-white px-4 py-3">
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-gray-400">Receita por tipo de edificação</p>
          {porTipo.map(([t, v]) => (
            <div key={t} className="mb-1.5 flex items-center gap-2 text-xs">
              <span className="w-28 shrink-0 truncate text-gray-600">{t}</span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-gray-100"><div className="h-full rounded-full bg-[#1a6b2f]" style={{ width: `${(v.receita / maxTipo) * 100}%` }} /></div>
              <span className="w-20 shrink-0 text-right tabular-nums text-gray-700">{brlK(v.receita)}</span>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:max-w-xs">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input className="w-full rounded-lg border border-gray-200 bg-white py-2 pl-9 pr-3 text-sm focus:border-[#1a6b2f] focus:outline-none" placeholder="Buscar cliente..." value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
        <div className="flex gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {(["todas", "A", "B", "C"] as const).map((c) => (
            <button key={c} onClick={() => setClasse(c)} className={cn("shrink-0 rounded-full px-3 py-1.5 text-xs font-medium", classe === c ? "bg-[#1a6b2f] text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200")}>{c === "todas" ? "Todas" : `Classe ${c}`}</button>
          ))}
          <span className="mx-1 self-center text-gray-300">|</span>
          {([["receita", "LTV"], ["margem", "Margem R$"], ["margemPct", "Margem %"], ["nServicos", "Serviços"], ["ultima", "Mais recente"]] as const).map(([k, rot]) => (
            <button key={k} onClick={() => setOrdem(k)} className={cn("shrink-0 rounded-full px-3 py-1.5 text-xs font-medium", ordem === k ? "bg-gray-800 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200")}>{rot}</button>
          ))}
        </div>
      </div>
      <p className="-mt-2 text-[11px] text-gray-400">Classe A = clientes que somam 80% da receita · B = até 95% · C = o restante.</p>

      {lista.length === 0 && <p className="py-10 text-center text-sm text-gray-400">Nenhum cliente com receita para este filtro</p>}
      <div className="space-y-2">
        {lista.map((l, idx) => (
          <button key={l.cliente_id} onClick={() => onAbrir(l.cliente_id)} className="flex w-full items-center gap-3 rounded-xl border border-gray-100 bg-white px-3 py-3 text-left transition-colors hover:border-[#1a6b2f]/40 hover:bg-gray-50">
            <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold", idx < 3 && ordem === "receita" && classe === "todas" && !busca ? "bg-amber-100 text-amber-700" : "bg-gray-100 text-gray-500")}>
              {idx < 3 && ordem === "receita" && classe === "todas" && !busca ? <Trophy className="h-4 w-4" /> : idx + 1}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <p className="truncate text-sm font-semibold text-gray-900">{l.nome}</p>
                <span className={cn("shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold", COR_CLASSE[l.classe])}>{l.classe}</span>
              </div>
              <p className="truncate text-[11px] text-gray-500">{l.nServicos} serviço{l.nServicos !== 1 ? "s" : ""} · ticket {brlK(l.ticket)} · {l.ultima ? `último ${dataBR(l.ultima)}` : "sem data"}</p>
            </div>
            <div className="shrink-0 text-right">
              <p className="text-sm font-bold tabular-nums text-gray-900">{brl(l.receita)}</p>
              <p className={cn("text-[11px] tabular-nums", l.margem >= 0 ? "text-emerald-600" : "text-red-600")}>margem {pct(l.margemPct)}</p>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

export { classificarABC };
