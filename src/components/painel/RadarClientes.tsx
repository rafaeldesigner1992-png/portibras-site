import { useCallback, useEffect, useMemo, useState } from "react";
import { Bot, Building2, Check, ChevronDown, ChevronUp, ExternalLink, Flame, Globe, Loader2, Mail, MapPin, MessageCircle, Newspaper, Phone, RefreshCw, Search, ShieldAlert, TriangleAlert, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { carregarDados, montarIdeal, type Ideal } from "@/lib/inteligencia";
import { fmtCnpj, pontuar, soDig, type Pontuacao, type Prospecto } from "@/lib/radar";
import { inserirLeadComOrigem } from "@/lib/origemLead";
import { cn } from "@/lib/utils";
import BaseReceita from "@/components/painel/BaseReceita";
import ViesGeografico from "@/components/painel/ViesGeografico";

type Log = { id: number; em: string; modo: string; item: string | null; novos: number; enriquecidos: number; fontes: Record<string, { ok: boolean; n?: number; erro?: string }>; ms: number };
const CBMERJ_URL = "https://dgst.cbmerj.rj.gov.br/cbmerj/consultaAutoInfracao";
const NOME_FONTE: Record<string, string> = { osm: "OpenStreetMap", geo: "Localização (OpenStreetMap)", receita: "Base da Receita", web: "Busca na web", maps: "Google Maps (pago)", google: "Google (CNPJ e contatos)", cnpj: "CNPJ / Receita", contatos: "Contatos", noticias: "Notícias", site: "Site do prédio", cbmerj: "CBMERJ", geral: "Geral" };
const corScore = (s: number) => (s >= 70 ? "bg-green-600 text-white" : s >= 50 ? "bg-lime-500 text-white" : s >= 35 ? "bg-amber-400 text-amber-950" : "bg-gray-300 text-gray-700");
const dia = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("pt-BR") : "");
const hora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

