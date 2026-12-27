import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Loader2, Plus, Trash2, Cake, Palmtree } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";
import { feriadosDoAno, isoData } from "@/lib/feriados";

export const Route = createFileRoute("/painel/mapa")({ component: MapaEmpresaPage });

interface Atend { id: string; data_agendada: string | null; status: string; titulo: string | null; cliente_nome: string | null; classificacao: string | null }
interface Pessoa { id: string; nome: string; ativo: boolean }
interface Ferias { id: string; usuario_id: string; inicio: string; fim: string; observacao: string | null }

type Tipo = "util" | "feriado" | "fds" | "roteiro" | "perdido";
const COR: Record<Tipo, string> = {
  util: "#4fae6c",      // verde
  feriado: "#f97316",   // laranja
  fds: "#9ca3af",       // cinza
  roteiro: "#14d1c0",   // turquesa
  perdido: "#ef4444",   // vermelho
};
const ROTULO: Record<Tipo, string> = {
  util: "Dia útil", feriado: "Feriado", fds: "Fim de semana", roteiro: "Roteiro da logística", perdido: "Dia útil sem atividade na rua",
};
const MESES = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
const MESES_LONGOS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const dataBr = (iso: string) => new Date(iso + "T00:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
const pad = (n: number) => String(n).padStart(2, "0");

function MapaEmpresaPage() {
  const { usuario } = useAuth();
  const ehAdmin = usuario?.perfil === "admin";
  const hojeIso = isoData(new Date());
  const [ano, setAno] = useState(new Date().getFullYear());
  const [atends, setAtends] = useState<Atend[]>([]);
  const [pessoas, setPessoas] = useState<Pessoa[]>([]);
  const [nasc, setNasc] = useState<Record<string, string>>({});
  const [ferias, setFerias] = useState<Ferias[]>([]);
  const [semFerias, setSemFerias] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [formF, setFormF] = useState({ usuario_id: "", inicio: "", fim: "", observacao: "" });
  const [salvando, setSalvando] = useState(false);

  async function carregar() {
    setCarregando(true); setErro(null);
    const ini = `${ano}-01-01`, fim = `${ano}-12-31`;
    const [a, u, p, f] = await Promise.all([
      supabase.from("atendimentos").select("id, data_agendada, status, titulo, cliente_nome, classificacao").gte("data_agendada", ini).lte("data_agendada", fim),
      supabase.from("usuarios").select("id, nome, ativo").order("nome"),
      supabase.from("colaborador_perfil").select("usuario_id, data_nascimento"),
      supabase.from("colaborador_ferias").select("*").lte("inicio", fim).gte("fim", ini).order("inicio"),
    ]);
    if (a.error) setErro("Não consegui carregar os atendimentos: " + a.error.message);
    setAtends((a.data ?? []) as Atend[]);
    setPessoas(((u.data ?? []) as Pessoa[]).filter(x => x.ativo));
    const n: Record<string, string> = {};
    ((p.data ?? []) as { usuario_id: string; data_nascimento: string | null }[]).forEach(x => { if (x.data_nascimento) n[x.usuario_id] = x.data_nascimento; });
    setNasc(n);
    setSemFerias(!!f.error);
    setFerias(f.error ? [] : (f.data ?? []) as Ferias[]);
    setCarregando(false);
  }
  useEffect(() => { carregar(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [ano]);

  const nomeDe = (id: string) => pessoas.find(x => x.id === id)?.nome ?? "Colaborador";
  const feriados = useMemo(() => feriadosDoAno(ano), [ano]);

  // dia -> atendimentos (cancelados não contam como atividade)
  const roteiros = useMemo(() => {
    const m = new Map<string, Atend[]>();
    atends.filter(a => a.data_agendada && a.status !== "Cancelado").forEach(a => {
      const k = a.data_agendada as string;
      m.set(k, [...(m.get(k) ?? []), a]);
    });
    return m;
  }, [atends]);

  // aniversários do ano: "AAAA-MM-DD" -> nomes
  const aniversarios = useMemo(() => {
    const m = new Map<string, string[]>();
    Object.entries(nasc).forEach(([uid, d]) => {
      const mes = Number(d.slice(5, 7)); let dia = Number(d.slice(8, 10));
      const bissexto = (ano % 4 === 0 && ano % 100 !== 0) || ano % 400 === 0;
      if (mes === 2 && dia === 29 && !bissexto) dia = 28;
      const k = `${ano}-${pad(mes)}-${pad(dia)}`;
      m.set(k, [...(m.get(k) ?? []), nomeDe(uid)]);
    });
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nasc, ano, pessoas]);

  // férias por dia: "AAAA-MM-DD" -> nomes
  const feriasPorDia = useMemo(() => {
    const m = new Map<string, string[]>();
    ferias.forEach(f => {
      const d = new Date(f.inicio + "T00:00:00"); const fim = new Date(f.fim + "T00:00:00");
      for (; d <= fim; d.setDate(d.getDate() + 1)) {
        const k = isoData(d);
        if (!k.startsWith(String(ano))) continue;
        m.set(k, [...(m.get(k) ?? []), nomeDe(f.usuario_id)]);
      }
    });
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ferias, ano, pessoas]);

  const tipoDoDia = (iso: string, dow: number): Tipo => {
    if (roteiros.has(iso)) return "roteiro";
    if (dow === 0 || dow === 6) return "fds";
    if (feriados.has(iso)) return "feriado";
    return iso < hojeIso ? "perdido" : "util";
  };

  // Números da legenda
  const resumo = useMemo(() => {
    let uteis = 0, perdidos = 0, faltam = 0, comRoteiro = 0;
    for (let m = 0; m < 12; m++) {
      const dias = new Date(ano, m + 1, 0).getDate();
      for (let d = 1; d <= dias; d++) {
        const iso = `${ano}-${pad(m + 1)}-${pad(d)}`;
        const dow = new Date(ano, m, d).getDay();
        const ehUtil = dow !== 0 && dow !== 6 && !feriados.has(iso);
        if (ehUtil) {
          uteis++;
          if (roteiros.has(iso)) comRoteiro++;
          else if (iso < hojeIso) perdidos++;
          if (iso >= hojeIso) faltam++;
        }
      }
    }
    const passados = uteis - faltam;
    return { uteis, perdidos, faltam, comRoteiro, aproveit: passados > 0 ? Math.round((comRoteiro / passados) * 100) : null };
  }, [ano, feriados, roteiros, hojeIso]);

  async function addFerias() {
    if (!formF.usuario_id || !formF.inicio || !formF.fim) return;
    if (formF.fim < formF.inicio) { setErro("A data final precisa ser igual ou depois do início."); return; }
    setSalvando(true); setErro(null);
    const { error } = await supabase.from("colaborador_ferias").insert({ usuario_id: formF.usuario_id, inicio: formF.inicio, fim: formF.fim, observacao: formF.observacao || null });
    setSalvando(false);
    if (error) { setErro("Não consegui salvar as férias: " + error.message); return; }
    setFormF({ usuario_id: "", inicio: "", fim: "", observacao: "" });
    carregar();
  }
  async function delFerias(id: string) {
    if (!confirm("Remover este período de férias?")) return;
    await supabase.from("colaborador_ferias").delete().eq("id", id);
    carregar();
  }

  const semNasc = pessoas.filter(p => !nasc[p.id]);
  const listaAniv = Object.entries(nasc).map(([uid, d]) => ({ nome: nomeDe(uid), mes: Number(d.slice(5, 7)), dia: Number(d.slice(8, 10)) }))
    .filter(x => pessoas.some(p => p.nome === x.nome)).sort((a, b) => a.mes - b.mes || a.dia - b.dia);

  // Painel do dia escolhido
  const painel = (() => {
    if (!sel) return null;
    const [y, m, d] = sel.split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    const tipo = tipoDoDia(sel, dt.getDay());
    return {
      titulo: dt.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" }),
      tipo, feriado: feriados.get(sel), aniv: aniversarios.get(sel) ?? [], fer: feriasPorDia.get(sel) ?? [], rot: roteiros.get(sel) ?? [],
    };
  })();

  return (
    <div className="mx-auto max-w-5xl p-4 pb-32 md:p-6">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-2xl font-bold text-gray-900 md:text-3xl"><CalendarDays className="h-6 w-6 flex-shrink-0 text-[#1a6b2f]" /> Mapa da Empresa</h1>
          <p className="text-sm text-gray-500">Cada quadrado é um dia do ano de funcionamento.</p>
        </div>
        <div className="flex flex-shrink-0 items-center gap-1 rounded-full border border-gray-200 bg-white px-1 py-1 shadow-sm">
          <button onClick={() => { setAno(a => a - 1); setSel(null); }} className="rounded-full p-1.5 text-gray-500 active:bg-gray-100" aria-label="Ano anterior"><ChevronLeft className="h-4 w-4" /></button>
          <span className="min-w-[3rem] text-center text-sm font-bold tabular-nums text-gray-900">{ano}</span>
          <button onClick={() => { setAno(a => a + 1); setSel(null); }} className="rounded-full p-1.5 text-gray-500 active:bg-gray-100" aria-label="Próximo ano"><ChevronRight className="h-4 w-4" /></button>
        </div>
      </div>

      {erro && <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{erro}</p>}

      {carregando ? (
        <div className="flex items-center gap-2 py-16 text-sm text-gray-400"><Loader2 className="h-4 w-4 animate-spin" /> Carregando o ano…</div>
      ) : (
        <div className="grid gap-4 md:grid-cols-[minmax(0,26rem)_1fr]">
          {/* Grade do ano */}
          <div>
            <div className="rounded-2xl border border-gray-200 bg-white p-3 shadow-sm">
              <div className="grid grid-cols-[1.25rem_repeat(12,minmax(0,1fr))] gap-[3px]">
                <span />
                {MESES.map((m, i) => <span key={i} className="pb-1 text-center text-[11px] font-bold text-gray-500">{m}</span>)}
                {Array.from({ length: 31 }, (_, di) => {
                  const dia = di + 1;
                  return (
                    <div key={dia} className="contents">
                      <span className="flex items-center justify-end pr-1 text-[10px] font-medium tabular-nums text-gray-400">{dia}</span>
                      {Array.from({ length: 12 }, (_, mi) => {
                        const total = new Date(ano, mi + 1, 0).getDate();
                        if (dia > total) return <span key={mi} />;
                        const iso = `${ano}-${pad(mi + 1)}-${pad(dia)}`;
                        const dow = new Date(ano, mi, dia).getDay();
                        const tipo = tipoDoDia(iso, dow);
                        const temAniv = aniversarios.has(iso);
                        const temFer = feriasPorDia.has(iso);
                        return (
                          <button key={mi} onClick={() => setSel(iso === sel ? null : iso)}
                            title={`${dia}/${mi + 1} · ${ROTULO[tipo]}`}
                            className={cn("relative aspect-square overflow-hidden rounded-[5px] transition active:scale-90",
                              iso === hojeIso && "ring-2 ring-gray-900 ring-offset-1", iso === sel && "outline outline-2 outline-offset-1 outline-gray-900")}
                            style={{ backgroundColor: COR[tipo] }}>
                            {temAniv && <span className="absolute inset-x-0 top-[38%] h-[24%] bg-yellow-300" />}
                            {temFer && <span className="absolute inset-x-[12%] bottom-[9%] h-[14%] rounded-full bg-white" />}
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Legenda de cores */}
            <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 rounded-2xl border border-gray-200 bg-white p-3 text-xs text-gray-600 shadow-sm">
              {(["util", "feriado", "fds", "roteiro", "perdido"] as Tipo[]).map(t => (
                <span key={t} className="flex items-center gap-2"><span className="h-3.5 w-3.5 flex-shrink-0 rounded-[4px]" style={{ backgroundColor: COR[t] }} />{ROTULO[t]}</span>
              ))}
              <span className="flex items-center gap-2"><span className="relative h-3.5 w-3.5 flex-shrink-0 overflow-hidden rounded-[4px] bg-gray-300"><span className="absolute inset-x-0 top-[38%] h-[24%] bg-yellow-300" /></span>Aniversário</span>
              <span className="flex items-center gap-2"><span className="relative h-3.5 w-3.5 flex-shrink-0 overflow-hidden rounded-[4px] bg-gray-300"><span className="absolute inset-x-[12%] bottom-[9%] h-[14%] rounded-full bg-white" /></span>Férias</span>
            </div>
          </div>

          {/* Lateral: números + dia escolhido */}
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2">
              <Numero rotulo="Dias úteis no ano" valor={resumo.uteis} cor="#4fae6c" />
              <Numero rotulo="Dias não aproveitados" valor={resumo.perdidos} cor="#ef4444" dica="Dias úteis que já passaram sem atendimento na rua" />
              <Numero rotulo="Dias úteis que faltam" valor={resumo.faltam} cor="#14d1c0" dica={ano === new Date().getFullYear() ? "A partir de hoje" : undefined} />
            </div>
            <p className="px-1 text-xs text-gray-500">
              {resumo.comRoteiro} dia{resumo.comRoteiro !== 1 ? "s" : ""} útei{resumo.comRoteiro !== 1 ? "s" : "l"} com roteiro
              {resumo.aproveit !== null && <> · aproveitamento de <b className="text-gray-800">{resumo.aproveit}%</b> dos dias úteis já passados</>}
            </p>

            {painel ? (
              <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
                <div className="mb-2 flex items-center gap-2">
                  <span className="h-3.5 w-3.5 rounded-[4px]" style={{ backgroundColor: COR[painel.tipo] }} />
                  <h3 className="text-sm font-bold capitalize text-gray-900">{painel.titulo}</h3>
                </div>
                <p className="text-xs text-gray-500">{ROTULO[painel.tipo]}{painel.feriado ? ` · ${painel.feriado}` : ""}</p>
                {painel.aniv.length > 0 && <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-yellow-50 px-2.5 py-1.5 text-xs font-medium text-yellow-800"><Cake className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />Aniversário de {painel.aniv.join(", ")}</p>}
                {painel.fer.length > 0 && <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-sky-50 px-2.5 py-1.5 text-xs font-medium text-sky-800"><Palmtree className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />De férias: {painel.fer.join(", ")}</p>}
                {painel.rot.length > 0 && (
                  <div className="mt-2">
                    <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-gray-400">{painel.rot.length} atendimento{painel.rot.length !== 1 ? "s" : ""}</p>
                    <ul className="space-y-1">
                      {painel.rot.slice(0, 8).map(a => (
                        <li key={a.id} className="flex items-center justify-between gap-2 text-xs text-gray-700">
                          <span className="truncate">{a.cliente_nome || a.titulo}</span>
                          <span className="flex-shrink-0 rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-semibold text-gray-500">{a.status}</span>
                        </li>
                      ))}
                      {painel.rot.length > 8 && <li className="text-[11px] text-gray-400">+{painel.rot.length - 8} outros</li>}
                    </ul>
                  </div>
                )}
              </div>
            ) : (
              <p className="rounded-2xl border border-dashed border-gray-200 px-4 py-5 text-center text-xs text-gray-400">Toque num quadrado para ver o que aconteceu (ou acontecerá) naquele dia.</p>
            )}
          </div>
        </div>
      )}

      {/* Férias e aniversários */}
      {!carregando && (
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
            <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-gray-900"><Palmtree className="h-4 w-4 text-sky-500" /> Férias em {ano}</h2>
            {semFerias ? (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">Falta rodar o SQL <code>20270104_mapa_empresa.sql</code> no Supabase para cadastrar férias.</p>
            ) : (
              <>
                {ferias.length === 0 ? <p className="mb-3 text-xs text-gray-400">Nenhuma férias cadastrada neste ano.</p> : (
                  <ul className="mb-3 divide-y divide-gray-100">
                    {ferias.map(f => (
                      <li key={f.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                        <div className="min-w-0">
                          <p className="truncate font-medium text-gray-800">{nomeDe(f.usuario_id)}</p>
                          <p className="text-xs text-gray-500">{dataBr(f.inicio)} a {dataBr(f.fim)}{f.observacao ? ` · ${f.observacao}` : ""}</p>
                        </div>
                        {ehAdmin && <button onClick={() => delFerias(f.id)} className="rounded p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-600" aria-label="Remover"><Trash2 className="h-4 w-4" /></button>}
                      </li>
                    ))}
                  </ul>
                )}
                {ehAdmin && (
                  <div className="space-y-2 rounded-xl bg-gray-50 p-3">
                    <select value={formF.usuario_id} onChange={e => setFormF(f => ({ ...f, usuario_id: e.target.value }))} className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-[#1a6b2f]">
                      <option value="">Colaborador…</option>
                      {pessoas.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
                    </select>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="text-[11px] font-semibold text-gray-500">Início<input type="date" value={formF.inicio} onChange={e => setFormF(f => ({ ...f, inicio: e.target.value, fim: f.fim || e.target.value }))} className="mt-0.5 w-full rounded-lg border border-gray-300 bg-white px-2 py-2 text-sm font-normal outline-none focus:border-[#1a6b2f]" /></label>
                      <label className="text-[11px] font-semibold text-gray-500">Fim<input type="date" value={formF.fim} min={formF.inicio} onChange={e => setFormF(f => ({ ...f, fim: e.target.value }))} className="mt-0.5 w-full rounded-lg border border-gray-300 bg-white px-2 py-2 text-sm font-normal outline-none focus:border-[#1a6b2f]" /></label>
                    </div>
                    <input value={formF.observacao} onChange={e => setFormF(f => ({ ...f, observacao: e.target.value }))} placeholder="Observação (opcional)" className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-[#1a6b2f]" />
                    <button onClick={addFerias} disabled={salvando || !formF.usuario_id || !formF.inicio || !formF.fim}
                      className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#1a6b2f] py-2.5 text-sm font-semibold text-white disabled:opacity-50">
                      {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Adicionar férias
                    </button>
                  </div>
                )}
              </>
            )}
          </section>

          <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
            <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-gray-900"><Cake className="h-4 w-4 text-yellow-500" /> Aniversários</h2>
            {listaAniv.length === 0 ? <p className="text-xs text-gray-400">Nenhuma data de nascimento preenchida ainda.</p> : (
              <ul className="divide-y divide-gray-100">
                {listaAniv.map(a => (
                  <li key={a.nome} className="flex items-center justify-between py-2 text-sm">
                    <span className="font-medium text-gray-800">{a.nome}</span>
                    <span className="text-xs tabular-nums text-gray-500">{a.dia} de {MESES_LONGOS[a.mes - 1]}</span>
                  </li>
                ))}
              </ul>
            )}
            {semNasc.length > 0 && <p className="mt-3 rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-500">Sem data de nascimento: {semNasc.map(p => p.nome).join(", ")}. Cada um preenche em “Meu painel”.</p>}
          </section>
        </div>
      )}
    </div>
  );
}

function Numero({ rotulo, valor, cor, dica }: { rotulo: string; valor: number; cor: string; dica?: string }) {
  return (
    <div title={dica} className="rounded-2xl border border-gray-200 bg-white p-3 shadow-sm">
      <span className="mb-1.5 block h-1.5 w-8 rounded-full" style={{ backgroundColor: cor }} />
      <p className="text-2xl font-bold tabular-nums leading-none text-gray-900">{valor}</p>
      <p className="mt-1.5 text-[11px] font-medium leading-tight text-gray-500">{rotulo}</p>
    </div>
  );
}
