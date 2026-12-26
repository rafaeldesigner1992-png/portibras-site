import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarPlus, Camera, Check, CheckCircle2, Copy, Link2, Loader2, MapPin, MessageCircle, PackageCheck, Pencil, Phone, Plus, Trash2, Truck, User, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { hojeISO } from "@/lib/planoEntrega";
import { COLUNAS_ENTREGA, dataBR, dataHoraBR, horaBR, linkEntrega, type Entrega, type Lote } from "@/lib/entregas";

const campo = "w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 outline-none focus:border-[#1a6b2f]";
const ROT = "block text-xs font-semibold text-gray-600";

async function copiar(texto: string) {
  try { await navigator.clipboard.writeText(texto); return true; }
  catch {
    const t = document.createElement("textarea"); t.value = texto; document.body.appendChild(t); t.select();
    const ok = document.execCommand("copy"); t.remove(); return ok;
  }
}

export interface PedidoParaEntrega {
  id: string; cliente_nome: string | null; cliente_empresa: string | null; cliente_endereco: string | null; cliente_telefone: string | null;
}
export interface ItemMaterial { nome: string; quantidade: number; unidade: string }

// ─── Link pronto para copiar / enviar ────────────────────────────────────────
function CaixaLink({ token, resumo }: { token: string; resumo: string }) {
  const [ok, setOk] = useState(false);
  const url = linkEntrega(token);
  return (
    <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
      <p className="flex items-center gap-1.5 text-xs font-bold text-emerald-800"><Link2 className="h-3.5 w-3.5" />Link de entrega</p>
      <p className="break-all rounded-lg bg-white px-2.5 py-2 text-[11px] text-gray-600">{url}</p>
      <div className="flex gap-2">
        <button onClick={async () => { setOk(await copiar(url)); setTimeout(() => setOk(false), 2000); }}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#1a6b2f] px-3 py-2 text-xs font-bold text-white">
          {ok ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}{ok ? "Copiado" : "Copiar link"}
        </button>
        <a href={`https://wa.me/?text=${encodeURIComponent(`Entrega PORTIBRAS — ${resumo}\n${url}`)}`} target="_blank" rel="noopener noreferrer"
          className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white"><MessageCircle className="h-3.5 w-3.5" />WhatsApp</a>
      </div>
      <p className="text-[11px] text-emerald-800/80">O link só abre enquanto houver entrega em aberto nele.</p>
    </div>
  );
}