const enderecoExato = (p: Prospecto) => [p.endereco && `${p.endereco}${p.numero ? ", " + p.numero : ""}`, p.bairro, p.cidade && `${p.cidade}${p.uf ? "/" + p.uf : ""}`, p.cep && `CEP ${p.cep}`].filter(Boolean).join(" · ");
const urlMapa = (p: Prospecto) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([p.endereco, p.numero, p.bairro, p.cidade, p.uf, p.cep, "Brasil"].filter(Boolean).join(", "))}`;
export default function RadarClientes() {
  const [itens, setItens] = useState<Prospecto[] | null>(null);
  const [ideais, setIdeais] = useState<{ pedido: Ideal; contrato: Ideal } | null>(null);
  const [logs, setLogs] = useState<Log[]>([]);
  const [fila, setFila] = useState<{ total: number; pendentes: number }>({ total: 0, pendentes: 0 });
  const [semTabela, setSemTabela] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [rodando, setRodando] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [aberto, setAberto] = useState<string | null>(null);
  const [diag, setDiag] = useState(false);
  const [busca, setBusca] = useState(""); const [zona, setZona] = useState(""); const [tipo, setTipo] = useState("");
  const [status, setStatus] = useState("novo"); const [soContato, setSoContato] = useState(false); const [soCnpj, setSoCnpj] = useState(false); const [minimo, setMinimo] = useState(0);
  const [bairroNovo, setBairroNovo] = useState(""); const [porta, setPorta] = useState("");
  const [lim, setLim] = useState(25);
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const nFiltros = [zona, tipo, porta, minimo, soContato, soCnpj, status !== "novo"].filter(Boolean).length;

  const carregar = useCallback(async () => {
    setErro(null);
    const r = await supabase.from("hunter_prospectos").select("*").order("criado_em", { ascending: false }).limit(3000);
    if (r.error) { if (/hunter_prospectos|relation|does not exist/i.test(r.error.message)) setSemTabela(true); else setErro(r.error.message); setItens([]); return; }
    setSemTabela(false); setItens((r.data ?? []) as Prospecto[]);
    const [l, f, fp] = await Promise.all([
      supabase.from("hunter_radar_log").select("*").order("em", { ascending: false }).limit(14),
      supabase.from("hunter_radar_fila").select("id", { count: "exact", head: true }),
      supabase.from("hunter_radar_fila").select("id", { count: "exact", head: true }).lte("proxima_em", new Date().toISOString()),
    ]);
    setLogs((l.data ?? []) as Log[]); setFila({ total: f.count ?? 0, pendentes: fp.count ?? 0 });
  }, []);
  useEffect(() => { carregar(); }, [carregar]);
  useEffect(() => { carregarDados().then((d) => setIdeais({ pedido: montarIdeal(d.clientes, "pedido"), contrato: montarIdeal(d.clientes, "contrato") })).catch(() => setIdeais(null)); }, []);

  const ranking = useMemo(() => {
    if (!itens) return [];
    return itens.map((p) => ({ p, s: pontuar(p, ideais?.pedido ?? null, ideais?.contrato ?? null) })).sort((a, b) => b.s.score - a.s.score);
  }, [itens, ideais]);
  const zonas = useMemo(() => Array.from(new Set(ranking.map((r) => r.s.zona))).sort(), [ranking]);
  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return ranking.filter(({ p, s }) => (status === "todos" || p.status === status) && (!zona || s.zona === zona) && (!tipo || p.tipo === tipo) && s.score >= minimo
      && (!porta || (porta === "sim" ? p.porta_cf === "sim" : p.porta_cf === "sim" || p.porta_cf === "talvez")) && (!soContato || (p.contatos ?? []).length > 0) && (!soCnpj || !!p.cnpj) && (!q || `${p.nome} ${p.bairro ?? ""} ${p.cnpj ?? ""} ${p.endereco ?? ""}`.toLowerCase().includes(q)));
  }, [ranking, busca, zona, tipo, status, porta, soContato, soCnpj, minimo]);

  const k = useMemo(() => {
    const it = itens ?? []; const hoje = new Date().toISOString().slice(0, 10);
    return { total: it.length, cnpj: it.filter((p) => p.cnpj).length, contato: it.filter((p) => (p.contatos ?? []).length).length, autos: it.filter((p) => p.cbmerj_status === "com_autos").length, hoje: it.filter((p) => p.criado_em.slice(0, 10) === hoje).length, fila: it.filter((p) => !p.enriquecido_em).length };
  }, [itens]);

  const chamar = async (rotulo: string, corpo: Record<string, unknown>) => {
    setRodando(rotulo); setAviso(null);
    const { data, error } = await supabase.functions.invoke("radar-robo", { body: corpo });
    setRodando(null);
    if (error || data?.ok === false) { setAviso(`O robô respondeu com erro: ${data?.error ?? error?.message}. Confira se a função "radar-robo" foi publicada no Supabase (Edge Functions → Deploy a new function, nome exatamente radar-robo).`); return false; }
    await carregar(); return data;
  };
  const rodarAgora = async () => { const d = await chamar("ciclo", { modo: "ciclo" }); if (d) setAviso(`Pronto: ${d.novos ?? 0} candidatos novos, ${d.enriquecidos ?? 0} enriquecidos. Restam ${d.pendentes ?? 0} na fila de enriquecimento.`); };
  const buscarBairro = async () => { if (!bairroNovo.trim()) return; const d = await chamar("bairro", { modo: "descobrir", bairro: bairroNovo.trim() }); if (d) { setAviso(`${bairroNovo}: ${d.novos ?? 0} candidatos novos.`); setBairroNovo(""); } };

  const mudar = async (p: Prospecto, patch: Partial<Prospecto>) => { await supabase.from("hunter_prospectos").update({ ...patch, atualizado_em: new Date().toISOString() }).eq("id", p.id); setItens((l) => (l ?? []).map((x) => (x.id === p.id ? { ...x, ...patch } : x))); };
  const enviarCrm = async (p: Prospecto) => {
    const tel = (p.contatos ?? []).find((c) => c.tipo === "telefone")?.valor ?? "", em = (p.contatos ?? []).find((c) => c.tipo === "email")?.valor ?? "";
    const end = [p.endereco, p.numero, p.bairro, p.cidade].filter(Boolean).join(", ");
    const r = await inserirLeadComOrigem({ nome: p.nome, empresa: p.razao_social || p.nome, cnpj: p.cnpj ?? "", telefone: tel, email: em, etapa: "prospecto", origem: "hunter", endereco_fiscal: end, endereco_atendimento: end, data_inicio: new Date().toISOString(),
      observacoes: [`Captado pelo Radar de novos clientes.`, ranking.find((x) => x.p.id === p.id) ? `Enquadramento: ${ranking.find((x) => x.p.id === p.id)!.s.score}/100.` : "", p.cbmerj_status === "com_autos" ? "Tem auto de infração não pago na CBMERJ." : "", p.sinais?.length ? `Sinais em notícias: ${p.sinais.join(", ")}.` : ""].filter(Boolean).join(" ") });
    if (r.error) { setAviso(`Não consegui criar o card no CRM: ${r.error.message}`); return; }
    await mudar(p, { status: "convertido", crm_lead_id: (r.data as { id: string }).id }); setAviso(`${p.nome} foi para o CRM (etapa Prospecto).`);
  };

  if (semTabela) {
    return (
      <div className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <p className="flex items-center gap-2 font-bold"><TriangleAlert className="h-4 w-4" />O robô ainda não foi ligado</p>
        <ol className="list-decimal space-y-1 pl-5 text-xs">
          <li>No <b>Supabase → SQL Editor → New query</b>, cole o conteúdo do arquivo <b>Radar sem custo - base da Receita e agenda.sql</b> (antes dele, o <b>Radar de novos clientes - banco e agenda.sql</b> precisa ter sido rodado uma vez) e clique em <b>Run</b> (se pedir, clique em "Run without RLS": as tabelas já nascem protegidas).</li>
          <li>No <b>Supabase → Edge Functions → Deploy a new function</b>, dê o nome <b>radar-robo</b>, cole o conteúdo do arquivo <b>radar-robo.ts</b> e clique em <b>Deploy</b>. Ele não usa o Apify: não gasta crédito.</li>
          <li>Volte aqui e toque em <b>Rodar robô agora</b>.</li>
        </ol>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-gray-200 bg-white p-3">
        <Bot className="h-5 w-5 text-violet-600" />
        <div className="min-w-0 flex-1 basis-48"><p className="text-sm font-bold text-gray-900">Radar de novos clientes</p><p className="hidden sm:block text-xs text-gray-500">Todo dia o robô escolhe, na base da Receita, os prédios mais parecidos com seus melhores clientes e traz contatos, localização, notícias e situação nos bombeiros. Sem custo.</p></div>
        <button onClick={rodarAgora} disabled={!!rodando} className="flex items-center justify-center gap-1.5 rounded-xl bg-violet-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-60">{rodando === "ciclo" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Bot className="h-3.5 w-3.5" />}Rodar robô agora</button>
        <button onClick={carregar} className="rounded-xl border border-gray-200 p-2 text-gray-600"><RefreshCw className="h-3.5 w-3.5" /></button>
      </div>
      {aviso && <p className="flex items-start gap-2 rounded-xl bg-violet-50 p-3 text-xs text-violet-900"><span className="flex-1">{aviso}</span><button onClick={() => setAviso(null)}><X className="h-3.5 w-3.5" /></button></p>}
      {erro && <p className="rounded-xl bg-red-50 p-3 text-xs text-red-800">{erro}</p>}

      <BaseReceita onMudou={carregar} />
      <ViesGeografico />

      <div className="flex gap-2 overflow-x-auto pb-1 sm:grid sm:grid-cols-5 sm:overflow-visible sm:pb-0">
        {[["Candidatos", k.total], ["Novos hoje", k.hoje], ["Com CNPJ", k.cnpj], ["Com contato", k.contato], ["Autos na CBMERJ", k.autos]].map(([l, v]) => (
          <div key={String(l)} className="min-w-[7.5rem] shrink-0 rounded-xl border border-gray-200 bg-white p-3 sm:min-w-0"><p className="whitespace-nowrap sm:whitespace-normal text-[11px] uppercase tracking-wide text-gray-500">{l}</p><p className="text-xl font-bold text-gray-900">{v}</p></div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs text-gray-600">
        <span>Fila: <b>{k.fila}</b> aguardando enriquecimento · <b>{fila.pendentes}</b> de {fila.total} buscas de bairro prontas</span>
        <span className="flex w-full items-center gap-1 sm:ml-auto sm:w-auto"><input value={bairroNovo} onChange={(e) => setBairroNovo(e.target.value)} onKeyDown={(e) => e.key === "Enter" && buscarBairro()} placeholder="Buscar um bairro agora" className="min-w-0 flex-1 text-base sm:text-xs rounded-lg border border-gray-200 bg-white px-2 py-1.5" /><button onClick={buscarBairro} disabled={!!rodando} className="rounded-lg bg-gray-800 px-3 py-1.5 font-semibold text-white">{rodando === "bairro" ? "Buscando…" : "Buscar"}</button></span>
        <button onClick={() => setDiag(!diag)} className="font-semibold text-gray-700 underline">{diag ? "Ocultar" : "Ver"} o que o robô fez</button>
      </div>
      {diag && (
        <div className="space-y-1 rounded-xl border border-gray-200 bg-white p-3 text-[11px]">
          {logs.length === 0 && <p className="text-gray-500">O robô ainda não rodou. Ele acorda sozinho a cada 10 minutos depois que o SQL é executado, ou toque em “Rodar robô agora”.</p>}
          {logs.map((l) => (
            <div key={l.id} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 border-b border-gray-100 pb-1 last:border-0">
              <span className="text-gray-500">{hora(l.em)}</span><b className="text-gray-800">{l.modo === "descobrir" ? "Busca" : l.modo === "promover" ? "Seleção da Receita" : "Enriquecimento"}</b><span className="text-gray-600">{l.item}</span>
              {Object.entries(l.fontes ?? {}).map(([f, v]) => <span key={f} title={v.erro} className={cn("rounded-full px-1.5 py-0.5", v.ok ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800")}>{NOME_FONTE[f] ?? f}{v.n != null ? ` ${v.n}` : ""}{!v.ok && v.erro ? `: ${v.erro}` : ""}</span>)}
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <label className="relative min-w-0 flex-1 basis-44"><Search className="absolute left-2 top-2 h-3.5 w-3.5 text-gray-400" /><input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar nome, bairro ou CNPJ" className="w-full rounded-lg border border-gray-200 bg-white py-2 pl-7 pr-2 text-base sm:py-1.5 sm:text-xs" /></label>
        <button onClick={() => setFiltrosAbertos(!filtrosAbertos)} aria-expanded={filtrosAbertos} className="flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-3 py-2 font-semibold text-gray-700 sm:hidden">Filtros{nFiltros ? ` (${nFiltros})` : ""}{filtrosAbertos ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}</button>
        <div className={cn("w-full grid-cols-2 gap-2 sm:contents", filtrosAbertos ? "grid" : "hidden")}>
        <select value={zona} onChange={(e) => setZona(e.target.value)} className="w-full min-w-0 rounded-lg border border-gray-200 bg-white px-2 py-2 sm:w-auto sm:py-1.5"><option value="">Todas as zonas</option>{zonas.map((z) => <option key={z}>{z}</option>)}</select>
        <select value={tipo} onChange={(e) => setTipo(e.target.value)} className="w-full min-w-0 rounded-lg border border-gray-200 bg-white px-2 py-2 sm:w-auto sm:py-1.5"><option value="">Todos os tipos</option><option value="condominio">Condomínios</option><option value="comercial">Comerciais</option><option value="administradora">Administradoras</option></select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="w-full min-w-0 rounded-lg border border-gray-200 bg-white px-2 py-2 sm:w-auto sm:py-1.5"><option value="novo">Novos</option><option value="contatado">Contatados</option><option value="convertido">No CRM</option><option value="descartado">Descartados</option><option value="todos">Todos</option></select>
        <select value={porta} onChange={(e) => setPorta(e.target.value)} className="w-full min-w-0 rounded-lg border border-gray-200 bg-white px-2 py-2 sm:w-auto sm:py-1.5"><option value="">Qualquer porta corta-fogo</option><option value="provavel">Provável ou talvez</option><option value="sim">Só provável (4+ andares)</option></select>
        <select value={minimo} onChange={(e) => setMinimo(+e.target.value)} className="w-full min-w-0 rounded-lg border border-gray-200 bg-white px-2 py-2 sm:w-auto sm:py-1.5"><option value={0}>Qualquer nota</option><option value={35}>Nota 35+</option><option value={50}>Nota 50+</option><option value={70}>Nota 70+</option></select>
        <label className="flex min-h-9 items-center gap-2 text-gray-600 sm:min-h-0 sm:gap-1"><input type="checkbox" checked={soContato} onChange={(e) => setSoContato(e.target.checked)} />Com contato</label>
        <label className="flex min-h-9 items-center gap-2 text-gray-600 sm:min-h-0 sm:gap-1"><input type="checkbox" checked={soCnpj} onChange={(e) => setSoCnpj(e.target.checked)} />Com CNPJ</label>
        </div>
      </div>

      {itens === null && <p className="flex items-center gap-2 text-sm text-gray-500"><Loader2 className="h-4 w-4 animate-spin" />Carregando…</p>}
      {itens && itens.length === 0 && <p className="rounded-xl bg-gray-50 p-4 text-center text-sm text-gray-600">Ainda não há candidatos. Toque em <b>Rodar robô agora</b>: a primeira rodada busca o primeiro bairro da fila e já enriquece os primeiros prédios.</p>}

      <div className="space-y-2">
        {filtrados.slice(0, lim).map(({ p, s }, i) => (
          <Cartao key={p.id} pos={i + 1} p={p} s={s} aberto={aberto === p.id} onAbrir={() => setAberto(aberto === p.id ? null : p.id)} mudar={mudar} enviarCrm={enviarCrm} recarregar={carregar} chamar={chamar} />
        ))}
      </div>
      {filtrados.length > lim && <button onClick={() => setLim(lim + 25)} className="w-full rounded-xl border border-gray-200 bg-white py-2 text-xs font-semibold text-gray-700">Mostrar mais ({filtrados.length - lim} restantes)</button>}
      <p className="text-[11px] text-gray-400">A nota (0 a 100) soma: encaixe com o cliente ideal calculado dos seus clientes (até 60), urgência (autos na CBMERJ, notícias, idade; até 30) e facilidade de contato (até 10). Quando você completar os dados do cliente ideal, a nota se ajusta sozinha.</p>
    </div>
  );
}

function Cartao({ pos, p, s, aberto, onAbrir, mudar, enviarCrm, recarregar, chamar }: { pos: number; p: Prospecto; s: Pontuacao; aberto: boolean; onAbrir: () => void; mudar: (p: Prospecto, x: Partial<Prospecto>) => Promise<void>; enviarCrm: (p: Prospecto) => Promise<void>; recarregar: () => Promise<void>; chamar: (r: string, c: Record<string, unknown>) => Promise<unknown> }) {
  const tels = (p.contatos ?? []).filter((c) => c.tipo === "telefone"), ems = (p.contatos ?? []).filter((c) => c.tipo === "email");
  const [cnpjManual, setCnpjManual] = useState(""); const [valor, setValor] = useState(p.cbmerj_valor ? String(p.cbmerj_valor) : ""); const [obs, setObs] = useState(p.cbmerj_obs ?? "");
  const [ocupado, setOcupado] = useState(false); const [copiado, setCopiado] = useState(false);
  const cb = p.cbmerj_status;
  const fonteErro = Object.entries(p.etapas ?? {}).filter(([, v]) => v && v.ok === false && v.erro);
  const registrarCb = async (st: string) => { await mudar(p, { cbmerj_status: st, cbmerj_valor: st === "com_autos" && valor ? Number(valor.replace(/\./g, "").replace(",", ".")) : null, cbmerj_obs: obs || null, cbmerj_em: new Date().toISOString() } as Partial<Prospecto>); };
  const salvarCnpj = async () => {
    const d = soDig(cnpjManual); if (d.length !== 14) return; setOcupado(true);
    await supabase.from("hunter_prospectos").update({ cnpj: d, cnpj_confianca: 12, enriquecido_em: null, tentativas: 0 }).eq("id", p.id);
    await chamar("cnpj", { modo: "enriquecer", ids: [p.id] }); setOcupado(false); setCnpjManual("");
  };
  const reprocessar = async () => { setOcupado(true); await supabase.from("hunter_prospectos").update({ cnpj_confianca: p.cnpj ? p.cnpj_confianca : null }).eq("id", p.id); await chamar("rep", { modo: "enriquecer", ids: [p.id] }); setOcupado(false); };
  const descartar = async () => { const m = window.prompt("Por que descartar? (opcional)") ?? ""; await mudar(p, { status: "descartado", motivo: m || null }); };

  return (
    <div className={cn("rounded-2xl border bg-white", p.status === "descartado" ? "border-gray-200 opacity-70" : "border-gray-200")}>
      <div className="relative">
      <a href={urlMapa(p)} target="_blank" rel="noreferrer" title="Ver o endereço no Google Maps" className="absolute right-9 top-3 z-10 hidden sm:flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2 py-1 text-[11px] font-semibold text-gray-700"><MapPin className="h-3 w-3" />Ver no mapa</a>
      <button onClick={onAbrir} className="flex w-full items-start gap-3 p-3 text-left">
        <span className={cn("flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl text-sm font-bold leading-none", corScore(s.score))}>{s.score}<span className="text-[8px] font-medium opacity-80">#{pos}</span></span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 text-sm font-semibold text-gray-900"><span className="break-words sm:truncate">{p.nome}</span>{p.tipo === "administradora" && <span className="rounded bg-violet-100 px-1.5 text-[10px] text-violet-800">administradora</span>}</span>
          <span className="block line-clamp-2 text-xs text-gray-500 sm:truncate sm:text-[11px]"><span title={`Região no seu quadro de cliente ideal: ${s.zona}`}>{enderecoExato(p)}</span></span>
          <span className="mt-1.5 flex flex-wrap gap-1 text-[11px] sm:mt-1 sm:text-[10px]">
            {s.idade != null && <span className="rounded bg-gray-100 px-1.5 py-0.5 text-gray-700">{s.idade} anos{s.idadeEstimada ? " (CNPJ)" : ""}</span>}
            {p.andares && <span className="rounded bg-gray-100 px-1.5 py-0.5 text-gray-700">{p.andares} andares</span>}
            {p.area_m2 && <span title="Área da base do prédio no OpenStreetMap" className="rounded bg-gray-100 px-1.5 py-0.5 text-gray-700">base {p.area_m2.toLocaleString("pt-BR")} m²{p.andares ? ` · ~${(p.area_m2 * p.andares).toLocaleString("pt-BR")} m² total` : ""}</span>}
            {p.porta_cf === "sim" && <span title={p.porta_cf_motivo ?? ""} className="rounded bg-orange-100 px-1.5 py-0.5 font-semibold text-orange-800">porta corta-fogo provável</span>}
            {p.porta_cf === "talvez" && <span title={p.porta_cf_motivo ?? ""} className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-800">talvez tenha porta CF</span>}
            {p.porta_cf === "nao" && <span title={p.porta_cf_motivo ?? ""} className="rounded bg-gray-200 px-1.5 py-0.5 text-gray-600">sem porta CF provável</span>}
            {p.porta_cf === "desconhecido" && <span title={p.porta_cf_motivo ?? ""} className="rounded bg-gray-100 px-1.5 py-0.5 text-gray-500">altura desconhecida</span>}
            {p.cnpj ? <span className="rounded bg-green-100 px-1.5 py-0.5 text-green-800">CNPJ ✓</span> : <span className="rounded bg-gray-100 px-1.5 py-0.5 text-gray-500">sem CNPJ</span>}
            {tels.length > 0 && <span className="rounded bg-green-100 px-1.5 py-0.5 text-green-800">{tels.length} tel</span>}
            {ems.length > 0 && <span className="rounded bg-green-100 px-1.5 py-0.5 text-green-800">{ems.length} e-mail</span>}
            {(p.noticias ?? []).length > 0 && <span className="rounded bg-sky-100 px-1.5 py-0.5 text-sky-800">{p.noticias!.length} notícia(s)</span>}
            {cb === "com_autos" && <span className="rounded bg-red-100 px-1.5 py-0.5 font-semibold text-red-800">autos CBMERJ</span>}
            {!p.enriquecido_em && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-800">enriquecendo…</span>}
          </span>
          {s.motivos.length > 0 && <span className="mt-1.5 block text-xs text-gray-600 sm:mt-1 sm:text-[11px]">Por que: {s.motivos.slice(0, 3).map((m) => m.txt).join(" · ")}</span>}
        </span>
        {aberto ? <ChevronUp className="mt-1 h-4 w-4 text-gray-400" /> : <ChevronDown className="mt-1 h-4 w-4 text-gray-400" />}
      </button>
      </div>
      {!aberto && (
        <div className="flex gap-2 px-3 pb-3 text-xs font-semibold sm:hidden">
          <a href={urlMapa(p)} target="_blank" rel="noreferrer" className="flex min-h-11 flex-1 items-center justify-center gap-1 rounded-lg border border-gray-200 text-gray-700"><MapPin className="h-3.5 w-3.5" />Mapa</a>
          {tels[0] && <a href={`tel:+55${soDig(tels[0].valor)}`} className="flex min-h-11 flex-1 items-center justify-center gap-1 rounded-lg border border-gray-200 text-gray-700"><Phone className="h-3.5 w-3.5" />Ligar</a>}
          {tels[0] && <a href={`https://wa.me/55${soDig(tels[0].valor)}`} target="_blank" rel="noreferrer" className="flex min-h-11 flex-1 items-center justify-center gap-1 rounded-lg border border-gray-200 text-green-700"><MessageCircle className="h-3.5 w-3.5" />WhatsApp</a>}
        </div>
      )}

      {aberto && (
        <div className="space-y-3 border-t border-gray-100 p-3 text-xs">
          <div className="grid grid-cols-2 gap-2 [&>*]:min-h-11 [&>*]:justify-center [&>*]:text-center sm:flex sm:flex-wrap sm:[&>*]:min-h-0">
            {p.status !== "convertido" && <button onClick={() => enviarCrm(p)} className="col-span-2 rounded-lg bg-green-700 px-3 py-1.5 font-semibold text-white">Enviar para o CRM</button>}
            {p.status === "novo" && <button onClick={() => mudar(p, { status: "contatado" })} className="rounded-lg border border-gray-200 px-3 py-1.5 font-semibold text-gray-700">Marcar como contatado</button>}
            {p.status !== "descartado" ? <button onClick={descartar} className="rounded-lg border border-gray-200 px-3 py-1.5 font-semibold text-gray-700">Descartar</button> : <button onClick={() => mudar(p, { status: "novo" })} className="rounded-lg border border-gray-200 px-3 py-1.5 font-semibold text-gray-700">Reativar</button>}
            <button onClick={reprocessar} disabled={ocupado} className="flex items-center gap-1 rounded-lg border border-gray-200 px-3 py-1.5 font-semibold text-gray-700">{ocupado && <Loader2 className="h-3 w-3 animate-spin" />}Buscar de novo</button>
            {p.lat != null && p.lng != null && <a href={`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${p.lat},${p.lng}`} target="_blank" rel="noreferrer" className="flex items-center gap-1 rounded-lg border border-gray-200 px-3 py-1.5 font-semibold text-gray-700"><MapPin className="h-3 w-3" />Ver da rua</a>}
            <a href={urlMapa(p)} target="_blank" rel="noreferrer" className="col-span-2 flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 font-semibold text-white"><MapPin className="h-3 w-3" />Ver endereço no Google Maps</a>
            {p.maps_url && <a href={p.maps_url} target="_blank" rel="noreferrer" className="flex items-center gap-1 rounded-lg border border-gray-200 px-3 py-1.5 font-semibold text-gray-700"><MapPin className="h-3 w-3" />Google Maps</a>}
            {p.website && <a href={p.website.startsWith("http") ? p.website : `https://${p.website}`} target="_blank" rel="noreferrer" className="flex items-center gap-1 rounded-lg border border-gray-200 px-3 py-1.5 font-semibold text-gray-700"><Globe className="h-3 w-3" />Site</a>}
          </div>
          {p.motivo && <p className="rounded-lg bg-gray-50 p-2 text-gray-600">Observação: {p.motivo}</p>}

          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-1 rounded-xl bg-gray-50 p-3">
              <p className="flex items-center gap-1 font-bold text-gray-800"><Building2 className="h-3.5 w-3.5" />Receita Federal</p>
              {p.cnpj ? (<>
                <p className="text-gray-700"><b>{p.razao_social}</b></p><p className="text-gray-600">CNPJ {fmtCnpj(p.cnpj)} · {p.situacao}{p.data_abertura ? ` · aberto em ${dia(p.data_abertura)}` : ""}</p>
                <p className="text-gray-600">{p.cnae}{p.porte ? ` · ${p.porte}` : ""}</p>
                <p className="text-gray-700">{enderecoExato(p)}</p>
                <p className="text-[11px] text-gray-500">Conferência do endereço: {p.cnpj_confianca ?? 0}/12 pontos {(p.cnpj_confianca ?? 0) < 6 && "— confira se é mesmo este prédio"}</p>
              </>) : <p className="text-gray-500">CNPJ não encontrado pelo robô. Se você tiver o CNPJ, digite abaixo.</p>}
              <div className="flex gap-1 pt-1"><input value={cnpjManual} onChange={(e) => setCnpjManual(e.target.value)} placeholder={p.cnpj ? "Corrigir CNPJ" : "Digitar CNPJ"} className="min-w-0 flex-1 rounded-lg border border-gray-200 bg-white px-2 py-1.5" /><button onClick={salvarCnpj} disabled={ocupado || soDig(cnpjManual).length !== 14} className="rounded-lg bg-gray-800 px-3 py-1.5 font-semibold text-white disabled:opacity-40">Usar</button></div>
            </div>

            <div className="space-y-1 rounded-xl bg-gray-50 p-3">
              <p className="flex items-center gap-1 font-bold text-gray-800"><Phone className="h-3.5 w-3.5" />Contatos</p>
              {(p.contatos ?? []).length === 0 && <p className="text-gray-500">Nenhum contato encontrado ainda.</p>}
              {tels.map((c) => { const d = soDig(c.valor); return (<p key={c.valor} className="flex flex-wrap items-center gap-x-2 text-gray-700"><a href={`tel:+55${d}`} className="font-semibold">{c.valor}</a><a href={`https://wa.me/55${d}`} target="_blank" rel="noreferrer" className="flex items-center gap-0.5 text-green-700"><MessageCircle className="h-3 w-3" />WhatsApp</a><span className="text-[10px] text-gray-400">{c.fonte}</span></p>); })}
              {ems.map((c) => (<p key={c.valor} className="flex flex-wrap items-center gap-x-2 text-gray-700"><a href={`mailto:${c.valor}`} className="flex items-center gap-1 font-semibold"><Mail className="h-3 w-3" />{c.valor}</a><span className="text-[10px] text-gray-400">{c.fonte}</span></p>))}
            </div>
          </div>

          <div className="space-y-1 rounded-xl bg-gray-50 p-3">
            <p className="flex items-center gap-1 font-bold text-gray-800"><Newspaper className="h-3.5 w-3.5" />Notícias</p>
            {(p.noticias ?? []).length === 0 && <p className="text-gray-500">Nada encontrado sobre este prédio.</p>}
            {(p.noticias ?? []).map((n) => (<p key={n.url} className="flex items-start gap-1 text-gray-700"><a href={n.url} target="_blank" rel="noreferrer" className="flex-1 hover:underline">{n.titulo}</a><span className="shrink-0 text-[10px] text-gray-400">{dia(n.data)}</span>{n.sinais.includes("incendio") && <Flame className="h-3 w-3 shrink-0 text-red-600" />}</p>))}
          </div>

          <div className={cn("space-y-2 rounded-xl p-3", cb === "com_autos" ? "bg-red-50" : "bg-gray-50")}>
            <p className="flex items-center gap-1 font-bold text-gray-800"><ShieldAlert className="h-3.5 w-3.5" />Bombeiros (CBMERJ)</p>
            {cb === "com_autos" && <p className="font-semibold text-red-800">Auto de infração não pago{p.cbmerj_valor ? ` · R$ ${Math.round(p.cbmerj_valor).toLocaleString("pt-BR")}` : ""} — registrado em {dia(p.cbmerj_em)}</p>}
            {cb === "sem_autos" && <p className="font-semibold text-green-800">Sem autos de infração não pagos — consultado em {dia(p.cbmerj_em)}</p>}
            {cb === "sem_cnpj" && <p className="text-gray-600">Precisa do CNPJ para consultar. Digite o CNPJ acima.</p>}
            {p.cnpj && (<>
              <p className="text-gray-600">A CBMERJ não publica lista geral; só consulta por CNPJ, protegida por “não sou um robô”. Por isso a consulta é feita por você, em 20 segundos: copie o CNPJ, abra a página, resolva a verificação e cole.</p>
              <div className="flex flex-wrap items-center gap-2">
                <button onClick={() => { navigator.clipboard?.writeText(p.cnpj!); setCopiado(true); window.open(CBMERJ_URL, "_blank", "noopener"); }} className="flex items-center gap-1 rounded-lg bg-gray-800 px-3 py-1.5 font-semibold text-white"><ExternalLink className="h-3 w-3" />{copiado ? "CNPJ copiado, página aberta" : "Copiar CNPJ e abrir consulta"}</button>
                <input value={valor} onChange={(e) => setValor(e.target.value)} placeholder="Valor em aberto (R$)" className="w-36 rounded-lg border border-gray-200 bg-white px-2 py-1.5" />
                <input value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Observação" className="min-w-0 flex-1 rounded-lg border border-gray-200 bg-white px-2 py-1.5" />
              </div>
              <div className="flex gap-2"><button onClick={() => registrarCb("com_autos")} className="flex items-center gap-1 rounded-lg bg-red-700 px-3 py-1.5 font-semibold text-white"><Flame className="h-3 w-3" />Tem autos não pagos</button><button onClick={() => registrarCb("sem_autos")} className="flex items-center gap-1 rounded-lg bg-green-700 px-3 py-1.5 font-semibold text-white"><Check className="h-3 w-3" />Não tem autos</button></div>
            </>)}
          </div>
          {fonteErro.length > 0 && <p className="text-[11px] text-gray-500">O que o robô não conseguiu: {fonteErro.map(([k, v]) => `${NOME_FONTE[k] ?? k} (${v.erro})`).join("; ")}.</p>}
        </div>
      )}
    </div>
  );
}
