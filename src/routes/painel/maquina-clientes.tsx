import { Link, createFileRoute } from "@tanstack/react-router";
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { Crosshair, FileSignature, Loader2, Navigation, MapPin, RefreshCw, Star, TriangleAlert, Users, Wallet, Repeat } from "lucide-react";
import { agruparRegioes, atributos, carregarDados, invalidarCache, montarIdeal, type ClienteInt, type Dados, type Ideal, type Regiao } from "@/lib/inteligencia";
import { COR_ZONA, POSICAO_MAPA, ZONAS_CAPITAL, localizar, type Colorir, type Zona } from "@/lib/zonas";
import { cn } from "@/lib/utils";
import { supabase } from "@/lib/supabase";
import { geocodificar } from "@/lib/geocodificar";

import CompletarPerfil from "@/components/painel/CompletarPerfil";
const MapaReal = lazy(() => import("@/components/painel/MapaReal"));

export const Route = createFileRoute("/painel/maquina-clientes")({ component: MaquinaClientes });

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const pct = (v: number) => `${Math.round(v * 100)}%`;
type Metrica = "receita" | "servicos" | "contratos" | "clientes";
const METRICAS: { id: Metrica; label: string; fmt: (v: number) => string }[] = [
  { id: "receita", label: "Faturamento", fmt: brl },
  { id: "servicos", label: "Pedidos", fmt: (v) => String(v) },
  { id: "contratos", label: "Contratos", fmt: (v) => String(v) },
  { id: "clientes", label: "Clientes", fmt: (v) => String(v) },
];

function Kpi({ icone: I, rotulo, valor, sub }: { icone: typeof Users; rotulo: string; valor: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-gray-100 bg-white p-3 shadow-sm">
      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-500"><I className="h-3.5 w-3.5" />{rotulo}</div>
      <div className="mt-1 text-xl font-bold text-gray-900 sm:text-2xl">{valor}</div>
      {sub && <div className="text-xs text-gray-500">{sub}</div>}
    </div>
  );
}

function Barra({ v, max, cor = "bg-[#1a6b2f]" }: { v: number; max: number; cor?: string }) {
  return <div className="h-1.5 rounded-full bg-gray-100"><div className={cn("h-1.5 rounded-full", cor)} style={{ width: `${max ? Math.max(2, (v / max) * 100) : 0}%` }} /></div>;
}

// ── Mapa esquemático das zonas ───────────────────────────────────────────────
function MapaZonas({ regioes, metrica, sel, onSel }: { regioes: Map<string, Regiao>; metrica: Metrica; sel: string | null; onSel: (z: string) => void }) {
  const valor = (r?: Regiao) => (r ? (metrica === "receita" ? r.receita : metrica === "servicos" ? r.servicos : metrica === "contratos" ? r.contratos : r.clientes) : 0);
  const max = Math.max(1, ...Array.from(regioes.values()).map(valor));
  const fmt = METRICAS.find((m) => m.id === metrica)!.fmt;
  return (
    <div className="relative w-full overflow-hidden rounded-xl border border-gray-100 bg-sky-50/60" style={{ aspectRatio: "12 / 8" }}>
      {(Object.keys(POSICAO_MAPA) as Zona[]).map((z) => {
        const p = POSICAO_MAPA[z]; const r = regioes.get(z); const v = valor(r); const k = v / max;
        if (!r && z === "Sem localização") return null;
        return (
          <button
            key={z} onClick={() => onSel(z)}
            className={cn("absolute flex flex-col items-center justify-center overflow-hidden rounded-lg border p-0.5 text-center transition", sel === z ? "border-gray-900 ring-2 ring-gray-900/30" : "border-white/70")}
            style={{ left: `${(p.x / 12) * 100}%`, top: `${(p.y / 8) * 100}%`, width: `${(p.w / 12) * 100}%`, height: `${(p.h / 8) * 100}%`, background: `rgba(21,128,61,${0.4 + 0.55 * k})`, color: "#fff", textShadow: "0 1px 2px rgba(0,0,0,.6)" }}
          >
            <span className="w-full truncate text-[9px] font-bold leading-tight sm:text-xs">{z}</span>
            <span className="text-[10px] font-semibold leading-tight sm:text-sm">{r ? fmt(v) : "—"}</span>
            {!!r?.contratos && <span className="mt-0.5 inline-flex items-center gap-0.5 rounded-full bg-amber-400 px-1 text-[9px] font-bold leading-4 text-amber-950 sm:text-[10px]"><Star className="h-2.5 w-2.5" />{r.contratos}</span>}
          </button>
        );
      })}
    </div>
  );
}

