import { useCallback, useEffect, useState } from "react";
import { Bot, Cpu, Plus, Trash2, X, User } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

export type Resp = { tarefa: string; papel: "R" | "A" | "C" | "I" };
export type Indicador = { nome: string; meta: string; lucro: string };
/** Ligação de um agente/bot com um departamento ou cargo do organograma.
 *  alvo: "dept:Comercial", "cargo:Coordenador", "raiz" ou alternativas separadas por "|" (usa a primeira que existir). */
export type Conexao = { alvo: string; entrega: string };
export type Membro = {
  id: string; tipo: "pessoa" | "agente" | "bot"; nome: string; funcao: string | null; missao: string | null;
  situacao: "ativo" | "planejado" | "pausado"; como_roda: string | null; supervisor: string | null; usuario_id: string | null;
  responsabilidades: Resp[]; obrigacoes: string[]; indicadores: Indicador[]; ordem: number;
  conexoes?: Conexao[];
};

export const DEPARTAMENTOS_BASE = ["Diretoria", "Operações", "Técnica", "Comercial", "Administrativo"];

/** Ligações padrão (vale enquanto a ficha não tiver conexões próprias salvas). */
export const CONEXOES_PADRAO: Record<string, Conexao[]> = {
  "Agente de Logística": [
    { alvo: "cargo:Coordenador|dept:Operações", entrega: "Plano de compras, serviços e prazo de cada pedido pago, pronto para aprovação, e o texto de previsão para o cliente." },
    { alvo: "dept:Técnica", entrega: "Tempo estimado por serviço (base: planilha Master Serviços, média de 3h10 por atendimento) para montar a agenda da equipe técnica." },
    { alvo: "dept:Administrativo", entrega: "Lista de materiais a comprar com quantidade, para o pedido ao fornecedor." },
  ],
  "Fiscal de Prazos": [
    { alvo: "cargo:Coordenador|dept:Operações", entrega: "E-mail diário, agrupado por cliente: compras pendentes e pedidos com prazo em risco." },
    { alvo: "raiz", entrega: "Pedidos em risco de atraso para decisão do dono, com 5 dias ou mais de antecedência." },
  ],
  "Agente Financeiro": [
    { alvo: "dept:Administrativo", entrega: "Boletos e notas por vencer e vencidos, separando cliente e fornecedor." },
    { alvo: "raiz", entrega: "Relatório de segunda-feira: caixa, ticket médio e quanto falta vender para bater a meta." },
  ],
  "Agente Comercial": [
    { alvo: "cargo:Vendedor|dept:Comercial", entrega: "Foco de vendas da semana: renovações vencidas, leads parados e clientes de maior valor." },
    { alvo: "raiz", entrega: "Resultado comercial da semana: propostas, fechamentos e renovações." },
  ],
  "Bot Conta Azul": [
    { alvo: "dept:Administrativo", entrega: "Vendas, cobranças, contas a pagar e saldos atualizados toda madrugada, sem digitar nada." },
  ],
  "Bot de Status de Clientes": [
    { alvo: "dept:Comercial", entrega: "Cada cliente marcado como ativo ou inativo: ativo é só quem teve venda faturada nos últimos 6 meses." },
  ],
  "Bot de Renovações": [
    { alvo: "cargo:Vendedor|dept:Comercial", entrega: "Uma renovação aberta para cada serviço faturado, com contagem regressiva de 6 meses; as vencidas ficam no topo piscando em vermelho." },
  ],
  "Bot de Custo de Deslocamento": [
    { alvo: "dept:Operações", entrega: "Combustível, alimentação e pedágio divididos por igual entre os clientes atendidos no dia." },
    { alvo: "dept:Administrativo", entrega: "Custo real de deslocamento por cliente para a conta de lucro." },
  ],
  "Bot AppSheet": [
    { alvo: "dept:Técnica", entrega: "Serviço (DTE) e vistoria (DTS) criados no AppSheet já com o cliente certo, sem digitar o nome." },
    { alvo: "cargo:Coordenador|dept:Operações", entrega: "Ordem de serviço gerada a partir do agendamento do painel." },
  ],
  "Bot do Portal do Cliente": [
    { alvo: "dept:Comercial", entrega: "Portal do cliente em dia com o sistema interno: agendamentos, chamados, certificados e histórico." },
    { alvo: "dept:Administrativo", entrega: "Nota fiscal e boletos do cliente disponíveis no portal." },
  ],
};

