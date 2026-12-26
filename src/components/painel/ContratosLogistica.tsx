import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { CalendarPlus, ChevronDown, ChevronUp, FileText, History, Loader2, MapPin, Pause, Pencil, Phone, Play, Search, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
const hojeISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

// Aba "Contratos" da Logística: todos os contratos (Conta Azul + manuais) ficam em atividade; daqui se agenda e se ajusta o operacional.
export interface AtendResumo { id: string; titulo: string; status: string; data_agendada: string | null; hora_inicio: string | null; responsaveis: string[] | null; contrato_ref?: string | null; contrato_visita?: number | null; criado_em?: string }
export interface PrefillAgendamento {
  contrato_ref: string; contrato_visita: 1 | 2; titulo: string; cliente_nome: string; cliente_email: string; cliente_id: string; endereco: string; responsaveis: string[]; descricao: string; atividade: string;
}

interface CadCliente { id: string; nome: string; endereco: string | null; bairro: string | null; cidade: string | null; email: string | null; telefone: string | null; sindico: string | null }
const norm = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const enderecoCad = (c?: CadCliente) => c ? [c.endereco, c.bairro, c.cidade].filter(Boolean).join(", ") : "";

interface ContratoLog { clienteId?: string | null; ref: string; origem: "ca" | "ct"; titulo: string; cliente: string; valor: number | null; periodicidade: string | null; statusFin: string; vencimento: string | null; inicio: string | null }
interface Operacional { ref: string; em_atividade: boolean; endereco: string | null; contato_nome: string | null; contato_tel: string | null; contato_email: string | null; frequencia_meses: number; portas: number | null; responsavel_padrao: string | null; observacoes: string | null; visita1_data?: string | null; visita2_data?: string | null; ciclo_inicio?: string | null }

const brl = (v: number | null) => (v == null ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const dBR = (iso: string | null) => { if (!iso) return "—"; const [y, m, d] = iso.slice(0, 10).split("-"); return `${d}/${m}/${y}`; };
const somaMeses = (iso: string, n: number) => { const d = new Date(iso.slice(0, 10) + "T12:00:00"); d.setMonth(d.getMonth() + n); return d.toISOString().slice(0, 10); };
const diasEntre = (a: string, b: string) => Math.round((new Date(b + "T12:00:00").getTime() - new Date(a + "T12:00:00").getTime()) / 86400000);
const ROT_FIN = (s: string) => ({ active: "Ativo", ativo: "Ativo", inactive: "Inativo", canceled: "Cancelado", cancelled: "Cancelado", encerrado: "Encerrado", suspenso: "Suspenso", aguardando_assinatura: "Aguardando assinatura" } as Record<string, string>)[s.toLowerCase()] ?? s;

const campo = "w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 outline-none focus:border-[#1a6b2f]";

type Situ = { nivel: number; rot: string; cor: string; detalhe: string };

export function ContratosLogistica({ atendimentos, onAgendar, onAbrirAtendimento, onAtualizar }: {
  atendimentos: AtendResumo[]; onAtualizar: () => void; onAgendar: (p: PrefillAgendamento) => void; onAbrirAtendimento: (id: string) => void;
}) {
  const [contratos, setContratos] = useState<ContratoLog[]>([]);
  const [ops, setOps] = useState<Record<string, Operacional>>({});
  const [carregando, setCarregando] = useState(true);
  const [semTabela, setSemTabela] = useState(false);
  const [filtro, setFiltro] = useState<"atividade" | "pausados" | "todos">("atividade");
  const [busca, setBusca] = useState("");
  const [aberto, setAberto] = useState<string | null>(null);
  const [editar, setEditar] = useState<ContratoLog | null>(null);
  const [cadastro, setCadastro] = useState<CadCliente[]>([]);

  const carregar = useCallback(async () => {
    setCarregando(true);
    const [ca, ct, op, cli] = await Promise.all([
      supabase.from("ca_contratos").select("id, nome, cliente_nome, valor, periodicidade, status, data_inicio, proximo_vencimento").order("cliente_nome").limit(1000),
      supabase.from("contratos").select("id, numero, cliente_id, status, valor, data_inicio, proximo_vencimento, clientes ( nome )").limit(1000),
      supabase.from("logistica_contratos").select("*"),
      supabase.from("clientes").select("id, nome, endereco, bairro, cidade, email, telefone, sindico").limit(3000),
    ]);
    setCadastro((cli.data ?? []) as CadCliente[]);
    if (op.error) setSemTabela(true); else setSemTabela(false);
    const lista: ContratoLog[] = [];
    (ca.data ?? []).forEach((c: any) => lista.push({ ref: `ca:${c.id}`, origem: "ca", titulo: c.nome || "Contrato", cliente: c.cliente_nome || "Cliente", valor: c.valor ?? null, periodicidade: c.periodicidade ?? null, statusFin: String(c.status ?? ""), vencimento: c.proximo_vencimento ?? null, inicio: c.data_inicio ?? null }));
    (ct.data ?? []).forEach((c: any) => lista.push({ clienteId: c.cliente_id ?? null, ref: `ct:${c.id}`, origem: "ct", titulo: `Contrato ${c.numero}`, cliente: c.clientes?.nome || "Cliente", valor: c.valor ?? null, periodicidade: null, statusFin: String(c.status ?? ""), vencimento: c.proximo_vencimento ?? null, inicio: c.data_inicio ?? null }));
    setContratos(lista);
    setOps(Object.fromEntries(((op.data ?? []) as Operacional[]).map(o => [o.ref, o])));
    setCarregando(false);
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  const hoje = hojeISO();
  const porContrato = useMemo(() => {
    const m: Record<string, AtendResumo[]> = {};
    atendimentos.forEach(a => { if (a.contrato_ref && a.status !== "Cancelado") (m[a.contrato_ref] ??= []).push(a); });
    return m;
  }, [atendimentos]);

  function situacao(c: ContratoLog): Situ {
    const mine = porContrato[c.ref] ?? [];
    const prog = mine.filter(a => (a.status === "Programado" || a.status === "Em andamento") && a.data_agendada).sort((a, b) => (a.data_agendada ?? "").localeCompare(b.data_agendada ?? ""));
    const futura = prog.find(a => (a.data_agendada ?? "") >= hoje);
    if (futura) return { nivel: 3, rot: "Visita agendada", cor: "bg-blue-100 text-blue-700", detalhe: `${dBR(futura.data_agendada)}${futura.hora_inicio ? ` às ${futura.hora_inicio.slice(0, 5)}` : ""}` };
    const passada = prog.find(a => (a.data_agendada ?? "") < hoje);
    if (passada) return { nivel: 0, rot: "Visita em aberto", cor: "bg-red-100 text-red-600", detalhe: `marcada para ${dBR(passada.data_agendada)} e não concluída` };
    const freq = ops[c.ref]?.frequencia_meses ?? 6;
    const o = ops[c.ref];
    const feitas = [...mine.filter(a => a.status === "Concluído" && a.data_agendada).map(a => a.data_agendada as string), o?.visita1_data, o?.visita2_data].filter((x): x is string => !!x).sort().reverse();
    const base = feitas[0] ?? (c.inicio ? c.inicio.slice(0, 10) : null);
    if (!base) return { nivel: 1, rot: "Sem visita registrada", cor: "bg-amber-100 text-amber-700", detalhe: "agende a primeira visita" };
    const prox = somaMeses(base, freq);
    const d = diasEntre(hoje, prox);
    if (d < 0) return { nivel: 0, rot: "Visita atrasada", cor: "bg-red-100 text-red-600", detalhe: `devida desde ${dBR(prox)} (${-d} dias)` };
    if (d <= 30) return { nivel: 1, rot: "Agendar em breve", cor: "bg-amber-100 text-amber-700", detalhe: `próxima visita até ${dBR(prox)}` };
    return { nivel: 4, rot: "Em dia", cor: "bg-emerald-100 text-emerald-700", detalhe: `próxima visita até ${dBR(prox)}` };
  }

  const ativo = (c: ContratoLog) => ops[c.ref]?.em_atividade ?? true;
  const linhas = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return contratos
      .filter(c => filtro === "todos" || (filtro === "atividade" ? ativo(c) : !ativo(c)))
      .filter(c => !q || `${c.cliente} ${c.titulo} ${ops[c.ref]?.endereco ?? ""}`.toLowerCase().includes(q))
      .map(c => ({ c, s: situacao(c) }))
      .sort((a, b) => a.s.nivel - b.s.nivel || a.c.cliente.localeCompare(b.c.cliente));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contratos, ops, porContrato, filtro, busca, hoje]);

  const emAtividade = contratos.filter(ativo);
  const precisam = emAtividade.filter(c => situacao(c).nivel <= 1).length;
  const agendadas = emAtividade.filter(c => situacao(c).nivel === 3).length;

  async function alternarAtividade(c: ContratoLog) {
    const atual = ops[c.ref]; const novo = !(atual?.em_atividade ?? true);
    if (!novo && !confirm(`Pausar "${c.cliente}"? O contrato sai da lista "Em atividade" (não é apagado) e pode ser reativado quando quiser.`)) return;
    await supabase.from("logistica_contratos").upsert({ ...(atual ?? { ref: c.ref }), ref: c.ref, em_atividade: novo, atualizado_em: new Date().toISOString() });
    await carregar();
  }
  function cadDe(c: ContratoLog): CadCliente | undefined {
    if (c.clienteId) { const x = cadastro.find(k => k.id === c.clienteId); if (x) return x; }
    const n = norm(c.cliente);
    return cadastro.find(k => norm(k.nome) === n) ?? cadastro.find(k => { const m = norm(k.nome); return m.length > 4 && (m.includes(n) || n.includes(m)); });
  }
  type Slot = { n: 1 | 2; at?: AtendResumo; manual?: string | null };
  function slotsDe(c: ContratoLog): Slot[] {
    const o = ops[c.ref]; const ini = o?.ciclo_inicio ?? "";
    const mine = (porContrato[c.ref] ?? []).filter(a => (a.criado_em ?? "").slice(0, 10) >= ini);
    return ([1, 2] as const).map(n => ({ n, at: mine.filter(a => a.contrato_visita === n).sort((a, b) => (b.criado_em ?? "").localeCompare(a.criado_em ?? ""))[0], manual: n === 1 ? o?.visita1_data : o?.visita2_data }));
  }
  const slotCheio = (x: Slot) => !!x.at || !!x.manual;
  async function salvarOp(ref: string, patch: Record<string, unknown>) {
    const atual = ops[ref];
    await supabase.from("logistica_contratos").upsert({ em_atividade: atual?.em_atividade ?? true, ...patch, ref, atualizado_em: new Date().toISOString() });
  }
  async function registrarRealizado(c: ContratoLog, x: Slot, data: string) {
    if (x.at && (x.at.status === "Programado" || x.at.status === "Em andamento")) {
      if (!confirm(`Já existe uma visita agendada para o atendimento ${x.n}. Registrar como realizado em ${dBR(data)} cancela esse agendamento (e o card no pipeline). Continuar?`)) return;
      await supabase.from("atendimentos").update({ status: "Cancelado" }).eq("id", x.at.id);
      await supabase.from("logistica_pedidos").update({ etapa: "cancelado" }).eq("atendimento_id", x.at.id);
    }
    await salvarOp(c.ref, { [`visita${x.n}_data`]: data || null });
    await carregar(); onAtualizar();
  }
  async function novoCiclo(c: ContratoLog) {
    if (!confirm("Iniciar um novo ciclo? O atendimento 1 e o 2 voltam a ficar livres (o histórico de visitas continua guardado).")) return;
    await salvarOp(c.ref, { visita1_data: null, visita2_data: null, ciclo_inicio: hojeISO() });
    await carregar();
  }
  function agendar(c: ContratoLog, n?: 1 | 2) {
    const sl = slotsDe(c); const livre = sl.find(x => !slotCheio(x));
    const visita = n ?? livre?.n ?? 2;
    const o = ops[c.ref]; const cad = cadDe(c);
    onAgendar({
      contrato_ref: c.ref, contrato_visita: visita, titulo: `Manutenção ${visita}º atendimento — ${c.cliente}`, cliente_nome: c.cliente, cliente_email: o?.contato_email || cad?.email || "", cliente_id: cad?.id ?? "", endereco: o?.endereco || enderecoCad(cad),
      responsaveis: o?.responsavel_padrao ? [o.responsavel_padrao] : [], atividade: "Manutenção preventiva",
      descricao: [`Visita do ${c.titulo}${o?.portas ? ` · ${o.portas} portas` : ""}`, (o?.contato_nome || cad?.sindico) ? `Contato: ${[o?.contato_nome || cad?.sindico, o?.contato_tel || cad?.telefone].filter(Boolean).join(" · ")}` : "", o?.observacoes ?? ""].filter(Boolean).join("\n"),
    });
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {([["Em atividade", emAtividade.length, "text-gray-900"], ["Precisam de agendamento", precisam, "text-red-600"], ["Com visita agendada", agendadas, "text-blue-600"], ["Pausados", contratos.length - emAtividade.length, "text-gray-400"]] as const).map(([r, n, cor]) => (
          <div key={r} className="rounded-xl border border-gray-200 bg-white p-3"><p className={cn("text-2xl font-black", cor)}>{n}</p><p className="text-[11px] font-semibold text-gray-500">{r}</p></div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex gap-1 rounded-full bg-gray-100 p-1">
          {([["atividade", "Em atividade"], ["pausados", "Pausados"], ["todos", "Todos"]] as const).map(([k, r]) => (
            <button key={k} onClick={() => setFiltro(k)} className={cn("rounded-full px-3.5 py-1.5 text-xs font-semibold", filtro === k ? "bg-white text-gray-900 shadow" : "text-gray-500")}>{r}</button>
          ))}
        </div>
        <div className="relative ml-auto min-w-[10rem] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" />
          <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar cliente ou endereço" className="w-full rounded-lg border border-gray-200 bg-white py-2 pl-9 pr-3 text-xs text-gray-900" />
        </div>
        <Link to="/painel/contratos" className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50"><FileText className="h-3.5 w-3.5" />Contratos (financeiro)</Link>
      </div>

      {semTabela && <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-700">Falta rodar o SQL <strong>20270102_contratos_logistica.sql</strong> no Supabase (SQL Editor) para salvar os dados operacionais e ligar as visitas aos contratos.</p>}
      {carregando && <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-gray-300" /></div>}
      {!carregando && linhas.length === 0 && <p className="rounded-xl border border-dashed border-gray-300 p-10 text-center text-sm text-gray-500">Nenhum contrato neste filtro.</p>}

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
        {linhas.map(({ c, s }) => {
          const o = ops[c.ref]; const hist = (porContrato[c.ref] ?? []).slice().sort((a, b) => (b.data_agendada ?? "").localeCompare(a.data_agendada ?? ""));
          const abre = aberto === c.ref; const parado = !ativo(c);
          return (
            <article key={c.ref} className={cn("border-b border-gray-100 last:border-0", parado && "opacity-70")}>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                <div className="min-w-0 flex-1 basis-60">
                  <p className="truncate text-sm font-bold text-gray-900">{c.cliente}</p>
                  <p className="truncate text-[11px] text-gray-500">{c.titulo}{c.valor != null ? ` · ${brl(c.valor)}${c.periodicidade ? `/${c.periodicidade}` : ""}` : ""} · a cada {o?.frequencia_meses ?? 6} meses{o?.portas ? ` · ${o.portas} portas` : ""}</p>
                  {(() => { const cad = cadDe(c); const t = [o?.endereco || enderecoCad(cad), o?.contato_nome || cad?.sindico, o?.contato_tel || cad?.telefone].filter(Boolean).join(" · "); return t ? <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-gray-400"><MapPin className="h-3 w-3 shrink-0" />{t}</p> : null; })()}
                </div>
                <div className="basis-52 text-left sm:text-right">
                  <span className={cn("inline-block rounded-full px-2 py-0.5 text-[10px] font-bold", parado ? "bg-gray-100 text-gray-500" : s.cor)}>{parado ? "Pausado" : s.rot}</span>
                  {!parado && <p className="mt-0.5 text-[11px] text-gray-500">{s.detalhe}</p>}
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {!parado && (slotsDe(c).some(x => !slotCheio(x)) ? <button onClick={() => agendar(c)} className="flex items-center gap-1.5 rounded-lg bg-[#1a6b2f] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#155824]"><CalendarPlus className="h-3.5 w-3.5" />Agendar {slotsDe(c).find(x => !slotCheio(x))!.n}º</button> : <span className="rounded-lg bg-emerald-100 px-2.5 py-1.5 text-[11px] font-bold text-emerald-700">Ciclo completo</span>)}
                  <button onClick={() => setEditar(c)} className="flex items-center gap-1 rounded-lg bg-gray-100 px-2.5 py-1.5 text-xs font-semibold text-gray-700"><Pencil className="h-3 w-3" />Dados</button>
                  <button onClick={() => setAberto(abre ? null : c.ref)} className="flex items-center gap-1 rounded-lg bg-gray-100 px-2.5 py-1.5 text-xs font-semibold text-gray-700"><History className="h-3 w-3" />{hist.length}{abre ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}</button>
                  <button onClick={() => alternarAtividade(c)} title={parado ? "Reativar" : "Pausar"} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700">{parado ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}</button>
                </div>
              </div>
              {abre && (
                <div className="grid gap-2 bg-gray-50 px-4 pt-3 sm:grid-cols-2">
                  {slotsDe(c).map(x => (
                    <div key={x.n} className="rounded-lg border border-gray-200 bg-white p-3">
                      <p className="text-xs font-bold text-gray-800">{x.n}º atendimento</p>
                      {x.at ? (
                        <p className="mt-1 text-xs text-gray-600">Agendado: <strong>{dBR(x.at.data_agendada)}</strong> · {x.at.status}</p>
                      ) : x.manual ? (
                        <p className="mt-1 text-xs text-emerald-700">Realizado em <strong>{dBR(x.manual)}</strong></p>
                      ) : <p className="mt-1 text-xs text-gray-400">Livre</p>}
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        {!parado && <button onClick={() => agendar(c, x.n)} className="flex items-center gap-1 rounded-lg bg-[#1a6b2f] px-2.5 py-1 text-[11px] font-bold text-white"><CalendarPlus className="h-3 w-3" />{x.at ? "Reagendar" : "Agendar"}</button>}
                        <label className="flex items-center gap-1 text-[11px] font-semibold text-gray-500">já realizado em
                          <input type="date" defaultValue={x.manual ?? ""} key={`${c.ref}${x.n}${x.manual ?? ""}`} onChange={e => registrarRealizado(c, x, e.target.value)} className="rounded border border-gray-200 bg-white px-1.5 py-1 text-[11px] text-gray-800" />
                        </label>
                      </div>
                    </div>
                  ))}
                  {slotsDe(c).every(slotCheio) && <button onClick={() => novoCiclo(c)} className="rounded-lg border border-dashed border-gray-300 py-2 text-xs font-semibold text-gray-500 hover:bg-white sm:col-span-2">Iniciar novo ciclo (libera o 1º e o 2º atendimento)</button>}
                </div>
              )}
              {abre && (
                <ul className="space-y-1 bg-gray-50 px-4 py-3">
                  {hist.length === 0 && <li className="text-xs text-gray-400">Nenhuma visita ligada a este contrato ainda.</li>}
                  {hist.map(a => (
                    <li key={a.id}><button onClick={() => onAbrirAtendimento(a.id)} className="flex w-full items-center gap-2 rounded-lg bg-white px-3 py-2 text-left text-xs hover:bg-gray-100">
                      <span className="font-semibold text-gray-800">{dBR(a.data_agendada)}{a.hora_inicio ? ` · ${a.hora_inicio.slice(0, 5)}` : ""}</span>
                      <span className="flex-1 truncate text-gray-500">{a.responsaveis?.join(", ") || "sem responsável"}</span>
                      <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold", a.status === "Concluído" ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700")}>{a.status}</span>
                    </button></li>
                  ))}
                </ul>
              )}
            </article>
          );
        })}
      </div>

      {editar && <ModalDados contrato={editar} atual={ops[editar.ref]} cad={cadDe(editar)} onFechar={() => setEditar(null)} onSalvo={() => { setEditar(null); void carregar(); }} />}
    </div>
  );
}

function ModalDados({ contrato, atual, cad, onFechar, onSalvo }: { contrato: ContratoLog; atual?: Operacional; cad?: CadCliente; onFechar: () => void; onSalvo: () => void }) {
  const [f, setF] = useState({
    endereco: atual?.endereco ?? enderecoCad(cad), contato_nome: atual?.contato_nome ?? cad?.sindico ?? "", contato_tel: atual?.contato_tel ?? cad?.telefone ?? "", contato_email: atual?.contato_email ?? cad?.email ?? "",
    frequencia_meses: String(atual?.frequencia_meses ?? 6), portas: atual?.portas != null ? String(atual.portas) : "", responsavel_padrao: atual?.responsavel_padrao ?? "", observacoes: atual?.observacoes ?? "",
  });
  const [salvando, setSalvando] = useState(false); const [erro, setErro] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF(x => ({ ...x, [k]: e.target.value }));
  async function salvar() {
    const freq = parseInt(f.frequencia_meses, 10);
    if (!(freq >= 1 && freq <= 36)) return setErro("Frequência de visita: de 1 a 36 meses.");
    setSalvando(true); setErro(null);
    const { error } = await supabase.from("logistica_contratos").upsert({
      ref: contrato.ref, em_atividade: atual?.em_atividade ?? true, endereco: f.endereco.trim() || null, contato_nome: f.contato_nome.trim() || null, contato_tel: f.contato_tel.trim() || null,
      contato_email: f.contato_email.trim() || null, frequencia_meses: freq, portas: f.portas ? parseInt(f.portas, 10) : null, responsavel_padrao: f.responsavel_padrao.trim() || null,
      observacoes: f.observacoes.trim() || null, atualizado_em: new Date().toISOString(),
    });
    setSalvando(false);
    if (error) return setErro("Não consegui salvar: " + error.message);
    onSalvo();
  }
  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/50 sm:items-center sm:p-4" onClick={onFechar}>
      <div className="flex max-h-[92vh] w-full max-w-lg flex-col rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
          <div className="min-w-0"><p className="text-sm font-bold text-gray-900">Dados operacionais</p><p className="truncate text-xs text-gray-500">{contrato.cliente} · {contrato.titulo}</p></div>
          <button onClick={onFechar} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100"><X className="h-4 w-4" /></button>
        </div>
        <div className="space-y-3 overflow-y-auto p-5">
          <label className="block text-xs font-semibold text-gray-600">Endereço das visitas<textarea rows={2} value={f.endereco} onChange={set("endereco")} className={cn(campo, "mt-1")} /></label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs font-semibold text-gray-600">Contato (nome)<input value={f.contato_nome} onChange={set("contato_nome")} className={cn(campo, "mt-1")} /></label>
            <label className="block text-xs font-semibold text-gray-600">Telefone<input value={f.contato_tel} onChange={set("contato_tel")} className={cn(campo, "mt-1")} /></label>
          </div>
          <label className="block text-xs font-semibold text-gray-600">E-mail do contato <span className="font-normal text-gray-400">(usado para avisar o agendamento)</span><input type="email" value={f.contato_email} onChange={set("contato_email")} className={cn(campo, "mt-1")} /></label>
          <div className="grid grid-cols-3 gap-3">
            <label className="block text-xs font-semibold text-gray-600">Visita a cada (meses)<input type="number" min={1} max={36} value={f.frequencia_meses} onChange={set("frequencia_meses")} className={cn(campo, "mt-1")} /></label>
            <label className="block text-xs font-semibold text-gray-600">Portas<input type="number" min={0} value={f.portas} onChange={set("portas")} className={cn(campo, "mt-1")} /></label>
            <label className="block text-xs font-semibold text-gray-600">Responsável<input value={f.responsavel_padrao} onChange={set("responsavel_padrao")} placeholder="Ex.: Rafael Nunes" className={cn(campo, "mt-1")} /></label>
          </div>
          <label className="block text-xs font-semibold text-gray-600">Observações<textarea rows={3} value={f.observacoes} onChange={set("observacoes")} placeholder="Acesso, horários, cuidados…" className={cn(campo, "mt-1")} /></label>
          {erro && <p className="rounded-lg bg-red-50 p-2.5 text-xs font-medium text-red-600">{erro}</p>}
        </div>
        <div className="flex gap-2 border-t border-gray-100 px-5 py-4">
          <button onClick={onFechar} className="rounded-lg border border-gray-200 px-4 py-2.5 text-sm font-medium text-gray-600">Cancelar</button>
          <button onClick={salvar} disabled={salvando} className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#1a6b2f] py-2.5 text-sm font-bold text-white disabled:opacity-60">{salvando && <Loader2 className="h-4 w-4 animate-spin" />}Salvar</button>
        </div>
      </div>
    </div>
  );
}