function Detalhe({ r, clientes }: { r: Regiao; clientes: ClienteInt[] }) {
  const contratos = clientes.filter((c) => c.contrato).sort((a, b) => (b.contrato?.valor ?? 0) - (a.contrato?.valor ?? 0)).slice(0, 12);
  const maxB = Math.max(1, ...r.bairros.map((b) => b.receita));
  return (
    <div className="space-y-3 rounded-xl border border-gray-100 bg-white p-3 shadow-sm sm:p-4">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="text-base font-bold text-gray-900">{r.nome}</h3>
        <span className="text-xs text-gray-500">{r.clientes} clientes · {r.servicos} pedidos · ticket {brl(r.ticket)} · {brl(r.receita)}</span>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <p className="mb-1.5 text-xs font-bold uppercase tracking-wide text-gray-500">Bairros que mais faturam</p>
          <div className="space-y-1.5">
            {r.bairros.map((b) => (
              <div key={b.nome}>
                <div className="flex justify-between gap-2 text-[11px] text-gray-600"><span className="truncate">{b.nome}{b.contratos ? ` · ★ ${b.contratos}` : ""}</span><span className="font-semibold">{brl(b.receita)} · {b.servicos}</span></div>
                <Barra v={b.receita} max={maxB} />
              </div>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-1.5 flex items-center gap-1 text-xs font-bold uppercase tracking-wide text-amber-700"><Star className="h-3.5 w-3.5" />Contratos ativos {r.contratos ? `(${r.contratos} · ${brl(r.valorContratos)})` : ""}</p>
          {contratos.length === 0 ? <p className="text-xs text-gray-400">Nenhum contrato ativo aqui.</p> : (
            <ul className="space-y-1">
              {contratos.map((c) => (
                <li key={c.id} className="flex justify-between gap-2 rounded-lg bg-amber-50 px-2 py-1 text-xs"><span className="truncate text-gray-800">{c.nome}<span className="text-gray-400"> · {c.bairro || c.cidade}</span></span><span className="shrink-0 font-semibold text-amber-800">{c.contrato && c.contrato.valor ? brl(c.contrato.valor) : "ativo"}</span></li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Cliente ideal ────────────────────────────────────────────────────────────
function QuadroIdeal({ titulo, icone: I, ideal, cor }: { titulo: string; icone: typeof Star; ideal: Ideal; cor: string }) {
  const [todos, setTodos] = useState(false);
  const fortes = ideal.tracos.filter((t) => t.lift >= 1.15).slice(0, todos ? 20 : 8);
  const maxLift = Math.max(1.5, ...fortes.map((t) => t.lift));
  const faltando = Object.entries(ideal.cobertura).filter(([, v]) => v < 0.3).map(([k]) => k);
  const dimsSemDado = ["Idade do prédio", "Quem decide", "Gênero de quem decide", "Quem aprova", "Rapidez da aprovação"].filter((d) => !(d in ideal.cobertura) || ideal.cobertura[d] < 0.3);
  return (
    <section className="space-y-3 rounded-xl border border-gray-100 bg-white p-3 shadow-sm sm:p-4">
      <div className="flex items-center gap-2"><span className={cn("flex h-9 w-9 items-center justify-center rounded-xl", cor)}><I className="h-5 w-5" /></span>
        <div><h3 className="text-base font-bold text-gray-900">{titulo}</h3><p className="text-[11px] text-gray-500">{ideal.positivos} de {ideal.base} clientes analisados ({pct(ideal.taxaGeral)})</p></div></div>
      <p className="rounded-lg bg-gray-50 p-2 text-[11px] text-gray-600">Base de comparação: {ideal.modo}.</p>
      {ideal.persona.length > 0 ? (
        <div>
          <p className="mb-1 text-xs font-bold uppercase tracking-wide text-gray-500">Perfil ideal</p>
          <div className="flex flex-wrap gap-1.5">{ideal.persona.map((p) => <span key={p} className="rounded-full bg-green-50 px-2 py-1 text-[11px] font-medium text-green-800">{p}</span>)}</div>
        </div>
      ) : <p className="text-xs text-gray-500">Ainda não há diferença clara entre os grupos.</p>}
      {fortes.length > 0 && (
        <div>
          <p className="mb-1.5 text-xs font-bold uppercase tracking-wide text-gray-500">O que mais pesa (vezes acima da média)</p>
          <div className="space-y-1.5">
            {fortes.map((t) => (
              <div key={t.dim + t.rotulo}>
                <div className="flex justify-between gap-2 text-[11px] text-gray-600"><span className="truncate"><span className="text-gray-400">{t.dim}:</span> {t.rotulo}</span><span className="shrink-0 font-semibold">{t.lift.toFixed(1)}× · {pct(t.taxa)} de {t.n}</span></div>
                <Barra v={t.lift} max={maxLift} cor={t.lift >= 1.5 ? "bg-green-600" : "bg-green-400"} />
              </div>
            ))}
          </div>
          {ideal.tracos.filter((t) => t.lift >= 1.15).length > 8 && <button onClick={() => setTodos(!todos)} className="mt-1.5 text-xs font-semibold text-green-700">{todos ? "Ver menos" : "Ver mais fatores"}</button>}
        </div>
      )}
      {dimsSemDado.length > 0 && (
        <p className="flex gap-1.5 rounded-lg bg-amber-50 p-2 text-[11px] text-amber-900"><TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" /><span>Sem dados suficientes para: {dimsSemDado.join(", ")}. Esses fatores entram assim que o perfil de quem decide e o ano do prédio forem preenchidos.</span></p>
      )}
      {faltando.length > 0 && <span className="hidden">{faltando.join(",")}</span>}
      <div>
        <p className="mb-1.5 text-xs font-bold uppercase tracking-wide text-gray-500">Clientes mais parecidos com o ideal</p>
        {ideal.parecidos.length === 0 ? <p className="text-xs text-gray-400">Nenhum candidato com o perfil ainda.</p> : (
          <ul className="divide-y divide-gray-100">
            {ideal.parecidos.slice(0, 10).map(({ c, score, motivos }) => (
              <li key={c.id} className="flex items-start gap-2 py-1.5">
                <span className="mt-0.5 flex h-7 w-9 shrink-0 items-center justify-center rounded-md bg-green-50 text-xs font-bold text-green-800">{score}</span>
                <div className="min-w-0"><p className="truncate text-xs font-semibold text-gray-800">{c.nome}</p><p className="truncate text-[11px] text-gray-500">{c.bairro || c.cidade} · {c.zona} · {motivos.join(" · ")}</p></div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

const SQL_GEO = `alter table public.clientes add column if not exists lat double precision;
alter table public.clientes add column if not exists lng double precision;
alter table public.clientes add column if not exists geo_fonte text;
alter table public.clientes add column if not exists geo_em timestamptz;
alter table public.clientes add column if not exists geo_versao int;
alter table public.clientes add column if not exists geo_endereco text;
alter table public.clientes add column if not exists geo_bairro text;`;

function PainelGeo({ dados, onFim }: { dados: Dados; onFim: () => void }) {
  const [rod, setRod] = useState(false);
  const [feito, setFeito] = useState(0);
  const [total, setTotal] = useState(0);
  const [falhou, setFalhou] = useState(0);
  const [copiado, setCopiado] = useState(false);
  const parar = useRef(false);
  const cs = dados.clientes;
  const conferidos = cs.filter((c) => (c.geoVersao ?? 0) >= 3 && c.lat != null).length;
  const exatos = cs.filter((c) => c.geoFonte === "numero" || c.geoFonte === "manual").length;
  const falhas = cs.filter((c) => (c.geoVersao ?? 0) >= 3 && c.lat == null).length;
  const aFazer = cs.filter((c) => c.geoFonte !== "manual" && (c.geoVersao ?? 0) < 3);
  if (!dados.geoV2) {
    return (
      <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
        <p className="font-bold">Falta um passo único para ligar a conferência pelo CNPJ</p>
        <p>No <b>Supabase → SQL Editor → New query</b>, cole o texto abaixo e clique em <b>Run</b>. Ele cria as colunas onde ficam a posição e o endereço usado de cada cliente (as que já existem são mantidas).</p>
        <pre className="overflow-x-auto rounded-lg bg-white p-2 text-[11px] text-gray-800">{SQL_GEO}</pre>
        <button onClick={() => { navigator.clipboard?.writeText(SQL_GEO); setCopiado(true); }} className="rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white">{copiado ? "Copiado" : "Copiar texto"}</button>
        <span className="ml-2">Depois toque em <b>Atualizar</b> no topo da página.</span>
      </div>
    );
  }
  const rodar = async (incluirFalhas: boolean) => {
    const fila = cs.filter((c) => c.geoFonte !== "manual" && ((c.geoVersao ?? 0) < 3 || (incluirFalhas && c.lat == null)));
    parar.current = false; setRod(true); setFeito(0); setFalhou(0); setTotal(fila.length);
    const memo = new Map<string, Awaited<ReturnType<typeof geocodificar>>>();
    let f = 0, erroGravar = "";
    for (let i = 0; i < fila.length && !parar.current; i++) {
      const c = fila[i];
      const chave = `${c.cnpj ?? ""}|${c.endereco ?? ""}|${c.bairro}|${c.cidadeOrig}`;
      let g = memo.get(chave);
      if (g === undefined) { g = await geocodificar({ cnpj: c.cnpj, cep: c.cep, endereco: c.endereco, bairro: c.bairro, cidade: c.cidadeOrig, uf: c.uf }); memo.set(chave, g); }
      const agora = new Date().toISOString();
      const { error } = g
        ? await supabase.from("clientes").update({ lat: g.lat, lng: g.lng, geo_fonte: g.fonte, geo_em: agora, geo_versao: 3, geo_endereco: g.endereco, geo_bairro: g.bairro }).eq("id", c.id)
        : await supabase.from("clientes").update({ lat: null, lng: null, geo_fonte: "falhou", geo_em: agora, geo_versao: 3 }).eq("id", c.id);
      if (!g) { f++; setFalhou(f); }
      if (error) { erroGravar = error.message; break; }
      setFeito(i + 1);
    }
    setRod(false);
    if (erroGravar) alert("Não consegui salvar a posição: " + erroGravar);
    onFim();
  };
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-green-200 bg-green-50 p-3 text-xs text-green-900">
      <Navigation className="h-4 w-4 shrink-0" />
      {rod ? <span className="font-semibold">Localizando pelo endereço da Receita… {feito} de {total}{falhou ? ` · ${falhou} sem endereço achado` : ""}. Pode deixar esta página aberta.</span>
        : <span><b>{conferidos}</b> clientes no mapa, <b>{exatos}</b> com a porta exata{aFazer.length ? <> · <b>{aFazer.length}</b> a localizar ou revisar</> : null}{falhas ? <> · {falhas} não encontrados</> : null}.</span>}
      {!rod && aFazer.length > 0 && <button onClick={() => rodar(false)} className="rounded-lg bg-green-700 px-3 py-1.5 font-semibold text-white">Localizar com precisão</button>}
      {!rod && aFazer.length === 0 && falhas > 0 && <button onClick={() => rodar(true)} className="rounded-lg bg-white px-3 py-1.5 font-semibold text-green-800 ring-1 ring-green-300">Tentar de novo os {falhas} não encontrados</button>}
      {rod && <button onClick={() => { parar.current = true; }} className="rounded-lg bg-white px-3 py-1.5 font-semibold text-green-800 ring-1 ring-green-300">Pausar</button>}
      {!rod && aFazer.length > 0 && <span className="text-[11px] text-green-800/80">Leva uns 2 a 3 segundos por cliente, uma vez só; o resultado fica salvo.</span>}
    </div>
  );
}

function MaquinaClientes() {
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aba, setAba] = useState<"mapa" | "ideal">("mapa");
  const [metrica, setMetrica] = useState<Metrica>("receita");
  const [sel, setSel] = useState<string | null>(null);
  const [vista, setVista] = useState<"real" | "zonas">("real");
  const [colorir, setColorir] = useState<Colorir>("zona");

  const carregar = (forcar = false) => { setErro(null); if (forcar) setDados(null); carregarDados(forcar).then(setDados).catch((e) => setErro(String(e?.message ?? e))); };
  useEffect(() => { carregar(); }, []);

  const info = useMemo(() => {
    if (!dados) return null;
    const cs = dados.clientes;
    const regs = agruparRegioes(cs, (c) => c.zona);
    const mapa = new Map(regs.map((r) => [r.nome, r]));
    const receita = cs.reduce((t, c) => t + c.receita, 0), servicos = cs.reduce((t, c) => t + c.nServicos, 0);
    const contratos = cs.filter((c) => c.contrato);
    const ticketGeral = servicos ? receita / servicos : 0;
    const comVenda = regs.filter((r) => r.nome !== "Sem localização" && r.servicos > 0);
    const maisCompram = [...comVenda].sort((a, b) => b.receita - a.receita);
    const muitosPedidosBaixoTicket = [...comVenda].filter((r) => r.ticket < ticketGeral * 0.9).sort((a, b) => b.servicos - a.servicos);
    const semLoc = mapa.get("Sem localização");
    const diverg = cs.filter((c) => c.geoBairro && localizar({ bairro: c.geoBairro, cidade: c.cidadeOrig, uf: c.uf }).zona !== c.zona && c.zona !== "Sem localização");
    return { cs, regs, mapa, receita, servicos, contratos, ticketGeral, maisCompram, muitosPedidosBaixoTicket, semLoc, diverg };
  }, [dados]);

  const ideais = useMemo(() => (dados && aba === "ideal" ? { contrato: montarIdeal(dados.clientes, "contrato"), pedido: montarIdeal(dados.clientes, "pedido") } : null), [dados, aba]);
  const selReg = sel && info ? info.mapa.get(sel) : null;
  const maxRec = Math.max(1, ...(info?.maisCompram.map((r) => r.receita) ?? [1]));
  const maxServ = Math.max(1, ...(info?.muitosPedidosBaixoTicket.map((r) => r.servicos) ?? [1]));

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-3 sm:p-5">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-green-100 text-green-700"><Crosshair className="h-6 w-6" /></span>
        <div className="mr-auto min-w-0"><h1 className="text-xl font-bold text-gray-900">Máquina de Clientes</h1><p className="text-sm text-gray-500">Onde atuamos, onde compram e quem é o cliente ideal</p></div>
        <button onClick={() => carregar(true)} className="flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50"><RefreshCw className="h-3.5 w-3.5" /><span className="hidden sm:inline">Atualizar</span></button>
      </div>

      <div className="flex gap-1 rounded-xl bg-gray-100 p-1">
        {([["mapa", "Mapa e zonas"], ["ideal", "Cliente ideal"]] as const).map(([k, l]) => (
          <button key={k} onClick={() => setAba(k)} className={cn("flex-1 rounded-lg px-3 py-2 text-sm font-semibold transition", aba === k ? "bg-white text-gray-900 shadow-sm" : "text-gray-500")}>{l}</button>
        ))}
      </div>

      {erro && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">Não consegui carregar: {erro}</p>}
      {!dados && !erro && <div className="flex items-center justify-center gap-2 py-16 text-sm text-gray-500"><Loader2 className="h-5 w-5 animate-spin" />Reunindo clientes, vendas e contratos…</div>}

      {info && aba === "mapa" && (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Kpi icone={Users} rotulo="Clientes" valor={String(info.cs.length)} sub={`${info.cs.filter((c) => c.status === "ativo").length} ativos`} />
            <Kpi icone={Wallet} rotulo="Faturamento" valor={brl(info.receita)} sub={`${info.servicos} pedidos`} />
            <Kpi icone={Star} rotulo="Contratos ativos" valor={String(info.contratos.length)} sub={brl(info.contratos.reduce((t, c) => t + (c.contrato?.valor ?? 0), 0)) + " por período"} />
            <Kpi icone={Repeat} rotulo="Ticket médio" valor={brl(info.ticketGeral)} sub="por pedido" />
          </div>

          <div className="grid gap-4 lg:grid-cols-5">
            <div className="space-y-2 lg:col-span-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {([["real", "Mapa real"], ["zonas", "Resumo por zona"]] as const).map(([k, l]) => <button key={k} onClick={() => setVista(k)} className={cn("rounded-full px-3 py-1.5 text-xs font-semibold", vista === k ? "bg-green-700 text-white" : "bg-white text-gray-600 ring-1 ring-gray-200")}>{l}</button>)}
                {vista === "real" ? (
                  <span className="ml-auto flex items-center gap-1">
                    {([["zona", "Por zona"], ["valor", "Por faturamento"], ["contrato", "Contratos"]] as const).map(([k, l]) => <button key={k} onClick={() => setColorir(k)} className={cn("rounded-full px-2.5 py-1 text-[11px] font-semibold", colorir === k ? "bg-gray-800 text-white" : "bg-white text-gray-600 ring-1 ring-gray-200")}>{l}</button>)}
                  </span>
                ) : (
                  <span className="ml-auto flex flex-wrap items-center gap-1.5">
                    {METRICAS.map((m) => <button key={m.id} onClick={() => setMetrica(m.id)} className={cn("rounded-full px-2.5 py-1 text-[11px] font-semibold", metrica === m.id ? "bg-gray-800 text-white" : "bg-white text-gray-600 ring-1 ring-gray-200")}>{m.label}</button>)}
                  </span>
                )}
              </div>
              {vista === "real" ? (
                <>
                  <Suspense fallback={<div className="flex h-[420px] items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white text-sm text-gray-500 sm:h-[520px]"><Loader2 className="h-4 w-4 animate-spin" />Abrindo o mapa…</div>}>
                    <MapaReal clientes={info.cs} colorir={colorir} zonaSel={sel} onAjustar={async (id, lat, lng) => { const { error } = await supabase.from("clientes").update({ lat, lng, geo_fonte: "manual", geo_em: new Date().toISOString(), geo_versao: 3 }).eq("id", id); if (error) alert("Não consegui salvar: " + error.message); else { invalidarCache(); carregar(true); } }} />
                  </Suspense>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-600">
                    {colorir === "zona" ? ZONAS_CAPITAL.concat(["Niterói e São Gonçalo", "Baixada Fluminense", "Interior e Lagos (RJ)", "Outros estados"] as never).filter((z) => info.mapa.get(z)).map((z) => (
                      <button key={z} onClick={() => setSel(sel === z ? null : z)} className={cn("flex items-center gap-1 rounded-full px-1.5 py-0.5", sel === z && "bg-gray-200 font-semibold")}><span className="h-2.5 w-2.5 rounded-full" style={{ background: COR_ZONA[z] }} />{z}</button>
                    )) : <span>Tamanho do ponto = faturamento. Ponto com contorno marrom e ★ = contrato ativo.</span>}
                    {sel && <button onClick={() => setSel(null)} className="font-semibold text-green-700">Ver todas</button>}
                  </div>
                </>
              ) : (
                <>
                  <MapaZonas regioes={info.mapa} metrica={metrica} sel={sel} onSel={setSel} />
                  <p className="text-[11px] text-gray-400">Resumo por zona (posição aproximada). Toque numa zona para ver os bairros e os contratos.</p>
                </>
              )}
              <PainelGeo dados={dados!} onFim={() => { invalidarCache(); carregar(true); }} />
            </div>
            <div className="space-y-3 lg:col-span-2">
              <section className="rounded-xl border border-gray-100 bg-white p-3 shadow-sm">
                <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-gray-500"><Wallet className="h-3.5 w-3.5" />Onde mais compram</h3>
                <div className="space-y-1.5">
                  {info.maisCompram.slice(0, 7).map((r, i) => (
                    <button key={r.nome} onClick={() => setSel(r.nome)} className="block w-full text-left">
                      <div className="flex justify-between gap-2 text-[11px] text-gray-600"><span className="truncate"><b className="text-gray-400">{i + 1}.</b> {r.nome}{r.contratos ? ` · ★ ${r.contratos}` : ""}</span><span className="font-semibold">{brl(r.receita)}</span></div>
                      <Barra v={r.receita} max={maxRec} />
                    </button>
                  ))}
                </div>
              </section>
              <section className="rounded-xl border border-gray-100 bg-white p-3 shadow-sm">
                <h3 className="mb-0.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-gray-500"><Repeat className="h-3.5 w-3.5" />Muitos pedidos, ticket baixo</h3>
                <p className="mb-2 text-[11px] text-gray-400">Regiões com ticket abaixo da média ({brl(info.ticketGeral)}), por número de pedidos.</p>
                {info.muitosPedidosBaixoTicket.length === 0 ? <p className="text-xs text-gray-400">Nenhuma região abaixo da média.</p> : (
                  <div className="space-y-1.5">
                    {info.muitosPedidosBaixoTicket.slice(0, 6).map((r) => (
                      <button key={r.nome} onClick={() => setSel(r.nome)} className="block w-full text-left">
                        <div className="flex justify-between gap-2 text-[11px] text-gray-600"><span className="truncate">{r.nome}</span><span className="font-semibold">{r.servicos} pedidos · {brl(r.ticket)}</span></div>
                        <Barra v={r.servicos} max={maxServ} cor="bg-amber-500" />
                      </button>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </div>

          {selReg ? <Detalhe r={selReg} clientes={info.cs.filter((c) => c.zona === selReg.nome)} /> : (
            <section className="rounded-xl border border-gray-100 bg-white p-3 shadow-sm sm:p-4">
              <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-amber-700"><FileSignature className="h-3.5 w-3.5" />Contratos ativos por zona</h3>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                {info.regs.filter((r) => r.contratos > 0).sort((a, b) => b.contratos - a.contratos).map((r) => (
                  <button key={r.nome} onClick={() => setSel(r.nome)} className="rounded-lg bg-amber-50 p-2 text-left"><p className="truncate text-[11px] font-semibold text-gray-700">{r.nome}</p><p className="text-lg font-bold text-amber-800">★ {r.contratos}</p><p className="text-[11px] text-gray-500">{brl(r.valorContratos)}</p></button>
                ))}
              </div>
              {info.contratos.length === 0 && <p className="text-xs text-gray-400">Nenhum contrato ativo encontrado.</p>}
            </section>
          )}

          {info.diverg.length > 0 && (
            <section className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <p className="mb-1 font-bold">{info.diverg.length} cliente{info.diverg.length > 1 ? "s" : ""} com bairro do cadastro diferente do CNPJ</p>
              <p className="mb-1.5 text-[11px]">O mapa já usa o endereço do CNPJ. Os números por zona ainda seguem o bairro do cadastro; corrija o cadastro se o CNPJ estiver certo.</p>
              <ul className="space-y-0.5">{info.diverg.slice(0, 10).map((c) => <li key={c.id}><Link to="/painel/clientes" search={{ cliente: c.id, editar: "1" } as never} className="block truncate rounded px-1 py-0.5 hover:bg-amber-100"><b>{c.nome}</b>: cadastro “{c.bairro || "—"}” · CNPJ “{c.geoBairro}” <span className="font-semibold underline">abrir</span></Link></li>)}</ul>
              {info.diverg.length > 10 && <p className="mt-1 text-[11px]">e mais {info.diverg.length - 10}.</p>}
            </section>
          )}
          {(info.semLoc?.clientes ?? 0) > 0 && (
            <section className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
              <p className="flex gap-1.5"><TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" /><span><b>{info.semLoc!.clientes} clientes sem bairro reconhecido</b> ({brl(info.semLoc!.receita)}). Toque no cliente para abrir o cadastro já na edição e corrigir o bairro.</span></p>
              <ul className="mt-2 space-y-0.5">
                {info.cs.filter((c) => c.zona === "Sem localização").sort((a, b) => b.receita - a.receita).slice(0, 15).map((c) => (
                  <li key={c.id}><Link to="/painel/clientes" search={{ cliente: c.id, editar: "1" } as never} className="flex items-center justify-between gap-2 rounded px-1 py-1 hover:bg-amber-100"><span className="truncate"><b>{c.nome}</b> · bairro “{c.bairro || "vazio"}”</span><span className="shrink-0 font-semibold underline">{brl(c.receita)} · abrir</span></Link></li>
                ))}
              </ul>
            </section>
          )}
          <p className="flex items-center gap-1 text-[11px] text-gray-400"><MapPin className="h-3 w-3" />Zonas da capital: {ZONAS_CAPITAL.join(" · ")}. Fora da capital aparece por região.</p>
        </>
      )}

      {info && aba === "ideal" && ideais && (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <QuadroIdeal titulo="Cliente ideal para fechar pedido" icone={Crosshair} ideal={ideais.pedido} cor="bg-green-100 text-green-700" />
            <QuadroIdeal titulo="Cliente ideal para contrato" icone={FileSignature} ideal={ideais.contrato} cor="bg-amber-100 text-amber-700" />
          </div>
          <CompletarPerfil dados={dados!} onSalvo={() => { invalidarCache(); carregar(true); }} />
          <p className="text-[11px] text-gray-400">“Vezes acima da média” compara a taxa do grupo com a taxa geral. Quanto mais clientes no grupo, mais confiável. Fatores com poucos clientes não aparecem.</p>
        </>
      )}
    </div>
  );
}

export { atributos };
