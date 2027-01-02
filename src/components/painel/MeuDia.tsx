import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, ChevronLeft, ChevronRight, Check, Minus, Plus, X, AlertTriangle, MapPin } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";
import { calcular, type Premissas, type Mes } from "@/components/painel/AgendaAnual";
import { Engrenagens } from "@/components/painel/Engrenagens";
import { ProblemasMeuDia } from "@/components/painel/ProblemasMeuDia";
import { brl, curta, diaSemana, efeito, horas, iso, nota, parte, somar, valorUnidade, DIA_CHEIO, PESO, type Compromisso, type Funil, type Modelo, type Pessoa, type Tarefa, linhasRotina, EVENTO } from "@/lib/meuDia";

const SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const NOMES: Record<Pessoa, string> = { rafael: "Rafael", marilia: "Marília" };
const caixa = "rounded-2xl border border-gray-200 bg-white p-4 shadow-sm";
const numero = (v: unknown) => Number(v) || 0;

export function MeuDia() {
  const { usuario } = useAuth();
  const hoje = iso(new Date());
  const [dia, setDia] = useState(hoje);
  const [pessoa, setPessoa] = useState<Pessoa | null>(null);
  const [tarefas, setTarefas] = useState<Tarefa[]>([]);
  const [agenda, setAgenda] = useState<Compromisso[]>([]);
  const [semData, setSemData] = useState<Compromisso[]>([]);
  const [premissas, setPremissas] = useState<Premissas | null>(null);
  const [meses, setMeses] = useState<Mes[]>([]);
  const [taxa, setTaxa] = useState(0.05);
  const [marco, setMarco] = useState<string | null>(null);
  const [usuarios, setUsuarios] = useState<{ id: string; nome: string }[]>([]);
  const [vinculoMarilia, setVinculoMarilia] = useState("");
  const [nova, setNova] = useState("");
  const [estado, setEstado] = useState<"carregando" | "pronto" | "falta">("carregando");
  const [erro, setErro] = useState<string | null>(null);
  const admin = usuario?.perfil === "admin";

  const carregar = useCallback(async () => {
    if (!usuario) return;
    setErro(null);
    const de = somar(hoje, -14) < dia ? somar(hoje, -14) : dia;
    const ate = somar(hoje, 13) > dia ? somar(hoje, 13) : dia;
    const ano = Number(dia.slice(0, 4));
    const [cfg, modelos, vinc, p, m] = await Promise.all([
      supabase.from("meu_dia_config").select("*").eq("id", 1).maybeSingle(),
      supabase.from("meu_dia_modelos").select("*").eq("ativo", true),
      supabase.from("meu_dia_pessoas").select("*"),
      supabase.from("plano_agenda_premissas").select("*").eq("ano", ano).maybeSingle(),
      supabase.from("plano_agenda_meses").select("*").eq("ano", ano).order("mes"),
    ]);
    const falha = cfg.error ?? modelos.error;
    if (falha || !cfg.data) {
      setEstado("falta");
      // sem erro e sem linha = tabelas existem, mas este usuário não tem acesso liberado
      if (!falha) setErro("Seu usuário ainda não foi liberado no Meu Dia. Peça ao Rafael para abrir Meu Dia → Ajustes e escolher o seu usuário.");
      else if (!/meu_dia|schema cache/i.test(falha.message)) setErro(falha.message);
      return;
    }
    const num = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v])) as T;
    const prem = p.data ? num(p.data as Premissas) : null;
    const lm = ((m.data ?? []) as Mes[]).map(num);
    setPremissas(prem); setMeses(lm); setTaxa(numero(cfg.data.contato_vistoria));
    const vinculos = (vinc.data ?? []) as { usuario_id: string; pessoa: Pessoa }[];
    setVinculoMarilia(vinculos.find((v) => v.pessoa === "marilia")?.usuario_id ?? "");
    setPessoa((atual) => atual ?? vinculos.find((v) => v.usuario_id === usuario.id)?.pessoa ?? "rafael");

    // Cria as tarefas de rotina que faltam (não sobrescreve o que já foi marcado).
    const novas = linhasRotina((modelos.data ?? []) as Modelo[], de, ate, cfg.data.inicio, (md, d) => {
      const mes = lm.find((x) => x.mes === Number(d.slice(5, 7)) && x.ano === Number(d.slice(0, 4)));
      return md.tipo === "vistoria" && prem && mes ? Math.max(1, Math.ceil(calcular(prem, mes).vistorias / 13)) : md.alvo; // ~13 dias de vistoria por mês
    });
    if (novas.length) {
      const r = await supabase.from("meu_dia_tarefas").upsert(novas, { onConflict: "modelo_id,data", ignoreDuplicates: true });
      if (r.error) setErro(r.error.message);
    }

    const COLS = "id, titulo, cliente_nome, endereco, classificacao, status, data_agendada, hora_inicio, hora_fim, responsaveis";
    const [t, at, atSem, vi, mc] = await Promise.all([
      supabase.from("meu_dia_tarefas").select("*").gte("data", de).lte("data", ate).order("peso", { ascending: false }),
      supabase.from("atendimentos").select(COLS).gte("data_agendada", de).lte("data_agendada", ate).neq("status", "Cancelado"),
      supabase.from("atendimentos").select(COLS).is("data_agendada", null).eq("status", "Programado").order("criado_em").limit(60),
      supabase.from("vistorias").select("id, cliente_nome, cliente_endereco, status, data_agendada, tecnico_nome").in("status", ["pendente", "agendada", "em_andamento"]).limit(200),
      supabase.from("plano_agenda_dias").select("marco").eq("data", dia).maybeSingle(),
    ]);
    const e = t.error ?? at.error ?? atSem.error ?? vi.error;
    if (e) setErro(e.message);
    type A = { id: string; titulo: string; cliente_nome: string | null; endereco: string | null; classificacao: string; status: string; data_agendada: string | null; hora_inicio: string | null; hora_fim: string | null; responsaveis: string[] | null };
    type V = { id: string; cliente_nome: string; cliente_endereco: string | null; status: string; data_agendada: string | null; tecnico_nome: string | null };
    const deAt = (a: A): Compromisso => ({ id: a.id, origem: "atendimento", data: a.data_agendada, titulo: a.titulo, cliente: a.cliente_nome, endereco: a.endereco, tipo: a.classificacao, inicio: a.hora_inicio, fim: a.hora_fim, quem: a.responsaveis ?? [], status: a.status });
    const deVi = (v: V): Compromisso => ({ id: v.id, origem: "vistoria", data: v.data_agendada?.slice(0, 10) ?? null, titulo: "Vistoria", cliente: v.cliente_nome, endereco: v.cliente_endereco, tipo: "Vistoria", inicio: null, fim: null, quem: v.tecnico_nome ? [v.tecnico_nome] : [], status: v.status });
    const vist = ((vi.data ?? []) as V[]).map(deVi);
    const marcados = ((at.data ?? []) as A[]).map(deAt);
    // evita contar duas vezes a vistoria que já virou atendimento na agenda
    const repetida = (v: Compromisso) => marcados.some((a) => a.data === v.data && a.tipo === "Vistoria" && (a.cliente ?? "").trim().toLowerCase() === (v.cliente ?? "").trim().toLowerCase());
    setTarefas((t.data ?? []) as Tarefa[]);
    setAgenda([...marcados, ...vist.filter((v) => v.data && !repetida(v))]);
    setSemData([...((atSem.data ?? []) as A[]).map(deAt), ...vist.filter((v) => !v.data)]);
    setMarco((mc.data as { marco: string | null } | null)?.marco ?? null);
    if (admin) {
      const u = await supabase.from("usuarios").select("id, nome").eq("ativo", true).order("nome");
      setUsuarios((u.data ?? []) as { id: string; nome: string }[]);
    }
    setEstado("pronto");
  }, [usuario, dia, hoje, admin]);
  useEffect(() => { carregar(); }, [carregar]);
  // Mantém a tela viva: marcações feitas na barra do topo ou no outro aparelho aparecem sozinhas.
  useEffect(() => {
    const atualizar = (e?: Event) => { if (document.visibilityState === "visible" && (e as CustomEvent | undefined)?.detail !== "tela") carregar(); };
    const t = setInterval(() => atualizar(), 60000);
    window.addEventListener(EVENTO, atualizar); document.addEventListener("visibilitychange", atualizar);
    return () => { clearInterval(t); window.removeEventListener(EVENTO, atualizar); document.removeEventListener("visibilitychange", atualizar); };
  }, [carregar]);

  const funil: Funil | null = premissas ? { contatoVistoria: taxa, fechamento: premissas.fechamento, ticket: premissas.ticket, valorContrato: premissas.contrato_valor } : null;
  // "Executar serviços" só conta em dia que tem serviço na agenda.
  const ativas = useMemo(() => tarefas.filter((t) => !t.ignorada && t.pessoa === pessoa && (t.tipo !== "execucao" || agenda.some((c) => c.data === t.data && c.tipo !== "Vistoria"))), [tarefas, pessoa, agenda]);
  const doDia = ativas.filter((t) => t.data === dia);
  const compromissos = agenda.filter((c) => c.data === dia).sort((a, b) => (a.inicio ?? "99").localeCompare(b.inicio ?? "99"));
  const ocupado = horas(compromissos);
  const vistoriaDoDia = doDia.find((t) => t.tipo === "vistoria" && parte(t) < 1);
  const livre = useMemo(() => {
    for (let i = 1; i <= 10; i++) { const d = somar(dia, i); if (![0, 6].includes(diaSemana(d)) && horas(agenda.filter((c) => c.data === d)) < DIA_CHEIO) return d; }
    return null;
  }, [dia, agenda]);

  const passadas = ativas.filter((t) => t.data < dia && t.data >= somar(dia, -7));
  const atraso = (["prospeccao", "vistoria", "proposta", "contrato"] as const).map((tipo) => ({ tipo, n: passadas.filter((t) => t.tipo === tipo && t.alvo).reduce((s, t) => s + Math.max(0, t.alvo! - t.feito), 0) })).filter((x) => x.n > 0);
  const perdido = passadas.reduce((s, t) => s + (t.alvo ? (valorUnidade(t.tipo, funil) ?? 0) * Math.max(0, t.alvo - t.feito) : 0), 0);
  const base = ativas.filter((t) => t.data < hoje && t.data >= somar(hoje, -14));
  const diasBase = new Set(base.map((t) => t.data)).size;
  const ritmo = nota(base);
  const mesHoje = Number(hoje.slice(5, 7));
  const projecao = premissas ? [1, 2, 3].map((n) => ({ dias: n * 30, m: meses.find((x) => x.mes === mesHoje + n) })).filter((x) => x.m).map((x) => ({ dias: x.dias, mes: x.m!.mes, meta: calcular(premissas, x.m!).meta })) : [];

  const avisar = () => window.dispatchEvent(new CustomEvent(EVENTO, { detail: "tela" })); // atualiza os marcadores do topo
  async function marcar(t: Tarefa, feito: number) {
    const v = Math.max(0, feito);
    setTarefas((l) => l.map((x) => (x.id === t.id ? { ...x, feito: v } : x)));
    const r = await supabase.from("meu_dia_tarefas").update({ feito: v }).eq("id", t.id);
    if (r.error) { setErro(r.error.message); carregar(); } else avisar();
  }
  async function retirar(t: Tarefa) {
    if (!window.confirm(`Tirar “${t.titulo}” deste dia?`)) return;
    const r = await supabase.from("meu_dia_tarefas").update({ ignorada: true }).eq("id", t.id);
    if (r.error) setErro(r.error.message);
    carregar(); avisar();
  }
  async function adicionar() {
    if (!nova.trim() || !pessoa) return;
    const r = await supabase.from("meu_dia_tarefas").insert({ pessoa, data: dia, titulo: nova.trim(), peso: 2 });
    if (r.error) setErro(r.error.message); else setNova("");
    carregar(); avisar();
  }
  async function moverVistorias(t: Tarefa, para: string) {
    const falta = t.alvo ? t.alvo - t.feito : 1;
    const destino = ativas.find((x) => x.data === para && x.tipo === "vistoria");
    const r = destino
      ? await supabase.from("meu_dia_tarefas").update({ alvo: (destino.alvo ?? 0) + falta }).eq("id", destino.id)
      : await supabase.from("meu_dia_tarefas").insert({ pessoa: t.pessoa, data: para, titulo: t.titulo, porque: t.porque, tipo: t.tipo, alvo: falta, peso: t.peso });
    if (!r.error) await supabase.from("meu_dia_tarefas").update(t.feito ? { alvo: t.feito } : { ignorada: true }).eq("id", t.id);
    else setErro(r.error.message);
    carregar(); avisar();
  }
  async function agendar(c: Compromisso) {
    if (!window.confirm(`Marcar “${c.cliente ?? c.titulo}” na agenda em ${curta(dia)}? A Logística passa a mostrar essa data.`)) return;
    const r = await supabase.from(c.origem === "atendimento" ? "atendimentos" : "vistorias").update(c.origem === "atendimento" ? { data_agendada: dia } : { data_agendada: dia, status: "agendada" }).eq("id", c.id);
    if (r.error) setErro(r.error.message);
    carregar(); avisar();
  }
  async function vincular(id: string) {
    await supabase.from("meu_dia_pessoas").delete().eq("pessoa", "marilia");
    if (id) { const r = await supabase.from("meu_dia_pessoas").upsert({ usuario_id: id, pessoa: "marilia" }); if (r.error) setErro(r.error.message); }
    setVinculoMarilia(id);
  }

  if (estado === "carregando") return <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-gray-400" /></div>;
  if (estado === "falta" || !pessoa) return <div className="m-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-800">{erro ?? <>Falta preparar o banco. No Supabase, abra <b>SQL Editor</b> → <b>New query</b>, cole o arquivo <b>meu dia.sql</b> e clique em <b>Run</b>. Depois atualize esta página.</>}</div>;

  const n = nota(doDia);
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-3 pb-24 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1 rounded-xl bg-gray-100 p-1">
          {(["rafael", "marilia"] as Pessoa[]).map((p) => <button key={p} onClick={() => setPessoa(p)} className={cn("rounded-lg px-4 py-2 text-sm font-semibold", pessoa === p ? "bg-white text-gray-900 shadow-sm" : "text-gray-500")}>{NOMES[p]}</button>)}
        </div>
        <div className="flex items-center gap-1">
          <button aria-label="Dia anterior" onClick={() => setDia(somar(dia, -1))} className="rounded-lg border border-gray-200 bg-white p-2"><ChevronLeft className="h-4 w-4" /></button>
          <button onClick={() => setDia(hoje)} className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-semibold">{SEMANA[diaSemana(dia)]} {curta(dia)}{dia === hoje ? " · hoje" : ""}</button>
          <button aria-label="Próximo dia" onClick={() => setDia(somar(dia, 1))} className="rounded-lg border border-gray-200 bg-white p-2"><ChevronRight className="h-4 w-4" /></button>
        </div>
      </div>
      {erro && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{erro}</p>}

      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: 7 }, (_, i) => somar(dia, i)).map((d) => {
          const h = horas(agenda.filter((c) => c.data === d)); const q = agenda.filter((c) => c.data === d).length;
          return <button key={d} onClick={() => setDia(d)} className={cn("rounded-lg border p-1.5 text-center text-[11px]", d === dia ? "border-orange-500" : "border-gray-200", h >= DIA_CHEIO ? "bg-orange-100" : "bg-white")}><b className="block">{SEMANA[diaSemana(d)]}</b>{curta(d)}<span className="block text-gray-500">{q ? `${q} marc.` : "livre"}</span></button>;
        })}
      </div>

      <div className="rounded-2xl bg-[#0d0d11] p-4 text-white">
        <p className="text-xs uppercase tracking-wide text-white/50">{NOMES[pessoa]} · {curta(dia)}</p>
        <p className="text-3xl font-bold">{n === null ? "—" : `${Math.round(n * 100)}%`}</p>
        <div className="mt-2 h-2 rounded-full bg-white/10"><div className="h-full rounded-full bg-orange-500" style={{ width: `${(n ?? 0) * 100}%` }} /></div>
        <p className="mt-2 text-sm text-white/70">{doDia.filter((t) => parte(t) >= 1).length} de {doDia.length} concluídas{compromissos.length ? ` · ${compromissos.length} na agenda (~${Math.round(ocupado)}h)` : ""}</p>
        {marco && <p className="mt-2 rounded-lg bg-white/10 p-2 text-sm"><b>Marco do dia:</b> {marco}</p>}
      </div>

      <section className={caixa}>
        <h2 className="mb-2 font-bold text-gray-900">Agenda do dia</h2>
        {!compromissos.length && <p className="text-sm text-gray-500">Nada marcado na Logística.</p>}
        <ul className="space-y-2">{compromissos.map((c) => (
          <li key={c.origem + c.id} className="rounded-xl border border-gray-200 p-3 text-sm">
            <p className="font-semibold text-gray-900">{c.inicio ? `${c.inicio.slice(0, 5)} · ` : ""}{c.tipo}: {c.cliente ?? c.titulo}</p>
            {c.cliente && c.titulo !== c.tipo && <p className="text-gray-600">{c.titulo}</p>}
            {c.endereco && <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(c.endereco)}`} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs text-orange-700 underline"><MapPin className="h-3 w-3" />{c.endereco}</a>}
            <p className="text-xs text-gray-400">{c.status}{c.quem.length ? ` · ${c.quem.join(", ")}` : ""}</p>
          </li>
        ))}</ul>
        {pessoa === "rafael" && ocupado >= DIA_CHEIO && vistoriaDoDia && livre && (
          <div className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
            <p className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 shrink-0" /> Dia cheio de serviço e ainda há vistoria no checklist.</p>
            <button onClick={() => moverVistorias(vistoriaDoDia, livre)} className="mt-2 rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white">Passar as vistorias para {SEMANA[diaSemana(livre)]} {curta(livre)}</button>
          </div>
        )}
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer font-semibold text-gray-700">Aguardando data ({semData.length})</summary>
          <ul className="mt-2 space-y-1">{semData.map((c) => (
            <li key={c.origem + c.id} className="flex items-center justify-between gap-2 rounded-lg border border-gray-100 p-2">
              <span className="min-w-0 truncate">{c.tipo}: {c.cliente ?? c.titulo}</span>
              <button onClick={() => agendar(c)} className="shrink-0 text-xs font-semibold text-orange-700 underline">marcar em {curta(dia)}</button>
            </li>
          ))}</ul>
        </details>
      </section>

      <section className={caixa}>
        <h2 className="mb-2 font-bold text-gray-900">Checklist</h2>
        {atraso.length > 0 && <p className="mb-2 rounded-lg bg-red-50 p-2 text-xs text-red-800">Ficou para trás nos 7 dias anteriores: {atraso.map((a) => `${a.n} ${{ prospeccao: "contato(s)", vistoria: "vistoria(s)", proposta: "retorno(s) de proposta", contrato: "oferta(s) de contrato" }[a.tipo]}`).join(", ")}{perdido ? ` (cerca de ${brl(perdido)} em vendas esperadas)` : ""}. Reponha aos poucos.</p>}
        {!doDia.length && <p className="text-sm text-gray-500">Sem tarefas neste dia.</p>}
        <ul className="space-y-2">{doDia.map((t) => {
          const ok = parte(t) >= 1;
          return (
            <li key={t.id} className={cn("rounded-xl border p-3", ok ? "border-emerald-200 bg-emerald-50/50" : "border-gray-200")}>
              <div className="flex items-start gap-3">
                <button aria-label="Marcar como feito" onClick={() => marcar(t, !ok ? t.alvo ?? 1 : t.alvo && t.feito > t.alvo ? t.feito : 0)} className={cn("mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border", ok ? "border-emerald-500 bg-emerald-500 text-white" : "border-gray-300")}>{ok && <Check className="h-4 w-4" />}</button>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-gray-900">{t.titulo}</p>
                  {t.porque && <p className="text-xs text-gray-500">{t.porque} · {PESO[t.peso]}</p>}
                  <p className={cn("mt-1 text-xs", ok ? "text-emerald-700" : t.data < hoje ? "text-red-700" : "text-gray-700")}>{efeito(t, funil, t.data < hoje)}</p>
                {t.alvo ? (
                  <div className="mt-2 flex items-center gap-1 text-sm">
                    <button aria-label="Menos um" onClick={() => marcar(t, t.feito - 1)} className="rounded-md border border-gray-200 p-1.5"><Minus className="h-3.5 w-3.5" /></button>
                    <b className="w-11 text-center">{t.feito}/{t.alvo}</b>
                    <button aria-label="Mais um" onClick={() => marcar(t, t.feito + 1)} className="rounded-md border border-gray-200 p-1.5"><Plus className="h-3.5 w-3.5" /></button>
                  </div>
                ) : null}
                </div>
                <button aria-label="Tirar deste dia" onClick={() => retirar(t)} className="shrink-0 p-1 text-gray-300"><X className="h-4 w-4" /></button>
              </div>
            </li>
          );
        })}</ul>
        <div className="mt-3 flex gap-2">
          <input value={nova} onChange={(e) => setNova(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") adicionar(); }} placeholder={`Nova tarefa para ${NOMES[pessoa]} em ${curta(dia)}`} className="min-w-0 flex-1 rounded-lg border border-gray-200 px-3 py-2 text-sm" />
          <button onClick={adicionar} className="rounded-lg bg-gray-900 px-4 py-2 text-sm font-semibold text-white">Adicionar</button>
        </div>
      </section>

      <Engrenagens />

      <section className={caixa}>
        <h2 className="mb-1 font-bold text-gray-900">O que esperar em 30, 60 e 90 dias</h2>
        {ritmo === null || diasBase < 3 ? <p className="text-sm text-gray-500">Preciso de pelo menos 3 dias registrados para projetar.</p> : <p className="text-sm text-gray-700">Ritmo dos últimos {diasBase} dias registrados: <b>{Math.round(ritmo * 100)}%</b> do planejado.</p>}
        {!premissas && <p className="mt-1 text-sm text-amber-800">Faltam os dados do plano do ano (vêm no arquivo meu dia.sql).</p>}
        <div className="mt-2 grid grid-cols-3 gap-2">{projecao.map((x) => (
          <div key={x.dias} className="rounded-xl bg-gray-50 p-3 text-sm">
            <p className="text-xs text-gray-500">{x.dias} dias ({String(x.mes).padStart(2, "0")})</p>
            <p className="text-xs">Meta de vendas</p><p className="font-bold">{brl(x.meta)}</p>
            {ritmo !== null && diasBase >= 3 && <><p className="mt-1 text-xs">Neste ritmo</p><p className={cn("font-bold", ritmo >= 0.9 ? "text-emerald-700" : "text-red-700")}>{brl(x.meta * ritmo)}</p></>}
          </div>
        ))}</div>
        <p className="mt-2 text-xs text-gray-500">É uma estimativa pelo cumprimento do checklist, não uma previsão de vendas. A taxa de contato que vira vistoria começa em {Math.round(taxa * 100)}% (suposição, ajuste abaixo).</p>
      </section>

      <ProblemasMeuDia />

      <details className={caixa}>
        <summary className="cursor-pointer font-bold text-gray-900">Como executar um serviço (padrão)</summary>
        <ol className="ml-5 mt-2 list-decimal space-y-1 text-sm text-gray-700">
          <li>Antes de sair: conferir pedido, quantidade de portas, peças e ferramentas.</li>
          <li>Chegada: falar com o responsável e combinar a ordem dos andares.</li>
          <li>Foto da porta inteira e de cada defeito.</li>
          <li>Conferir 3 dobradiças, fechadura ou barra, placa, selo, contramarco e folgas.</li>
          <li>Limpar, lubrificar onde o fabricante permitir, regular ou trocar.</li>
          <li>Abrir e soltar: a porta deve fechar e travar sozinha.</li>
          <li>Foto depois e marcação de conforme ou não conforme.</li>
          <li>Limpar o local, informar pendências e colher a assinatura.</li>
        </ol>
        <p className="mt-2 text-sm text-gray-700"><b>Níveis de quem ajuda:</b> 0 observa, 1 faz junto, 2 faz e é conferido, 3 faz sozinho com auditoria.</p>
      </details>

      {admin && (
        <details className={caixa}>
          <summary className="cursor-pointer font-bold text-gray-900">Ajustes</summary>
          <label className="mt-2 block text-sm">Qual usuário é a Marília?
            <select value={vinculoMarilia} onChange={(e) => vincular(e.target.value)} className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-3 py-2"><option value="">Escolha</option>{usuarios.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}</select>
          </label>
          <label className="mt-2 block text-sm">De cada 100 contatos, quantos viram vistoria?
            <input key={taxa} defaultValue={Math.round(taxa * 100)} inputMode="numeric" onBlur={async (e) => { const v = Number(e.target.value); if (v >= 0 && v <= 100) { await supabase.from("meu_dia_config").update({ contato_vistoria: v / 100 }).eq("id", 1); setTaxa(v / 100); } }} className="mt-1 w-24 rounded-lg border border-gray-200 px-3 py-2" />
          </label>
        </details>
      )}
    </div>
  );
}