// ─── Formulário: agendar / editar entrega ────────────────────────────────────
export function ModalEntrega({ pedido, materiais, editar, onFechar, onSalvo }: {
  pedido?: PedidoParaEntrega | null; materiais?: ItemMaterial[]; editar?: Entrega | null; onFechar: () => void; onSalvo: () => void;
}) {
  const nomePedido = pedido ? (pedido.cliente_empresa || pedido.cliente_nome || "") : "";
  const itensPadrao = (materiais ?? []).map(m => `${m.quantidade} ${m.unidade} · ${m.nome}`).join("\n");
  const [f, setF] = useState({
    cliente_nome: editar?.cliente_nome ?? nomePedido,
    endereco: editar?.endereco ?? pedido?.cliente_endereco ?? "",
    contato_nome: editar?.contato_nome ?? "",
    contato_tel: editar?.contato_tel ?? pedido?.cliente_telefone ?? "",
    recomendacao: editar?.recomendacao ?? "",
    itens: editar?.itens ?? itensPadrao,
    data: editar?.data_agendada ?? hojeISO(),
    hora: editar?.hora_agendada?.slice(0, 5) ?? "",
  });
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [lote, setLote] = useState<Lote | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF(x => ({ ...x, [k]: e.target.value }));

  async function salvar() {
    if (!f.cliente_nome.trim()) return setErro("Informe o cliente.");
    if (!f.endereco.trim()) return setErro("Informe o endereço de entrega.");
    if (!f.data) return setErro("Informe a data da entrega.");
    setSalvando(true); setErro(null);
    const campos = {
      cliente_nome: f.cliente_nome.trim(), endereco: f.endereco.trim(), contato_nome: f.contato_nome.trim() || null, contato_tel: f.contato_tel.trim() || null,
      recomendacao: f.recomendacao.trim() || null, itens: f.itens.trim() || null, data_agendada: f.data, hora_agendada: f.hora || null,
    };
    if (editar) {
      const { error } = await supabase.from("entregas").update(campos).eq("id", editar.id);
      setSalvando(false);
      if (error) return setErro("Não consegui salvar: " + error.message);
      onSalvo(); onFechar(); return;
    }
    const { data: l, error: e1 } = await supabase.from("entrega_lotes").insert({ titulo: campos.cliente_nome }).select("id, token, titulo").single();
    if (e1 || !l) { setSalvando(false); return setErro("Não consegui criar o link: " + (e1?.message ?? "")); }
    const { data: u } = await supabase.auth.getUser();
    const { error: e2 } = await supabase.from("entregas").insert({ ...campos, pedido_id: pedido?.id ?? null, lote_id: l.id, criado_por: u.user?.id ?? null });
    setSalvando(false);
    if (e2) return setErro("Não consegui agendar: " + e2.message);
    setLote(l as Lote); onSalvo();
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" onClick={onFechar}>
      <div className="flex max-h-[92vh] w-full max-w-lg flex-col rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
          <p className="flex items-center gap-2 text-sm font-bold text-gray-900"><Truck className="h-4 w-4 text-[#1a6b2f]" />{editar ? "Editar entrega" : "Agendar entrega"}</p>
          <button onClick={onFechar} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100"><X className="h-4 w-4" /></button>
        </div>

        {lote ? (
          <div className="space-y-3 overflow-y-auto p-5">
            <p className="flex items-center gap-2 text-sm font-bold text-emerald-700"><CheckCircle2 className="h-5 w-5" />Entrega agendada para {dataBR(f.data)}{f.hora ? ` às ${f.hora}` : ""}</p>
            <CaixaLink token={lote.token} resumo={f.cliente_nome} />
            <p className="text-xs text-gray-500">Para juntar várias entregas no mesmo link, use a aba <strong>Entregas</strong> da Logística.</p>
            <button onClick={onFechar} className="w-full rounded-lg bg-gray-100 py-2.5 text-sm font-semibold text-gray-700">Fechar</button>
          </div>
        ) : (
          <>
            <div className="space-y-3 overflow-y-auto p-5">
              <label className={ROT}>Cliente / destinatário *<input value={f.cliente_nome} onChange={set("cliente_nome")} className={cn(campo, "mt-1")} /></label>
              <div className="grid grid-cols-2 gap-3">
                <label className={ROT}>Data *<input type="date" value={f.data} onChange={set("data")} className={cn(campo, "mt-1")} /></label>
                <label className={ROT}>Hora<input type="time" value={f.hora} onChange={set("hora")} className={cn(campo, "mt-1")} /></label>
              </div>
              <label className={ROT}>Endereço de entrega *<textarea rows={2} value={f.endereco} onChange={set("endereco")} className={cn(campo, "mt-1")} /></label>
              <div className="grid grid-cols-2 gap-3">
                <label className={ROT}>Quem vai receber<input value={f.contato_nome} onChange={set("contato_nome")} placeholder="Nome" className={cn(campo, "mt-1")} /></label>
                <label className={ROT}>Telefone<input value={f.contato_tel} onChange={set("contato_tel")} placeholder="(00) 00000-0000" className={cn(campo, "mt-1")} /></label>
              </div>
              <label className={ROT}>Recomendação de entrega<input value={f.recomendacao} onChange={set("recomendacao")} placeholder="Ex.: entregar na portaria" className={cn(campo, "mt-1")} /></label>
              <label className={ROT}>Materiais<textarea rows={3} value={f.itens} onChange={set("itens")} placeholder="O que será entregue" className={cn(campo, "mt-1")} /></label>
              {erro && <p className="rounded-lg bg-red-50 p-2.5 text-xs font-medium text-red-600">{erro}</p>}
            </div>
            <div className="flex gap-2 border-t border-gray-100 px-5 py-4">
              <button onClick={onFechar} className="rounded-lg border border-gray-200 px-4 py-2.5 text-sm font-medium text-gray-600">Cancelar</button>
              <button onClick={salvar} disabled={salvando} className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#1a6b2f] py-2.5 text-sm font-bold text-white disabled:opacity-60">
                {salvando && <Loader2 className="h-4 w-4 animate-spin" />}{editar ? "Salvar" : "Agendar e gerar link"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

const STATUS_COR: Record<Entrega["status"], string> = { agendada: "bg-amber-100 text-amber-700", entregue: "bg-emerald-100 text-emerald-700", cancelada: "bg-gray-100 text-gray-500" };
const STATUS_ROT: Record<Entrega["status"], string> = { agendada: "Agendada", entregue: "Entregue", cancelada: "Cancelada" };

// ─── Dentro do card do pedido (só aparece em "Apenas fornecimento") ──────────
export function AgendarEntrega({ pedido, materiais }: { pedido: PedidoParaEntrega; materiais: ItemMaterial[] }) {
  const [lista, setLista] = useState<Entrega[]>([]);
  const [semTabela, setSemTabela] = useState(false);
  const [modal, setModal] = useState(false);
  const [tokens, setTokens] = useState<Record<string, string>>({});
  const carregar = useCallback(async () => {
    const { data, error } = await supabase.from("entregas").select(COLUNAS_ENTREGA).eq("pedido_id", pedido.id).order("data_agendada", { ascending: false });
    if (error) { setSemTabela(true); return; }
    setSemTabela(false); setLista((data ?? []) as Entrega[]);
    const ids = [...new Set((data ?? []).map(e => e.lote_id).filter(Boolean))] as string[];
    if (ids.length) {
      const { data: ls } = await supabase.from("entrega_lotes").select("id, token").in("id", ids);
      setTokens(Object.fromEntries((ls ?? []).map(l => [l.id, l.token])));
    }
  }, [pedido.id]);
  useEffect(() => { void carregar(); }, [carregar]);

  return (
    <div className="rounded-xl border border-gray-100 bg-gray-50 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[9px] font-semibold uppercase tracking-widest text-gray-400"><Truck className="h-3 w-3" />Entrega dos materiais</p>
        <button onClick={() => setModal(true)} className="flex items-center gap-1.5 rounded-lg bg-[#1a6b2f] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#155824]"><CalendarPlus className="h-3.5 w-3.5" />Agendar entrega</button>
      </div>
      {semTabela && <p className="text-xs text-amber-600">Falta rodar o SQL <strong>20270101_entregas.sql</strong> no Supabase.</p>}
      {!semTabela && lista.length === 0 && <p className="text-xs text-gray-400">Nenhuma entrega agendada para este pedido.</p>}
      <ul className="space-y-1.5">
        {lista.map(e => (
          <li key={e.id} className="flex items-center gap-2 rounded-lg bg-white px-3 py-2 text-xs ring-1 ring-gray-100">
            <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold", STATUS_COR[e.status])}>{STATUS_ROT[e.status]}</span>
            <span className="flex-1 truncate text-gray-700">{dataBR(e.data_agendada)}{e.hora_agendada ? ` · ${horaBR(e.hora_agendada)}` : ""}{e.status === "entregue" && e.recebido_por ? ` · recebido por ${e.recebido_por}` : ""}</span>
            {e.status === "agendada" && e.lote_id && tokens[e.lote_id] && (
              <button onClick={() => copiar(linkEntrega(tokens[e.lote_id!]))} title="Copiar link" className="flex items-center gap-1 rounded-md px-2 py-1 font-semibold text-[#1a6b2f] hover:bg-[#1a6b2f]/10"><Copy className="h-3 w-3" />Link</button>
            )}
          </li>
        ))}
      </ul>
      {modal && <ModalEntrega pedido={pedido} materiais={materiais} onFechar={() => setModal(false)} onSalvo={() => void carregar()} />}
    </div>
  );
}

// ─── Aba "Entregas" da Logística ─────────────────────────────────────────────
type Filtro = "agendadas" | "entregues" | "todas";

export function EntregasAba() {
  const [lista, setLista] = useState<Entrega[]>([]);
  const [tokens, setTokens] = useState<Record<string, string>>({});
  const [carregando, setCarregando] = useState(true);
  const [semTabela, setSemTabela] = useState(false);
  const [filtro, setFiltro] = useState<Filtro>("agendadas");
  const [sel, setSel] = useState<string[]>([]);
  const [modal, setModal] = useState<{ editar?: Entrega } | null>(null);
  const [comprovante, setComprovante] = useState<{ e: Entrega; fotos: string[] | null } | null>(null);
  const [linkNovo, setLinkNovo] = useState<{ token: string; resumo: string } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    const { data, error } = await supabase.from("entregas").select(COLUNAS_ENTREGA).order("data_agendada", { ascending: true }).order("hora_agendada", { ascending: true, nullsFirst: false });
    if (error) { setSemTabela(true); setCarregando(false); return; }
    setSemTabela(false); setLista((data ?? []) as Entrega[]);
    const ids = [...new Set((data ?? []).map(e => e.lote_id).filter(Boolean))] as string[];
    if (ids.length) {
      const { data: ls } = await supabase.from("entrega_lotes").select("id, token").in("id", ids);
      setTokens(Object.fromEntries((ls ?? []).map(l => [l.id, l.token])));
    }
    setCarregando(false);
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  const visiveis = useMemo(() => lista.filter(e => filtro === "todas" ? true : filtro === "agendadas" ? e.status === "agendada" : e.status === "entregue")
    .sort((a, b) => filtro === "entregues" ? (b.entregue_em ?? "").localeCompare(a.entregue_em ?? "") : a.data_agendada.localeCompare(b.data_agendada)), [lista, filtro]);
  const grupos = useMemo(() => {
    const m = new Map<string, Entrega[]>();
    visiveis.forEach(e => { const k = filtro === "entregues" ? (e.entregue_em ?? e.data_agendada).slice(0, 10) : e.data_agendada; m.set(k, [...(m.get(k) ?? []), e]); });
    return [...m.entries()];
  }, [visiveis, filtro]);
  const nAgendadas = lista.filter(e => e.status === "agendada").length;
  const hoje = hojeISO();

  function aviso(t: string) { setMsg(t); setTimeout(() => setMsg(null), 3500); }

  async function agrupar() {
    const escolhidas = lista.filter(e => sel.includes(e.id) && e.status === "agendada");
    if (escolhidas.length < 1) return;
    const titulo = escolhidas.length === 1 ? escolhidas[0].cliente_nome : `${escolhidas.length} entregas`;
    const { data: l, error } = await supabase.from("entrega_lotes").insert({ titulo }).select("id, token").single();
    if (error || !l) return aviso("Não consegui criar o link: " + (error?.message ?? ""));
    const { error: e2 } = await supabase.from("entregas").update({ lote_id: l.id }).in("id", escolhidas.map(e => e.id));
    if (e2) return aviso("Não consegui agrupar: " + e2.message);
    setSel([]); setLinkNovo({ token: l.token, resumo: titulo }); await carregar();
  }
  async function cancelar(e: Entrega) { if (confirm(`Cancelar a entrega de "${e.cliente_nome}"? O link deixa de mostrá-la.`)) { await supabase.from("entregas").update({ status: "cancelada" }).eq("id", e.id); await carregar(); } }
  async function excluir(e: Entrega) { if (confirm(`Excluir o registro da entrega de "${e.cliente_nome}"? Isso apaga também as fotos.`)) { await supabase.from("entregas").delete().eq("id", e.id); await carregar(); } }
  async function verComprovante(e: Entrega) {
    setComprovante({ e, fotos: null });
    const { data } = await supabase.from("entregas").select("fotos").eq("id", e.id).single();
    setComprovante({ e, fotos: (data?.fotos as string[] | null) ?? [] });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex gap-1 rounded-full bg-gray-100 p-1">
          {([["agendadas", `Agendadas${nAgendadas ? ` (${nAgendadas})` : ""}`], ["entregues", "Entregues"], ["todas", "Todas"]] as const).map(([k, r]) => (
            <button key={k} onClick={() => { setFiltro(k); setSel([]); }} className={cn("rounded-full px-3.5 py-1.5 text-xs font-semibold", filtro === k ? "bg-white text-gray-900 shadow" : "text-gray-500")}>{r}</button>
          ))}
        </div>
        <button onClick={() => setModal({})} className="ml-auto flex items-center gap-1.5 rounded-lg bg-[#1a6b2f] px-3 py-2 text-xs font-bold text-white"><Plus className="h-3.5 w-3.5" />Nova entrega</button>
      </div>

      {sel.length > 0 && (
        <div className="flex items-center gap-3 rounded-xl border border-[#1a6b2f]/30 bg-[#1a6b2f]/5 px-4 py-2.5">
          <p className="flex-1 text-sm font-semibold text-gray-800">{sel.length} selecionada{sel.length > 1 ? "s" : ""}</p>
          <button onClick={() => setSel([])} className="text-xs font-semibold text-gray-500">Limpar</button>
          <button onClick={agrupar} className="flex items-center gap-1.5 rounded-lg bg-[#1a6b2f] px-3 py-2 text-xs font-bold text-white"><Link2 className="h-3.5 w-3.5" />Gerar link com as selecionadas</button>
        </div>
      )}
      {linkNovo && (
        <div className="relative max-w-md"><CaixaLink token={linkNovo.token} resumo={linkNovo.resumo} />
          <button onClick={() => setLinkNovo(null)} className="absolute right-2 top-2 rounded p-1 text-emerald-800/60 hover:bg-emerald-100"><X className="h-3.5 w-3.5" /></button></div>
      )}
      {msg && <p className="rounded-lg bg-amber-50 p-2.5 text-xs font-medium text-amber-700">{msg}</p>}
      {semTabela && <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-700">Falta rodar o SQL <strong>20270101_entregas.sql</strong> no Supabase (SQL Editor).</p>}
      {carregando && <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-gray-300" /></div>}
      {!carregando && !semTabela && grupos.length === 0 && (
        <p className="rounded-xl border border-dashed border-gray-300 p-10 text-center text-sm text-gray-500">{filtro === "agendadas" ? "Nenhuma entrega agendada. Abra um pedido de fornecimento e use \"Agendar entrega\"." : "Nada por aqui ainda."}</p>
      )}

      {grupos.map(([dia, itens]) => (
        <section key={dia}>
          <h3 className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-gray-500">
            {dataBR(dia)}{filtro !== "entregues" && dia === hoje && <span className="rounded-full bg-[#1a6b2f] px-2 py-0.5 text-[10px] text-white">Hoje</span>}
            {filtro !== "entregues" && dia < hoje && itens.some(i => i.status === "agendada") && <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] text-red-600">Atrasada</span>}
          </h3>
          <div className="grid gap-2.5 md:grid-cols-2">
            {itens.map(e => (
              <article key={e.id} className="rounded-xl border border-gray-200 bg-white p-3.5">
                <div className="flex items-start gap-2.5">
                  {e.status === "agendada" && <input type="checkbox" checked={sel.includes(e.id)} onChange={() => setSel(s => s.includes(e.id) ? s.filter(x => x !== e.id) : [...s, e.id])} className="mt-1 h-4 w-4 accent-[#1a6b2f]" aria-label="Selecionar para o link" />}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-bold text-gray-900">{e.cliente_nome}</p>
                      <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold", STATUS_COR[e.status])}>{STATUS_ROT[e.status]}</span>
                    </div>
                    <p className="mt-0.5 text-xs font-semibold text-[#1a6b2f]">{dataBR(e.data_agendada)}{e.hora_agendada ? ` · ${horaBR(e.hora_agendada)}` : ""}</p>
                    <p className="mt-1.5 flex items-start gap-1.5 text-xs text-gray-600"><MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gray-400" />{e.endereco}</p>
                    {(e.contato_nome || e.contato_tel) && <p className="mt-1 flex items-center gap-1.5 text-xs text-gray-600"><Phone className="h-3.5 w-3.5 shrink-0 text-gray-400" />{[e.contato_nome, e.contato_tel].filter(Boolean).join(" · ")}</p>}
                    {e.recomendacao && <p className="mt-1 text-xs text-amber-700">⚠ {e.recomendacao}</p>}
                    {e.status === "entregue" && (
                      <p className="mt-1.5 flex items-start gap-1.5 text-xs text-emerald-700"><PackageCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />Recebido por {e.recebido_por}{e.entregue_em ? ` em ${dataHoraBR(e.entregue_em)}` : ""}</p>
                    )}
                  </div>
                </div>
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-gray-100 pt-2.5">
                  {e.status === "agendada" && e.lote_id && tokens[e.lote_id] && (
                    <>
                      <button onClick={async () => { await copiar(linkEntrega(tokens[e.lote_id!])); aviso("Link copiado."); }} className="flex items-center gap-1 rounded-md bg-gray-100 px-2.5 py-1.5 text-[11px] font-semibold text-gray-700"><Copy className="h-3 w-3" />Copiar link</button>
                      <a href={`https://wa.me/?text=${encodeURIComponent(`Entrega PORTIBRAS — ${e.cliente_nome}\n${linkEntrega(tokens[e.lote_id])}`)}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 rounded-md bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700"><MessageCircle className="h-3 w-3" />WhatsApp</a>
                    </>
                  )}
                  {e.status === "entregue" && <button onClick={() => verComprovante(e)} className="flex items-center gap-1 rounded-md bg-[#1a6b2f]/10 px-2.5 py-1.5 text-[11px] font-semibold text-[#1a6b2f]"><Camera className="h-3 w-3" />Ver comprovante</button>}
                  <span className="flex-1" />
                  {e.status === "agendada" && <>
                    <button onClick={() => setModal({ editar: e })} title="Editar" className="rounded-md p-1.5 text-gray-400 hover:bg-gray-100"><Pencil className="h-3.5 w-3.5" /></button>
                    <button onClick={() => cancelar(e)} title="Cancelar entrega" className="rounded-md p-1.5 text-gray-400 hover:bg-gray-100 hover:text-amber-600"><X className="h-3.5 w-3.5" /></button>
                  </>}
                  {e.status !== "entregue" && <button onClick={() => excluir(e)} title="Excluir" className="rounded-md p-1.5 text-gray-400 hover:bg-gray-100 hover:text-red-500"><Trash2 className="h-3.5 w-3.5" /></button>}
                </div>
              </article>
            ))}
          </div>
        </section>
      ))}

      {modal && <ModalEntrega editar={modal.editar} onFechar={() => setModal(null)} onSalvo={() => void carregar()} />}

      {comprovante && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4" onClick={() => setComprovante(null)}>
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl" onClick={ev => ev.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <p className="flex items-center gap-2 text-sm font-bold text-gray-900"><PackageCheck className="h-4 w-4 text-emerald-600" />Comprovante de entrega</p>
              <button onClick={() => setComprovante(null)} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100"><X className="h-4 w-4" /></button>
            </div>
            <dl className="space-y-1.5 text-sm text-gray-700">
              <div><dt className="inline font-semibold">Cliente: </dt><dd className="inline">{comprovante.e.cliente_nome}</dd></div>
              <div><dt className="inline font-semibold">Endereço: </dt><dd className="inline">{comprovante.e.endereco}</dd></div>
              <div><dt className="inline font-semibold">Agendada para: </dt><dd className="inline">{dataBR(comprovante.e.data_agendada)}{comprovante.e.hora_agendada ? ` às ${horaBR(comprovante.e.hora_agendada)}` : ""}</dd></div>
              <div><dt className="inline font-semibold">Entregue em: </dt><dd className="inline">{comprovante.e.entregue_em ? dataHoraBR(comprovante.e.entregue_em) : "—"}</dd></div>
              <div><dt className="inline font-semibold">Quem recebeu: </dt><dd className="inline">{comprovante.e.recebido_por}</dd></div>
              {comprovante.e.entregue_por && <div><dt className="inline font-semibold"><User className="mr-1 inline h-3.5 w-3.5" />Quem entregou: </dt><dd className="inline">{comprovante.e.entregue_por}</dd></div>}
              {comprovante.e.observacao_entrega && <div><dt className="inline font-semibold">Observação: </dt><dd className="inline">{comprovante.e.observacao_entrega}</dd></div>}
            </dl>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {comprovante.fotos === null && <div className="col-span-2 flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-gray-300" /></div>}
              {comprovante.fotos?.map((f, i) => <a key={i} href={f} target="_blank" rel="noopener noreferrer"><img src={f} alt={`Foto ${i + 1}`} className="aspect-[4/3] w-full rounded-xl object-cover" /></a>)}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
