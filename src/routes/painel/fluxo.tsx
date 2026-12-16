import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowRight, CheckCircle2, Loader2, Merge, RefreshCw, Search, Workflow } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import {
  SETORES, ETAPAS_CRM_ABERTAS, ORDEM_ETAPA_CRM, ORDEM_ETAPA_PEDIDO, ORDEM_STATUS_REN, agrupar, chaveCliente, fmtCnpj, pedidoAtivoDoLead, setorDoCard, soDigitos,
  type LeadF, type PedidoF, type RenovF, type Setor,
} from "@/lib/fluxoCards";

export const Route = createFileRoute("/painel/fluxo")({ component: FluxoPage });

const nomeLead = (l: LeadF) => l.empresa || l.nome || "(sem nome)";
const nomePedido = (p: PedidoF) => p.cliente_empresa || p.cliente_nome || "(sem nome)";
const dataBR = (d: string) => new Date(d).toLocaleDateString("pt-BR");

function FluxoPage() {
  const [leads, setLeads] = useState<LeadF[]>([]);
  const [pedidos, setPedidos] = useState<PedidoF[]>([]);
  const [renovs, setRenovs] = useState<RenovF[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [aba, setAba] = useState<"jornada" | "ajustes">("jornada");
  const [setorSel, setSetorSel] = useState<Setor | "todos">("todos");
  const [busca, setBusca] = useState("");
  const [confirmando, setConfirmando] = useState<string | null>(null);
  const [fazendo, setFazendo] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setCarregando(true); setErro(null);
    const [l, p, r] = await Promise.all([
      supabase.from("crm_leads").select("*").order("criado_em", { ascending: false }).limit(5000),
      supabase.from("logistica_pedidos").select("*").order("criado_em", { ascending: false }).limit(5000),
      supabase.from("crm_renovacoes").select("*").order("criado_em", { ascending: false }).limit(5000),
    ]);
    const e = l.error ?? p.error ?? r.error;
    if (e) setErro(e.message);
    setLeads((l.data as LeadF[]) ?? []); setPedidos((p.data as PedidoF[]) ?? []); setRenovs((r.data as RenovF[]) ?? []);
    setCarregando(false);
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  const migrado = leads.length === 0 || "arquivado" in leads[0];
  const ativos = useMemo(() => leads.filter((l) => !l.arquivado), [leads]);
  const pedAtivos = useMemo(() => pedidos.filter((p) => !p.arquivado), [pedidos]);
  const renAtivas = useMemo(() => renovs.filter((r) => !r.arquivado), [renovs]);

  const cards = useMemo(() => ativos.map((l) => {
    const ped = pedidoAtivoDoLead(l.id, pedAtivos, l.ciclo ?? 1);
    const ren = ped ? renAtivas.find((r) => r.pedido_id === ped.id) : undefined;
    return { lead: l, ped, ren, setor: setorDoCard(l, pedAtivos, renAtivas) };
  }), [ativos, pedAtivos, renAtivas]);

  const contagem = useMemo(() => {
    const c: Record<Setor, number> = { crm: 0, logistica: 0, financeiro: 0, renovacao: 0, finalizado: 0 };
    for (const k of cards) c[k.setor]++;
    return c;
  }, [cards]);

  // ── Ajustes: duplicados e pendências ──
  const leadsDup = useMemo(() => agrupar(
    ativos.filter((l) => ETAPAS_CRM_ABERTAS.includes(l.etapa) && !pedAtivos.some((p) => p.crm_lead_id === l.id)),
    chaveCliente,
  ).map((g) => [...g].sort((a, b) => ORDEM_ETAPA_CRM.indexOf(b.etapa) - ORDEM_ETAPA_CRM.indexOf(a.etapa) || a.criado_em.localeCompare(b.criado_em))), [ativos, pedAtivos]);

  const pedidosDup = useMemo(() => agrupar(
    pedAtivos.filter((p) => p.crm_lead_id && p.etapa !== "cancelado"), (p) => `${p.crm_lead_id}|${p.ciclo ?? 1}`,
  ).map((g) => [...g].sort((a, b) => ORDEM_ETAPA_PEDIDO.indexOf(b.etapa) - ORDEM_ETAPA_PEDIDO.indexOf(a.etapa) || a.criado_em.localeCompare(b.criado_em))), [pedAtivos]);

  const renovDup = useMemo(() => agrupar(renAtivas.filter((r) => r.pedido_id), (r) => r.pedido_id!)
    .map((g) => [...g].sort((a, b) => ORDEM_STATUS_REN.indexOf(b.status) - ORDEM_STATUS_REN.indexOf(a.status) || a.criado_em.localeCompare(b.criado_em))), [renAtivas]);

  const semRenovacao = useMemo(() => pedAtivos.filter((p) => p.etapa === "concluido" && !p.is_ticket && !renAtivas.some((r) => r.pedido_id === p.id)), [pedAtivos, renAtivas]);
  const fechadosSemPedido = useMemo(() => ativos.filter((l) => l.etapa === "fechado" && !pedidos.some((p) => p.crm_lead_id === l.id && p.etapa !== "cancelado")), [ativos, pedidos]);
  const pedidosSemLead = useMemo(() => pedAtivos.filter((p) => !p.crm_lead_id && !p.is_ticket && p.etapa !== "cancelado"), [pedAtivos]);
  const pedidosSemCnpj = useMemo(() => (pedAtivos.length && !("cnpj" in pedAtivos[0]) ? [] : pedAtivos.filter((p) => p.etapa !== "cancelado" && soDigitos(p.cnpj).length !== 14)), [pedAtivos]);
  const totalAjustes = leadsDup.length + pedidosDup.length + renovDup.length + semRenovacao.length;

  async function executar(chave: string, fn: () => Promise<string | null>, ok: string) {
    setFazendo(chave); setAviso(null);
    const falha = await fn();
    setFazendo(null); setConfirmando(null);
    if (falha) { setAviso(`Não foi possível concluir: ${falha}`); return; }
    setAviso(ok);
    await carregar();
  }

  const unirLeads = (g: LeadF[]) => executar(`l:${g[0].id}`, async () => {
    const [principal, ...resto] = g;
    const { error } = await supabase.from("crm_leads").update({ arquivado: true, duplicado_de: principal.id }).in("id", resto.map((x) => x.id));
    return error?.message ?? null;
  }, "Cards unidos. Os repetidos ficaram arquivados, apontando para o principal (nada foi apagado).");

  const unirPedidos = (g: PedidoF[]) => executar(`p:${g[0].id}`, async () => {
    const [principal, ...resto] = g;
    const nota = `\n[Fluxo ${new Date().toLocaleDateString("pt-BR")}] Unido ao pedido ${principal.id}.`;
    for (const r of resto) {
      const { error } = await supabase.from("logistica_pedidos").update({ arquivado: true, duplicado_de: principal.id, etapa: "cancelado", observacoes: `${r.observacoes ?? ""}${nota}` }).eq("id", r.id);
      if (error) return error.message;
    }
    return null;
  }, "Pedidos unidos. Os repetidos ficaram arquivados (nada foi apagado).");

  const unirRenovs = (g: RenovF[]) => executar(`r:${g[0].id}`, async () => {
    const [principal, ...resto] = g;
    const { error } = await supabase.from("crm_renovacoes").update({ arquivado: true, duplicado_de: principal.id }).in("id", resto.map((x) => x.id));
    return error?.message ?? null;
  }, "Renovações unidas (nada foi apagado).");

  const gerarRenovacoes = (lista: PedidoF[], chave: string) => executar(chave, async () => {
    const linhas = lista.map((p) => {
      const emit = new Date(p.atualizado_em); const vence = new Date(emit); vence.setMonth(vence.getMonth() + 6);
      const d = (x: Date) => x.toISOString().slice(0, 10);
      return { pedido_id: p.id, cliente_nome: p.cliente_nome, cliente_empresa: p.cliente_empresa, cliente_telefone: p.cliente_telefone ?? null,
        cliente_email: p.cliente_email ?? null, cliente_endereco: p.cliente_endereco ?? null, emitido_em: d(emit), vence_em: d(vence), status: "pendente" };
    });
    const { error } = await supabase.from("crm_renovacoes").insert(linhas);
    return error?.message ?? null;
  }, `${lista.length} renovação(ões) gerada(s).`);

  const visiveis = cards.filter((k) => (setorSel === "todos" || k.setor === setorSel) &&
    (!busca.trim() || `${nomeLead(k.lead)} ${k.lead.cnpj ?? ""}`.toLowerCase().includes(busca.trim().toLowerCase()))).slice(0, 300);

  const Botao = ({ chave, rotulo, onFazer }: { chave: string; rotulo: string; onFazer: () => void }) =>
    confirmando === chave ? (
      <span className="flex gap-1.5">
        <button onClick={onFazer} disabled={!!fazendo} className="rounded-lg bg-[#1a6b2f] px-3 py-1.5 text-xs font-semibold text-white">{fazendo === chave ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Confirmar"}</button>
        <button onClick={() => setConfirmando(null)} className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs text-gray-600">Cancelar</button>
      </span>
    ) : (
      <button onClick={() => setConfirmando(chave)} className="flex items-center gap-1.5 rounded-lg border border-[#1a6b2f]/40 px-3 py-1.5 text-xs font-semibold text-[#1a6b2f]"><Merge className="h-3.5 w-3.5" />{rotulo}</button>
    );

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-gray-900"><Workflow className="h-6 w-6 text-[#1a6b2f]" /> Fluxo dos Cards</h1>
          <p className="mt-0.5 text-sm text-gray-500">Um card só, que circula: CRM → Logística e Financeiro → Renovação. Nada é apagado.</p>
        </div>
        <button onClick={() => void carregar()} className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-600 hover:bg-gray-50"><RefreshCw className={cn("h-4 w-4", carregando && "animate-spin")} /> Atualizar</button>
      </div>

      {!migrado && (
        <div className="flex gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
          <p>Falta rodar as migrações no Supabase (<b>20261215_pedidos_cnpj.sql</b> e <b>20261215_fluxo_cards.sql</b>, nessa ordem, em SQL Editor). Sem elas esta tela só consulta e não consegue unir cards.</p>
        </div>
      )}
      {erro && <p className="text-sm text-red-600">{erro}</p>}
      {aviso && <p className="rounded-lg bg-gray-100 p-3 text-sm text-gray-700">{aviso}</p>}

      {/* Jornada */}
      <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
        {SETORES.map((s, i) => (
          <button key={s.key} onClick={() => { setAba("jornada"); setSetorSel(setorSel === s.key ? "todos" : s.key); }}
            className={cn("relative rounded-2xl border p-3 text-left transition", setorSel === s.key ? "border-[#1a6b2f] bg-[#1a6b2f]/5" : "border-gray-200 bg-white hover:border-gray-300")}>
            <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold", s.cor)}>{s.label}</span>
            <p className="mt-2 text-2xl font-bold text-gray-900">{contagem[s.key]}</p>
            {i < SETORES.length - 1 && <ArrowRight className="absolute -right-2.5 top-1/2 z-10 hidden h-4 w-4 -translate-y-1/2 text-gray-300 md:block" />}
          </button>
        ))}
      </div>

      <div className="flex gap-1 rounded-full border border-gray-200 bg-white p-1">
        {([["jornada", "Cards"], ["ajustes", `Ajustes${totalAjustes ? ` (${totalAjustes})` : ""}`]] as const).map(([k, r]) => (
          <button key={k} onClick={() => setAba(k)} className={cn("flex-1 rounded-full px-3 py-2 text-sm font-semibold", aba === k ? "bg-[#1a6b2f] text-white" : "text-gray-600")}>{r}</button>
        ))}
      </div>

      {aba === "jornada" && (
        <div className="space-y-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por cliente ou CNPJ" className="w-full rounded-xl border border-gray-200 py-2.5 pl-9 pr-3 text-sm" />
          </div>
          {carregando && <p className="py-6 text-center text-sm text-gray-500">Carregando...</p>}
          {!carregando && visiveis.length === 0 && <p className="py-6 text-center text-sm text-gray-500">Nenhum card neste filtro.</p>}
          <div className="divide-y divide-gray-100 rounded-2xl border border-gray-200 bg-white">
            {visiveis.map(({ lead, ped, ren, setor }) => {
              const s = SETORES.find((x) => x.key === setor)!;
              const d = soDigitos(lead.cnpj);
              return (
                <Link key={lead.id} to="/painel/crm" search={{ lead: lead.id } as never} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 hover:bg-gray-50">
                  <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold", s.cor)}>{s.label}</span>
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold text-gray-900">{nomeLead(lead)}</span>
                  <span className="text-xs text-gray-500">{d.length === 14 ? fmtCnpj(d) : "sem CNPJ"}</span>
                  <span className="text-xs text-gray-400">
                    CRM: {lead.etapa}{ped ? ` · Pedido: ${ped.etapa}` : ""}{ren ? ` · Renovação: ${ren.status}` : ""}{(lead.ciclo ?? 1) > 1 ? ` · ciclo ${lead.ciclo}` : ""}
                  </span>
                </Link>
              );
            })}
          </div>
          {cards.length > 300 && visiveis.length === 300 && <p className="text-center text-xs text-gray-400">Mostrando 300 — use a busca ou o filtro.</p>}
        </div>
      )}

      {aba === "ajustes" && (
        <div className="space-y-6">
          {totalAjustes === 0 && !carregando && (
            <p className="flex items-center gap-2 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800"><CheckCircle2 className="h-5 w-5" /> Nenhum duplicado e nenhuma renovação faltando.</p>
          )}

          {leadsDup.length > 0 && (
            <Secao titulo="Cards repetidos no CRM" dica="Mesmo cliente com mais de um card em aberto. O mais avançado fica; os outros são arquivados.">
              {leadsDup.map((g) => (
                <Grupo key={g[0].id} acao={<Botao chave={`l:${g[0].id}`} rotulo="Unir" onFazer={() => void unirLeads(g)} />}>
                  {g.map((l, i) => <Linha key={l.id} principal={i === 0} titulo={nomeLead(l)} detalhe={`${l.etapa} · criado em ${dataBR(l.criado_em)}`} />)}
                </Grupo>
              ))}
            </Secao>
          )}

          {pedidosDup.length > 0 && (
            <Secao titulo="Pedidos repetidos na Logística" dica="Mais de um pedido para o mesmo card. O mais avançado fica; os outros são arquivados (itens e tarefas ficam guardados neles).">
              {pedidosDup.map((g) => (
                <Grupo key={g[0].id} acao={<Botao chave={`p:${g[0].id}`} rotulo="Unir" onFazer={() => void unirPedidos(g)} />}>
                  {g.map((p, i) => <Linha key={p.id} principal={i === 0} titulo={nomePedido(p)} detalhe={`${p.etapa} · criado em ${dataBR(p.criado_em)}`} />)}
                </Grupo>
              ))}
            </Secao>
          )}

          {renovDup.length > 0 && (
            <Secao titulo="Renovações repetidas" dica="Mais de uma renovação para o mesmo serviço. A mais avançada fica.">
              {renovDup.map((g) => (
                <Grupo key={g[0].id} acao={<Botao chave={`r:${g[0].id}`} rotulo="Unir" onFazer={() => void unirRenovs(g)} />}>
                  {g.map((r, i) => <Linha key={r.id} principal={i === 0} titulo={nomePedido(pedidos.find((p) => p.id === r.pedido_id) ?? ({} as PedidoF))} detalhe={`${r.status} · criada em ${dataBR(r.criado_em)}`} />)}
                </Grupo>
              ))}
            </Secao>
          )}

          {semRenovacao.length > 0 && (
            <Secao titulo="Serviços concluídos sem renovação" dica="O card terminou a Logística mas não entrou na Renovação (6 meses a partir da conclusão).">
              <div className="flex justify-end p-2"><Botao chave="gerar-todas" rotulo={`Gerar ${semRenovacao.length}`} onFazer={() => void gerarRenovacoes(semRenovacao, "gerar-todas")} /></div>
              {semRenovacao.slice(0, 50).map((p) => <Linha key={p.id} titulo={nomePedido(p)} detalhe={`concluído em ${dataBR(p.atualizado_em)}`} />)}
            </Secao>
          )}

          {(fechadosSemPedido.length > 0 || pedidosSemLead.length > 0 || pedidosSemCnpj.length > 0) && (
            <Secao titulo="Para conferir (não mexo sozinho)" dica="Casos que dependem de decisão sua.">
              {fechadosSemPedido.length > 0 && <Info titulo={`Fechados no CRM sem pedido na Logística (${fechadosSemPedido.length})`} itens={fechadosSemPedido.map(nomeLead)} />}
              {pedidosSemLead.length > 0 && <Info titulo={`Pedidos sem card de origem no CRM (${pedidosSemLead.length})`} itens={pedidosSemLead.map(nomePedido)} />}
              {pedidosSemCnpj.length > 0 && <Info titulo={`Pedidos sem CNPJ (${pedidosSemCnpj.length}) — não aparecem no portal do cliente`} itens={pedidosSemCnpj.map(nomePedido)} />}
            </Secao>
          )}
        </div>
      )}
    </div>
  );
}

function Secao({ titulo, dica, children }: { titulo: string; dica: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="text-sm font-bold text-gray-900">{titulo}</h2>
      <p className="mb-2 text-xs text-gray-500">{dica}</p>
      <div className="space-y-2">{children}</div>
    </section>
  );
}
function Grupo({ children, acao }: { children: React.ReactNode; acao: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-3">
      <div className="divide-y divide-gray-100">{children}</div>
      <div className="mt-2 flex justify-end">{acao}</div>
    </div>
  );
}
function Linha({ titulo, detalhe, principal }: { titulo: string; detalhe: string; principal?: boolean }) {
  return (
    <div className="flex items-center gap-2 py-1.5 text-sm">
      {principal !== undefined && <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold", principal ? "bg-emerald-100 text-emerald-700" : "bg-gray-100 text-gray-500")}>{principal ? "fica" : "arquiva"}</span>}
      <span className="min-w-0 flex-1 truncate font-medium text-gray-900">{titulo}</span>
      <span className="text-xs text-gray-500">{detalhe}</span>
    </div>
  );
}
function Info({ titulo, itens }: { titulo: string; itens: string[] }) {
  return (
    <details className="rounded-2xl border border-gray-200 bg-white p-3">
      <summary className="cursor-pointer text-sm font-semibold text-gray-800">{titulo}</summary>
      <p className="mt-2 max-h-48 overflow-y-auto text-xs text-gray-500">{itens.slice(0, 200).join(" · ")}</p>
    </details>
  );
}