export function conexoesDe(m: Pick<Membro, "nome" | "conexoes">): Conexao[] {
  return m.conexoes && m.conexoes.length > 0 ? m.conexoes : (CONEXOES_PADRAO[m.nome] ?? []);
}

export function rotuloAlvo(alvo: string): string {
  return alvo.split("|").map(p => {
    if (p === "raiz") return "PORTIBRAS (direção)";
    if (p.startsWith("dept:")) return `Departamento ${p.slice(5)}`;
    if (p.startsWith("cargo:")) return `Cargo "${p.slice(6)}"`;
    return p;
  }).join(" ou ");
}

const PAPEIS: Record<Resp["papel"], { nome: string; cor: string }> = {
  R: { nome: "Responsável (faz)", cor: "bg-emerald-100 text-emerald-700" },
  A: { nome: "Aprova (decide)", cor: "bg-amber-100 text-amber-700" },
  C: { nome: "Consultado", cor: "bg-sky-100 text-sky-700" },
  I: { nome: "Informado", cor: "bg-gray-100 text-gray-600" },
};
const SIT: Record<Membro["situacao"], string> = {
  ativo: "bg-green-100 text-green-700", planejado: "bg-blue-100 text-blue-700", pausado: "bg-gray-100 text-gray-500",
};

export function useMembros() {
  const [membros, setMembros] = useState<Membro[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [semTabela, setSemTabela] = useState(false);
  const carregar = useCallback(async () => {
    const { data, error } = await supabase.from("equipe_membros").select("*").order("ordem", { ascending: true });
    if (error) setSemTabela(true);
    setMembros((data ?? []) as Membro[]);
    setCarregando(false);
  }, []);
  useEffect(() => { carregar(); }, [carregar]);
  return { membros, carregando, semTabela, recarregar: carregar };
}

/** Aba "Agentes e bots" */
export function PainelAgentesBots({ membros, carregando, semTabela, podeEditar, onAbrir }: {
  membros: Membro[]; carregando: boolean; semTabela: boolean; podeEditar: boolean; onAbrir: (m: Membro) => void;
}) {
  const lista = membros.filter(m => m.tipo !== "pessoa");
  if (carregando) return <p className="py-10 text-center text-sm text-gray-400">Carregando…</p>;
  if (semTabela || lista.length === 0)
    return <p className="rounded-xl border border-gray-200 bg-white p-6 text-sm text-gray-500">Ainda sem fichas. Rode a migration <code>20261217_gestao_equipe.sql</code> no Supabase.</p>;
  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {lista.map(m => (
        <button key={m.id} onClick={() => onAbrir(m)} className="flex flex-col gap-2 rounded-xl border border-gray-200 bg-white p-4 text-left shadow-sm transition hover:border-[#1a6b2f]/40 hover:shadow">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className={cn("rounded-lg p-2", m.tipo === "agente" ? "bg-violet-50 text-violet-600" : "bg-slate-100 text-slate-600")}>
                {m.tipo === "agente" ? <Cpu className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
              </span>
              <div>
                <p className="text-sm font-semibold text-gray-900">{m.nome}</p>
                <p className="text-[11px] uppercase tracking-wide text-gray-400">{m.tipo === "agente" ? "Agente de IA" : "Bot automático"}</p>
              </div>
            </div>
            <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium capitalize", SIT[m.situacao])}>{m.situacao}</span>
          </div>
          <p className="text-xs text-gray-600">{m.funcao}</p>
          {m.como_roda && <p className="text-[11px] text-gray-400">⏱ {m.como_roda}</p>}
          <div className="mt-auto flex items-center justify-between border-t border-gray-100 pt-2 text-[11px] text-gray-500">
            <span>{m.indicadores.length} indicador{m.indicadores.length !== 1 ? "es" : ""} · {m.responsabilidades.length} responsabilidades</span>
            {m.supervisor && <span>Supervisor: {m.supervisor}</span>}
          </div>
          {podeEditar && <span className="sr-only">editável</span>}
        </button>
      ))}
    </div>
  );
}

/** Ficha de funções: função, missão, responsabilidades (RACI), obrigações e indicadores */
export function FichaModal({ membro, podeEditar, onClose, onSalvo }: { membro: Membro; podeEditar: boolean; onClose: () => void; onSalvo: () => void }) {
  const [m, setM] = useState<Membro>({ ...membro, responsabilidades: [...membro.responsabilidades], obrigacoes: [...membro.obrigacoes], indicadores: [...membro.indicadores], conexoes: membro.tipo === "pessoa" ? [] : conexoesDe(membro).map(c => ({ ...c })) });
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const campo = "w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-800 outline-none focus:border-[#1a6b2f] disabled:bg-gray-50 disabled:text-gray-700";

  async function salvar() {
    setSalvando(true); setErro(null);
    const { id, criado_em: _c, atualizado_em: _a, ...resto } = m as Membro & { criado_em?: string; atualizado_em?: string };
    const dados: Record<string, unknown> = { ...resto, atualizado_em: new Date().toISOString() };
    const gravar = (d: Record<string, unknown>) => id ? supabase.from("equipe_membros").update(d).eq("id", id) : supabase.from("equipe_membros").insert(d);
    let { error } = await gravar(dados);
    if (error && /conexoes/i.test(error.message)) {
      // migration do mapa ainda não rodou: salva a ficha sem as conexões
      const { conexoes: _x, ...semConexoes } = dados;
      ({ error } = await gravar(semConexoes));
      if (!error) { setSalvando(false); onSalvo(); onClose(); alert("Ficha salva. As conexões do mapa só serão gravadas depois de rodar a migration 20261218_organograma_mapa.sql no Supabase."); return; }
    }
    setSalvando(false);
    if (error) { setErro(error.message); return; }
    onSalvo(); onClose();
  }

  const Icone = m.tipo === "pessoa" ? User : m.tipo === "agente" ? Cpu : Bot;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="my-6 w-full max-w-3xl rounded-2xl bg-white p-6 shadow-xl">
        <div className="mb-5 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="rounded-xl bg-[#1a6b2f]/10 p-2.5 text-[#1a6b2f]"><Icone className="h-5 w-5" /></span>
            <div>
              <h2 className="text-lg font-semibold text-gray-900">{m.nome}</h2>
              <p className="text-xs text-gray-500">Ficha de funções · {m.tipo === "pessoa" ? "Pessoa" : m.tipo === "agente" ? "Agente de IA" : "Bot automático"}</p>
            </div>
          </div>
          <button onClick={onClose} className="rounded-md p-1.5 text-gray-400 hover:bg-gray-100"><X className="h-4 w-4" /></button>
        </div>

        <div className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-semibold uppercase tracking-wide text-gray-500">Função / cargo
              <input disabled={!podeEditar} className={cn(campo, "mt-1 font-normal normal-case tracking-normal")} value={m.funcao ?? ""} onChange={e => setM({ ...m, funcao: e.target.value })} /></label>
            <label className="text-xs font-semibold uppercase tracking-wide text-gray-500">Responde a
              <input disabled={!podeEditar} className={cn(campo, "mt-1 font-normal normal-case tracking-normal")} value={m.supervisor ?? ""} onChange={e => setM({ ...m, supervisor: e.target.value })} /></label>
          </div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-gray-500">Missão (resultado que gera lucro)
            <textarea disabled={!podeEditar} rows={2} className={cn(campo, "mt-1 font-normal normal-case tracking-normal")} value={m.missao ?? ""} onChange={e => setM({ ...m, missao: e.target.value })} /></label>
          {m.tipo !== "pessoa" && (
            <label className="block text-xs font-semibold uppercase tracking-wide text-gray-500">Quando e como trabalha
              <input disabled={!podeEditar} className={cn(campo, "mt-1 font-normal normal-case tracking-normal")} value={m.como_roda ?? ""} onChange={e => setM({ ...m, como_roda: e.target.value })} /></label>
          )}

          <section>
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">Responsabilidades (quem faz, quem aprova)</p>
            <p className="mb-2 text-[11px] text-gray-400">R = responsável que executa · A = aprova e responde pelo resultado · C = consultado · I = informado</p>
            <div className="space-y-2">
              {m.responsabilidades.map((r, i) => (
                <div key={i} className="flex gap-2">
                  <input disabled={!podeEditar} className={campo} value={r.tarefa} onChange={e => setM({ ...m, responsabilidades: m.responsabilidades.map((x, j) => j === i ? { ...x, tarefa: e.target.value } : x) })} />
                  <select disabled={!podeEditar} className={cn(campo, "w-44 shrink-0")} value={r.papel} onChange={e => setM({ ...m, responsabilidades: m.responsabilidades.map((x, j) => j === i ? { ...x, papel: e.target.value as Resp["papel"] } : x) })}>
                    {(Object.keys(PAPEIS) as Resp["papel"][]).map(p => <option key={p} value={p}>{p} · {PAPEIS[p].nome}</option>)}
                  </select>
                  {podeEditar && <button onClick={() => setM({ ...m, responsabilidades: m.responsabilidades.filter((_, j) => j !== i) })} className="rounded-md p-2 text-gray-400 hover:bg-red-50 hover:text-red-500"><Trash2 className="h-4 w-4" /></button>}
                </div>
              ))}
              {podeEditar && <button onClick={() => setM({ ...m, responsabilidades: [...m.responsabilidades, { tarefa: "", papel: "R" }] })} className="flex items-center gap-1 text-xs font-medium text-[#1a6b2f]"><Plus className="h-3.5 w-3.5" />Adicionar responsabilidade</button>}
            </div>
          </section>

          <section>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Obrigações (regras que não podem falhar)</p>
            <div className="space-y-2">
              {m.obrigacoes.map((o, i) => (
                <div key={i} className="flex gap-2">
                  <input disabled={!podeEditar} className={campo} value={o} onChange={e => setM({ ...m, obrigacoes: m.obrigacoes.map((x, j) => j === i ? e.target.value : x) })} />
                  {podeEditar && <button onClick={() => setM({ ...m, obrigacoes: m.obrigacoes.filter((_, j) => j !== i) })} className="rounded-md p-2 text-gray-400 hover:bg-red-50 hover:text-red-500"><Trash2 className="h-4 w-4" /></button>}
                </div>
              ))}
              {podeEditar && <button onClick={() => setM({ ...m, obrigacoes: [...m.obrigacoes, ""] })} className="flex items-center gap-1 text-xs font-medium text-[#1a6b2f]"><Plus className="h-3.5 w-3.5" />Adicionar obrigação</button>}
            </div>
          </section>

          {m.tipo !== "pessoa" && (
            <section>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">Conexões no organograma (o que entrega a quem)</p>
              <p className="mb-2 text-[11px] text-gray-400">Cada linha vira uma conexão no mapa do organograma. Passe o mouse na linha para ver esta entrega.</p>
              <div className="space-y-2">
                {(m.conexoes ?? []).map((c, i) => {
                  const opcoes = Array.from(new Set([c.alvo, "raiz", ...DEPARTAMENTOS_BASE.map(d => `dept:${d}`)]));
                  return (
                    <div key={i} className="rounded-lg border border-gray-100 bg-gray-50 p-3">
                      <div className="flex gap-2">
                        <select disabled={!podeEditar} className={campo} value={c.alvo} onChange={e => setM({ ...m, conexoes: (m.conexoes ?? []).map((x, j) => j === i ? { ...x, alvo: e.target.value } : x) })}>
                          {opcoes.map(o => <option key={o} value={o}>{rotuloAlvo(o)}</option>)}
                        </select>
                        {podeEditar && <button onClick={() => setM({ ...m, conexoes: (m.conexoes ?? []).filter((_, j) => j !== i) })} className="rounded-md p-2 text-gray-400 hover:bg-red-50 hover:text-red-500"><Trash2 className="h-4 w-4" /></button>}
                      </div>
                      <input disabled={!podeEditar} placeholder="O que ele entrega nessa ligação" className={cn(campo, "mt-2")} value={c.entrega} onChange={e => setM({ ...m, conexoes: (m.conexoes ?? []).map((x, j) => j === i ? { ...x, entrega: e.target.value } : x) })} />
                    </div>
                  );
                })}
                {podeEditar && <button onClick={() => setM({ ...m, conexoes: [...(m.conexoes ?? []), { alvo: "dept:Operações", entrega: "" }] })} className="flex items-center gap-1 text-xs font-medium text-[#1a6b2f]"><Plus className="h-3.5 w-3.5" />Adicionar conexão</button>}
              </div>
            </section>
          )}

          <section>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Indicadores que geram lucro</p>
            <div className="space-y-2">
              {m.indicadores.map((it, i) => (
                <div key={i} className="rounded-lg border border-gray-100 bg-gray-50 p-3">
                  <div className="flex gap-2">
                    <input disabled={!podeEditar} placeholder="Indicador" className={campo} value={it.nome} onChange={e => setM({ ...m, indicadores: m.indicadores.map((x, j) => j === i ? { ...x, nome: e.target.value } : x) })} />
                    <input disabled={!podeEditar} placeholder="Meta" className={cn(campo, "w-44 shrink-0")} value={it.meta} onChange={e => setM({ ...m, indicadores: m.indicadores.map((x, j) => j === i ? { ...x, meta: e.target.value } : x) })} />
                    {podeEditar && <button onClick={() => setM({ ...m, indicadores: m.indicadores.filter((_, j) => j !== i) })} className="rounded-md p-2 text-gray-400 hover:bg-red-50 hover:text-red-500"><Trash2 className="h-4 w-4" /></button>}
                  </div>
                  <input disabled={!podeEditar} placeholder="Como isso gera lucro para a empresa" className={cn(campo, "mt-2")} value={it.lucro} onChange={e => setM({ ...m, indicadores: m.indicadores.map((x, j) => j === i ? { ...x, lucro: e.target.value } : x) })} />
                </div>
              ))}
              {podeEditar && <button onClick={() => setM({ ...m, indicadores: [...m.indicadores, { nome: "", meta: "", lucro: "" }] })} className="flex items-center gap-1 text-xs font-medium text-[#1a6b2f]"><Plus className="h-3.5 w-3.5" />Adicionar indicador</button>}
            </div>
          </section>
        </div>

        {erro && <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-600">{erro}</p>}
        <div className="mt-6 flex justify-end gap-3">
          <button onClick={onClose} className="rounded-lg border border-gray-200 px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50">{podeEditar ? "Cancelar" : "Fechar"}</button>
          {podeEditar && <button onClick={salvar} disabled={salvando} className="rounded-lg bg-[#1a6b2f] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#155824] disabled:opacity-60">{salvando ? "Salvando…" : "Salvar ficha"}</button>}
        </div>
      </div>
    </div>
  );
}

export function novaFichaPessoa(nome: string, usuarioId: string): Membro {
  return { id: "", tipo: "pessoa", nome, funcao: "", missao: "", situacao: "ativo", como_roda: null, supervisor: "", usuario_id: usuarioId, responsabilidades: [], obrigacoes: [], indicadores: [], ordem: 50 };
}
