import { CardTempoAtendimento } from "@/components/painel/TempoAtendimento";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/hooks/useAuth";
import {
  Users, TrendingUp, Briefcase, Wrench, DollarSign,
  Package, ShoppingCart, Loader2, AlertCircle, RefreshCw, Building2,
  ClipboardList, Activity, Target, Clock, ArrowRight, AlertTriangle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { RankingTop3 } from "@/components/painel/RankingTop3";
import { PainelIA } from "@/components/painel/PainelIA";
import { VISOES, VISAO_DO_PERFIL, type Secao, type Visao } from "@/lib/visoes";
import { faixaPeriodo, mesmoTecnico, calcularRanking } from "@/lib/ranking";

export const Route = createFileRoute("/painel/")({
  component: DashboardPage,
});

// ─── Tipos ──────────────────────────────────────────────
interface DashboardData {
  // Clientes (calculados a partir de ca_vendas)
  totalClientes: number;
  clientesAtivos: number;      // fechamento < 6 meses
  clientesInativos: number;    // sem atividade nos últimos 6 meses
  clientesProspects: number;
  clientesReativadosPorAtividade: number; // ativos por atividade recente, apesar do cadastro dizer inativo
  fechados6m: number;          // leads fechados nos últimos 6 meses
  clientesNaLogistica: number;      // com pedido em aberto na Logística
  clientesAtivosSemServico: number; // ativos sem pedido em aberto
  clientesParaRenovar: number;      // com renovação de garantia pendente
  // CRM — Leads por etapa
  leadsPorEtapa: Record<string, number>;
  leadsAbertos: number;
  totalLeads: number;
  // Maturação média (leads fechados)
  maturacaoMediaDias: number | null;
  // Funcionários
  totalFuncionarios: number;
  funcionariosAtivos: number;
  // Logística
  atendimentosEmAndamento: number;
  atendimentosProgramados: number;
  pedidosEmExecucao: number;
  // Contratos CA
  caContratos: number;
  metaContratos: number;
  // Financeiro CA
  caFaturamento: number;
  caReceber: number;
  caAtraso: number;
  caCustos: number;
  caVendasQtd: number;
  caReceberQtd: number;
  caAtrasoQtd: number;
  // Compras
  materiaisPendentes: number;
  valorMateriais: number;
}

// ─── Helpers ────────────────────────────────────────────
const fmt$ = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 0, maximumFractionDigits: 0 });

const fmtDias = (d: number) => d === 1 ? "1 dia" : `${Math.round(d)} dias`;

// ─── Donut Chart (SVG) ───────────────────────────────────
function DonutChart({
  data,
  size = 140,
  centerLabel,
  centerSub,
}: {
  data: { label: string; value: number; color: string }[];
  size?: number;
  centerLabel?: string;
  centerSub?: string;
}) {
  const total = data.reduce((s, d) => s + d.value, 0);
  if (total === 0) return (
    <div className="flex items-center justify-center text-gray-300 text-xs" style={{ width: size, height: size }}>
      Sem dados
    </div>
  );

  const radius = 38;
  const cx = 50; const cy = 50;
  let cumulative = 0;

  const slices = data.map((d) => {
    const start = (cumulative / total) * 2 * Math.PI - Math.PI / 2;
    cumulative += d.value;
    const end = (cumulative / total) * 2 * Math.PI - Math.PI / 2;
    return {
      ...d,
      x1: cx + radius * Math.cos(start), y1: cy + radius * Math.sin(start),
      x2: cx + radius * Math.cos(end),   y2: cy + radius * Math.sin(end),
      largeArc: end - start > Math.PI ? 1 : 0,
    };
  });

  return (
    <svg viewBox="0 0 100 100" width={size} height={size}>
      {slices.map((s, i) => (
        <path key={i}
          d={`M ${cx} ${cy} L ${s.x1} ${s.y1} A ${radius} ${radius} 0 ${s.largeArc} 1 ${s.x2} ${s.y2} Z`}
          fill={s.color} stroke="white" strokeWidth="1.5"
        />
      ))}
      <circle cx={cx} cy={cy} r={26} fill="#0d1511" />
      {centerLabel && (
        <>
          <text x={cx} y={cy - 2} textAnchor="middle" fontSize="13" fontWeight="700" fill="#111827">{centerLabel}</text>
          {centerSub && <text x={cx} y={cy + 10} textAnchor="middle" fontSize="7" fill="#6b7280">{centerSub}</text>}
        </>
      )}
    </svg>
  );
}


// ─── Clientes: painel de indicadores em barras ───────────
const PADROES: Record<string, React.CSSProperties> = {
  pontos: { backgroundColor: "#0c0f0d", backgroundImage: "radial-gradient(circle, #5b605d 38%, transparent 42%)", backgroundSize: "14px 14px" },
  listras: { backgroundColor: "#0c0f0d", backgroundImage: "repeating-linear-gradient(135deg, #3a3d3b 0 5px, #0c0f0d 5px 12px)" },
  brilho: { background: "radial-gradient(120% 90% at 50% 0%, #d9f26a 0%, #7fbf3a 45%, #1d3b12 100%)" },
  grade: { backgroundColor: "#0c0f0d", backgroundImage: "linear-gradient(#3a3d3b 1px, transparent 1px), linear-gradient(90deg, #3a3d3b 1px, transparent 1px)", backgroundSize: "12px 12px" },
  ondas: { backgroundColor: "#0c0f0d", backgroundImage: "repeating-radial-gradient(circle at 50% 120%, #4a4f4c 0 2px, #0c0f0d 2px 10px)" },
  azul: { background: "radial-gradient(120% 90% at 50% 0%, #7fe3ff 0%, #2f8fc7 45%, #0f2a3d 100%)" },
};

function ClientesIndicadores({ loading, d }: { loading: boolean; d: DashboardData | null }) {
  const [cresceu, setCresceu] = useState(false);
  const celular = useMediaQuery("(max-width: 639px)");
  useEffect(() => { if (!loading) { const t = setTimeout(() => setCresceu(true), 60); return () => clearTimeout(t); } }, [loading]);
  const total = d?.totalClientes ?? 0;
  const itens: { v: number; label: string; ajuda: string; padrao: string }[] = [
    { v: total, label: "Clientes totais", ajuda: `Mesmo número do Banco de Clientes${(d?.clientesProspects ?? 0) > 0 ? ` (inclui ${d?.clientesProspects} prospect${d?.clientesProspects !== 1 ? "s" : ""})` : ""}`, padrao: "pontos" },
    { v: d?.clientesAtivos ?? 0, label: "Clientes ativos", ajuda: "Venda faturada nos últimos 6 meses", padrao: "brilho" },
    { v: d?.clientesInativos ?? 0, label: "Clientes inativos", ajuda: "Sem venda faturada em 6 meses", padrao: "listras" },
    { v: d?.clientesNaLogistica ?? 0, label: "Na logística", ajuda: "Com serviço em aberto", padrao: "azul" },
    { v: d?.clientesAtivosSemServico ?? 0, label: "Ativos sem serviço em aberto", ajuda: "Oportunidade de novo serviço", padrao: "grade" },
    { v: d?.clientesParaRenovar ?? 0, label: "Para renovação", ajuda: "Renovação em aberto (inclui vencidas)", padrao: "ondas" },
  ];
  return (
    <div className="rounded-3xl bg-[#050706] p-4 text-white shadow-sm sm:p-7">
      <h2 className="mb-4 text-base font-light tracking-wide text-white/90 sm:mb-6 sm:text-lg">Indicadores de clientes</h2>
      <div className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 sm:gap-x-4 sm:gap-y-8 lg:grid-cols-6">
        {itens.map((it) => {
          const pct = total > 0 ? it.v / total : 0;
          const altura = cresceu ? (celular ? Math.max(30, Math.round(pct * 96)) : Math.max(48, Math.round(pct * 170))) : 0;
          return (
            <div key={it.label} className="flex min-w-0 flex-col justify-end">
              <div className="flex items-baseline gap-1">
                <span className="text-3xl font-extralight tabular-nums leading-none sm:text-6xl">{loading ? "—" : it.v}</span>
                {!loading && it.label !== "Clientes totais" && <span className="text-xs font-light text-white/70 sm:text-base">{Math.round(pct * 100)}%</span>}
              </div>
              <p className="mt-1 text-xs font-light leading-tight text-white/60 sm:mt-1.5 sm:text-sm">{it.label}</p>
              <div className="mt-2 flex h-[96px] items-end sm:mt-3 sm:h-[170px]">
                <div className="w-full rounded-[16px] transition-[height] duration-[900ms] ease-out" style={{ ...PADROES[it.padrao], height: altura }} />
              </div>
              <p className="mt-1.5 text-[10px] leading-snug text-white/35 sm:mt-2 sm:text-[11px]">{it.ajuda}</p>
            </div>
          );
        })}
      </div>
      {!loading && (
        <p className="mt-4 text-[10px] leading-relaxed text-white/40 sm:mt-6 sm:text-xs">
          Ativo = venda FATURADA no Conta Azul nos últimos 6 meses (ou marcado com "Manter este status"). Orçamento não conta. Os números são os mesmos do Banco de Clientes. Fechados no CRM em 6 meses: {d?.fechados6m}.
        </p>
      )}
    </div>
  );
}

// ─── KPI Card ───────────────────────────────────────────
function KPICard({
  titulo, valor, subtitulo, icon: Icon, cor, loading, destaque, className, percentual,
}: {
  percentual?: string;
  titulo: string; valor: string | number; subtitulo?: React.ReactNode;
  icon: React.ElementType; cor: string; loading?: boolean; destaque?: boolean; className?: string;
}) {
  return (
    <div className={cn(
      "min-w-0 rounded-xl border bg-white p-3.5 shadow-sm sm:p-4",
      destaque ? "border-blue-200" : "border-gray-200",
      className
    )}>
      <div className="flex items-start justify-between">
        <div className="flex-1 min-w-0">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide break-words">{titulo}</p>
          {loading ? (
            <div className="mt-2 h-7 w-16 rounded bg-gray-100 animate-pulse" />
          ) : (
            <p className="mt-1.5 text-2xl font-bold text-gray-900">{valor}</p>
          )}
          {subtitulo && <p className="mt-0.5 text-xs text-gray-400">{subtitulo}</p>}
          {percentual && !loading && <p className="mt-1.5 inline-block rounded-full bg-black/5 px-2 py-0.5 text-[11px] font-bold tabular-nums text-gray-600">{percentual}</p>}
        </div>
        <div className={`rounded-lg p-2.5 ${cor} ml-3 flex-shrink-0`}>
          <Icon className="h-4 w-4" />
        </div>
      </div>
    </div>
  );
}


// ─── Regras do financeiro do Dashboard ──────────────────────────────────────
// Venda conta quando está FATURADA (nota fiscal emitida) e não foi cancelada depois.
function statusVenda(st: unknown): string {
  const raw = String(st ?? "");
  try { const j = JSON.parse(raw); return `${j?.nome ?? j?.NOME ?? ""} ${j?.descricao ?? j?.DESCRICAO ?? ""}`.toUpperCase(); } catch { return raw.toUpperCase(); }
}
const vendaFaturada = (st: unknown) => { const t = statusVenda(st); return /FATURAD/.test(t) && !/CANCEL|ESTORN|DEVOLV/.test(t); };
const STATUS_RECEBIDO = ["RECEIVED", "PAID", "ACQUITTED", "RECEBIDO", "PAGO"];
const STATUS_CANCELADO = ["CANCELED", "CANCELLED", "CANCELADO"];
type Cobranca = { valor: number | string | null; valor_pago: number | string | null; status: string | null; tipo: string | null; vencimento: string | null; pago_em: string | null };
async function carregarCobrancas(): Promise<{ data: Cobranca[] }> {
  const tudo: Cobranca[] = [];
  for (let de = 0; de < 20000; de += 1000) {
    const { data, error } = await supabase.from("ca_cobrancas").select("valor, valor_pago, status, tipo, vencimento, pago_em").not("vencimento", "is", null).range(de, de + 999);
    if (error) break;
    tudo.push(...((data ?? []) as Cobranca[]));
    if (!data || data.length < 1000) break;
  }
  return { data: tudo };
}
// Compara só a data (AAAA-MM-DD), sem fuso
const diaISO = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function BarrasFinanceiro({ itens, base }: { itens: { label: string; valor: number; cor: string; sub?: string }[]; base: number }) {
  const max = Math.max(base, ...itens.map(i => i.valor), 1);
  return (
    <div className="space-y-3">
      {itens.map(i => {
        const pct = base > 0 ? (i.valor / base) * 100 : null;
        return (
          <div key={i.label}>
            <div className="mb-1 flex items-baseline justify-between gap-2 text-xs">
              <span className="font-semibold text-gray-700">{i.label}{i.sub && <span className="ml-1.5 font-normal text-gray-400">{i.sub}</span>}</span>
              <span className="tabular-nums text-gray-500"><b className="text-gray-900">{fmt$(i.valor)}</b> · {pct === null ? "—" : `${pct.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`}</span>
            </div>
            <div className="relative h-3 overflow-hidden rounded-full bg-gray-100">
              <div className="h-full rounded-full transition-all" style={{ width: `${Math.max(i.valor > 0 ? 1.5 : 0, (i.valor / max) * 100)}%`, backgroundColor: i.cor }} />
              {base > 0 && <div className="absolute bottom-0 top-0 w-px bg-gray-500/70" style={{ left: `${(base / max) * 100}%` }} title="Faturamento = 100%" />}
            </div>
          </div>
        );
      })}
      <p className="text-[10px] text-gray-400">A linha vertical marca o faturamento do mês (100%). Percentuais calculados sobre ele.</p>
    </div>
  );
}

// ─── Barra de progresso com meta ────────────────────────
function BarraMeta({
  titulo, atual, meta, cor, link,
}: {
  titulo: string; atual: number; meta: number; cor: string; link?: string;
}) {
  const pct = meta > 0 ? Math.min((atual / meta) * 100, 100) : 0;
  const falta = Math.max(meta - atual, 0);
  return (
    <div>
      <div className="flex justify-between items-center text-xs mb-1">
        <span className="font-medium text-gray-700">{titulo}</span>
        <span className="text-gray-500">
          <span className="font-bold text-gray-900">{atual}</span>
          <span className="text-gray-400"> / {meta}</span>
          {falta > 0 && <span className="ml-1 text-orange-500">· faltam {falta}</span>}
        </span>
      </div>
      <div className="h-2.5 rounded-full bg-gray-100 overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-700"
          style={{ width: `${pct}%`, backgroundColor: cor }}
        />
      </div>
      {link && (
        <div className="mt-1 text-right">
          <Link to={link} className="text-[10px] text-blue-500 hover:underline">ver detalhes →</Link>
        </div>
      )}
    </div>
  );
}

// ─── Página Principal ────────────────────────────────────
// Indicadores que cada visão envia para a IA (só números já exibidos no painel)
function metricasDaVisao(v: Visao, d: DashboardData | null): Record<string, unknown> {
  if (!d) return {};
  const comercial = { leads_abertos: d.leadsAbertos, leads_por_etapa: d.leadsPorEtapa, fechados_6m: d.fechados6m, maturacao_media_dias: d.maturacaoMediaDias, clientes_ativos: d.clientesAtivos, clientes_inativos: d.clientesInativos, clientes_para_renovar: d.clientesParaRenovar, contratos_ativos: d.caContratos, meta_contratos: d.metaContratos };
  const logistica = { atendimentos_em_andamento: d.atendimentosEmAndamento, atendimentos_programados: d.atendimentosProgramados, pedidos_em_execucao: d.pedidosEmExecucao, clientes_na_logistica: d.clientesNaLogistica, ativos_sem_servico: d.clientesAtivosSemServico, materiais_pendentes: d.materiaisPendentes, valor_materiais_pendentes: d.valorMateriais };
  const financeiro = { faturamento_mes: d.caFaturamento, vendas_faturadas_mes: d.caVendasQtd, a_receber: d.caReceber, a_receber_titulos: d.caReceberQtd, em_atraso: d.caAtraso, em_atraso_titulos: d.caAtrasoQtd, custos_mes: d.caCustos };
  switch (v) {
    case "comercial": return comercial;
    case "logistica": return logistica;
    case "financeiro": return { ...financeiro, materiais_pendentes_valor: d.valorMateriais };
    case "marketing": return { leads_abertos: d.leadsAbertos, leads_por_etapa: d.leadsPorEtapa, fechados_6m: d.fechados6m, clientes_prospects: d.clientesProspects, total_clientes: d.totalClientes, nota: "Dados de anúncios (Google/Meta) ficam na página Marketing / Ads e não estão neste resumo." };
    default: return { comercial, logistica, financeiro };
  }
}

function DashboardPage() {
  const { usuario } = useAuth();
  const [dados, setDados] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [ultimaAtualizacao, setUltimaAtualizacao] = useState<Date | null>(null);

  // Painel por função: cada perfil abre na sua visão; o administrador pode alternar entre todas
  const visaoPadrao: Visao = usuario ? (usuario.cargo?.ativo && VISOES[usuario.cargo.visao] ? usuario.cargo.visao : VISAO_DO_PERFIL[usuario.perfil] ?? "direcao") : "direcao";
  const [visaoEscolhida, setVisaoEscolhida] = useState<Visao | null>(() => { try { return localStorage.getItem("portibras_visao") as Visao | null; } catch { return null; } });
  const eAdmin = usuario?.perfil === "admin";
  const visao: Visao = eAdmin && visaoEscolhida && VISOES[visaoEscolhida] ? visaoEscolhida : visaoPadrao;
  const ver = (k: Secao) => VISOES[visao].secoes.includes(k);
  const trocarVisao = (v: Visao) => { setVisaoEscolhida(v); try { localStorage.setItem("portibras_visao", v); } catch { /* ok */ } };

  // O que a pessoa vem fazendo (serviços concluídos no mês e no trimestre) — alimenta a IA
  const [atividade, setAtividade] = useState<Record<string, unknown>>({});
  useEffect(() => {
    if (!usuario) return;
    let vivo = true;
    (async () => {
      try {
        const m = faixaPeriodo("mes"), t = faixaPeriodo("trimestre");
        const [rm, rt] = await Promise.all([calcularRanking(m.ini, m.fim), calcularRanking(t.ini, t.fim)]);
        const pos = (r: typeof rm) => r.findIndex(l => mesmoTecnico(l.nome, usuario.nome));
        const eu = (r: typeof rm) => { const i = pos(r); return i >= 0 ? { posicao: i + 1, de: r.length, concluidos: r[i].concluidos, portas: r[i].portas } : { posicao: null, de: r.length, concluidos: 0, portas: 0 }; };
        if (vivo) setAtividade({ servicos_concluidos_mes: eu(rm), servicos_concluidos_trimestre: eu(rt), lider_do_trimestre: rt[0] ? { nome: rt[0].nome, concluidos: rt[0].concluidos } : null });
      } catch { /* sem dados de atividade */ }
    })();
    return () => { vivo = false; };
  }, [usuario]);

  const agora = new Date();
  const hora = agora.getHours();
  const celularCab = useMediaQuery("(max-width: 639px)");
  const saudacao = hora < 12 ? "Bom dia" : hora < 18 ? "Boa tarde" : "Boa noite";
  const mesAtual = new Date(agora.getFullYear(), agora.getMonth(), 1).toISOString().slice(0, 10);
  const proximoMes = new Date(agora.getFullYear(), agora.getMonth() + 1, 1).toISOString().slice(0, 10);
  const seisAno = new Date(agora.getTime() - 180 * 86400000).toISOString().slice(0, 10);

  const carregarDados = async () => {
    setLoading(true);
    setErro(null);
    try {
      const [
        clientesRes,
        leadsRes,
        leadsFechadosRes,
        funcionariosRes,
        atendimentosRes,
        materiaisRes,
        caVendasRes,
        caCobrancasRes,
        caContratosRes,
        metaContratosRes,
        caDespesasRes,
        pedidosAtivosRes,
        atendimentosRecentesRes,
        leadsFechados6mRes,
        caVendas6mRes,
        renovacoesRes,
      ] = await Promise.all([
        // Clientes: status e data_ultima_vistoria
        // O cron fn_atualizar_status_clientes() mantém o campo status atualizado diariamente
        supabase.from("clientes").select("id, status, nome, cnpj, data_ultima_vistoria, ca_cliente_id"),

        // Leads do CRM — apenas abertos (não fechados/perdidos)
        supabase.from("crm_leads")
          .select("etapa")
          .not("etapa", "in", '("fechado","perdido")'),

        // Leads fechados com datas para calcular maturação
        supabase.from("crm_leads")
          .select("data_inicio, data_fechamento")
          .eq("etapa", "fechado")
          .not("data_inicio", "is", null)
          .not("data_fechamento", "is", null)
          .limit(100),

        // Funcionários ativos
        supabase.from("usuarios").select("ativo"),

        // Atendimentos em andamento e programados
        supabase.from("atendimentos")
          .select("status")
          .in("status", ["Em andamento", "Programado"]),

        // Materiais pendentes de compra
        supabase.from("logistica_materiais_comprar")
          .select("status")
          .eq("status", "Pendente"),

        // CA — faturamento do mês (vendas emitidas no mês)
        supabase.from("ca_vendas")
          .select("valor_total, status, data_emissao")
          .gte("data_emissao", mesAtual)
          .lt("data_emissao", proximoMes),

        // CA — a receber (cobranças pendentes, tipo receita)
        carregarCobrancas(),

        // CA — contratos ativos
        supabase.from("ca_contratos")
          .select("id, valor, status"),

        // Meta de contratos da tabela metas_kpis
        supabase.from("metas_kpis")
          .select("meta_valor")
          .eq("indicador", "novos_contratos")
          .maybeSingle(),

        // CA — despesas do mês (tipo despesa — cobrancas pagas ou pendentes no mês)
        supabase.from("ca_contas_pagar")
          .select("valor, status, vencimento")
          .gte("vencimento", mesAtual)
          .lt("vencimento", proximoMes),

        // Pedidos na Logística (em andamento ou concluídos nos últimos 6 meses) → cliente em atendimento
        supabase.from("logistica_pedidos")
          .select("*")
          .neq("etapa", "cancelado"),

        // Atendimentos (agenda) dos últimos 6 meses em diante
        supabase.from("atendimentos")
          .select("cliente_id, cliente_nome, status, data_agendada")
          .neq("status", "Cancelado")
          .gte("data_agendada", seisAno),

        // Leads fechados nos últimos 6 meses
        supabase.from("crm_leads")
          .select("cliente_id, empresa, nome, data_fechamento")
          .eq("etapa", "fechado")
          .gte("data_fechamento", seisAno),

        // Vendas do Conta Azul nos últimos 6 meses
        supabase.from("ca_vendas")
          .select("cliente_nome, ca_cliente_id")
          .gte("data_emissao", seisAno),

        // Renovações de garantia (pendentes/contatadas = renovação futura)
        supabase.from("crm_renovacoes").select("*"),
      ]);

      // ── Clientes: o campo status é atualizado automaticamente pelo cron diário
      // fn_atualizar_status_clientes() compara com ca_vendas dos últimos 6 meses
      const clientesTotais = clientesRes.data ?? [];
      // Exclui prospects da contagem (são leads, não clientes ativos)
      const clientesSemProspects = clientesTotais.filter(c => c.status !== "prospect");
      const totalClientes = clientesTotais.length;
      // O STATUS DO CADASTRO é a fonte da verdade (é o mesmo número do Banco de Clientes).
      // Ele é recalculado sozinho toda noite: ativo = venda FATURADA no Conta Azul nos últimos 6 meses
      // (ou a trava "Manter este status" marcada à mão).
      const norm = (t?: string | null) =>
        (t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
      const ativosLista = clientesTotais.filter(c => c.status === "ativo");
      const clientesAtivos = ativosLista.length;
      const clientesInativos = clientesTotais.filter(c => c.status === "inativo").length;
      const clientesProspects = clientesTotais.filter(c => c.status === "prospect").length;
      const clientesReativadosPorAtividade = 0;
      const fechados6m = (leadsFechados6mRes.data ?? []).length;

      // ── Logística e renovação por cliente (liga por CNPJ; sem CNPJ, pelo nome)
      type PedidoL = { id?: string; cnpj?: string | null; cliente_nome?: string | null; cliente_empresa?: string | null; etapa: string; arquivado?: boolean | null };
      const dig = (v?: string | null) => (v ?? "").replace(/\D/g, "");
      const casa = (c: { nome?: string | null; cnpj?: string | null }, p: PedidoL) =>
        (dig(c.cnpj).length === 14 && dig(c.cnpj) === dig(p.cnpj)) ||
        (!dig(p.cnpj) && (norm(c.nome) === norm(p.cliente_empresa) || norm(c.nome) === norm(p.cliente_nome)) && !!norm(c.nome));
      const pedidosL = ((pedidosAtivosRes.data ?? []) as unknown as PedidoL[]).filter(p => !p.arquivado);
      const emAberto = pedidosL.filter(p => p.etapa !== "concluido" && p.etapa !== "cancelado");
      const idsNaLogistica = new Set(clientesTotais.filter(c => emAberto.some(p => casa(c, p))).map(c => c.id));
      const clientesNaLogistica = idsNaLogistica.size;
      const clientesAtivosSemServico = ativosLista.filter(c => !idsNaLogistica.has(c.id)).length;
      const pedidosComRenovacao = new Set(
        ((renovacoesRes.data ?? []) as { pedido_id?: string | null; status?: string; arquivado?: boolean | null }[])
          .filter(r => !r.arquivado && (r.status === "pendente" || r.status === "contatado") && r.pedido_id).map(r => r.pedido_id as string));
      const pedidosRen = pedidosL.filter(p => p.id && pedidosComRenovacao.has(p.id));
      const renAbertas = ((renovacoesRes.data ?? []) as { cliente_id?: string | null; cnpj?: string | null; cliente_empresa?: string | null; cliente_nome?: string | null; pedido_id?: string | null; status?: string; arquivado?: boolean | null }[])
        .filter(r => !r.arquivado && (r.status === "pendente" || r.status === "contatado"));
      const clientesParaRenovar = clientesTotais.filter(c =>
        renAbertas.some(r =>
          (r.cliente_id && r.cliente_id === c.id) ||
          (dig(c.cnpj).length === 14 && dig(c.cnpj) === dig(r.cnpj)) ||
          (!!norm(c.nome) && (norm(c.nome) === norm(r.cliente_empresa) || norm(c.nome) === norm(r.cliente_nome))) ||
          (!!r.pedido_id && pedidosRen.some(p => p.id === r.pedido_id && casa(c, p))))).length;

      // ── CRM — leads por etapa (somente abertos)
      const leads = leadsRes.data ?? [];
      const leadsAbertos = leads.length;
      const leadsPorEtapa: Record<string, number> = {};
      leads.forEach(l => {
        leadsPorEtapa[l.etapa] = (leadsPorEtapa[l.etapa] ?? 0) + 1;
      });

      // ── Maturação média (dias entre criação e fechamento)
      const fechados = leadsFechadosRes.data ?? [];
      let maturacaoMediaDias: number | null = null;
      if (fechados.length > 0) {
        const totalDias = fechados.reduce((acc, l) => {
          const ini = new Date(l.data_inicio!).getTime();
          const fim = new Date(l.data_fechamento!).getTime();
          return acc + Math.max((fim - ini) / 86400000, 0);
        }, 0);
        maturacaoMediaDias = totalDias / fechados.length;
      }

      // ── Funcionários
      const funcionarios = funcionariosRes.data ?? [];
      const totalFuncionarios = funcionarios.length;
      const funcionariosAtivos = funcionarios.filter(f => f.ativo !== false).length;

      // ── Atendimentos
      const atendimentos = atendimentosRes.data ?? [];
      // Em atendimento = pedidos abertos na Logística (tudo que não está concluído/cancelado/arquivado)
      const atendimentosEmAndamento = pedidosL.filter(p => p.etapa !== "concluido" && p.etapa !== "cancelado").length;
      const pedidosEmExecucao = pedidosL.filter(p => p.etapa === "em_execucao").length;
      const atendimentosProgramados = atendimentos.filter(a => a.status === "Programado").length;

      // ── Materiais
      const materiais = materiaisRes.data ?? [];
      const materiaisPendentes = materiais.length;
      const valorMateriais = 0; // logistica_materiais_comprar não tem valor_total

      // ── Conta Azul
      // Faturamento: vendas do mês FATURADAS (nota emitida) e não canceladas depois
      const caVendas = (caVendasRes.data ?? []).filter(v => vendaFaturada(v.status));
      const caFaturamento = caVendas.reduce((s, v) => s + (Number(v.valor_total) || 0), 0);

      // Recebíveis: tudo que ainda NÃO foi recebido. A receber = vencimento de hoje em diante, sem limite de data;
      // Em atraso = vencimento antes de hoje.
      const hojeStr = diaISO(new Date());
      const abertas = (caCobrancasRes.data ?? [])
        .filter(c => !c.tipo || ["receita", "income"].includes(c.tipo))
        .filter(c => {
          const st = String(c.status ?? "").toUpperCase();
          return !c.pago_em && !STATUS_RECEBIDO.includes(st) && !STATUS_CANCELADO.includes(st) && !!c.vencimento;
        })
        .map(c => ({ aberto: Math.max(0, (Number(c.valor) || 0) - (Number(c.valor_pago) || 0)), venc: String(c.vencimento).slice(0, 10) }))
        .filter(c => c.aberto > 0);
      const aReceber = abertas.filter(c => c.venc >= hojeStr);
      const atrasadas = abertas.filter(c => c.venc < hojeStr);
      const caReceber = aReceber.reduce((s, c) => s + c.aberto, 0);
      const caAtraso = atrasadas.reduce((s, c) => s + c.aberto, 0);

      // Mesma regra da página Contratos (aceita ACTIVE/active/ATIVO/ativo...)
      const caContratos = (caContratosRes.data ?? []).filter(c => ["ACTIVE", "ATIVO"].includes(String(c.status ?? "").trim().toUpperCase())).length;

      const metaContratosValor = metaContratosRes.data?.meta_valor
        ? Number(metaContratosRes.data.meta_valor)
        : 20; // padrão 20 se não configurado

      const caDespesas = (caDespesasRes.data ?? []).filter(d => !STATUS_CANCELADO.includes(String(d.status ?? "").toUpperCase()));
      const caCustos = caDespesas.reduce((s, d) => s + (Number(d.valor) || 0), 0);

      setDados({
        totalClientes,
        clientesAtivos,
        clientesInativos,
        clientesProspects,
        clientesReativadosPorAtividade,
        fechados6m,
        clientesNaLogistica,
        clientesAtivosSemServico,
        clientesParaRenovar,
        leadsPorEtapa,
        leadsAbertos,
        totalLeads: leadsAbertos,
        maturacaoMediaDias,
        totalFuncionarios,
        funcionariosAtivos,
        atendimentosEmAndamento,
        atendimentosProgramados,
        pedidosEmExecucao,
        materiaisPendentes,
        valorMateriais,
        caFaturamento,
        caReceber,
        caAtraso,
        caVendasQtd: caVendas.length,
        caReceberQtd: aReceber.length,
        caAtrasoQtd: atrasadas.length,
        caContratos,
        metaContratos: metaContratosValor,
        caCustos,
      });
      setUltimaAtualizacao(new Date());
    } catch (err: any) {
      setErro(err.message ?? "Erro ao carregar dados");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    carregarDados();
    const interval = setInterval(carregarDados, 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, []);

  // ── Mapeamento etapas
  const ETAPAS_INFO: Record<string, { label: string; color: string }> = {
    prospecto:  { label: "Prospecto",   color: "#9ca3af" },
    contato:    { label: "Em Contato",  color: "#60a5fa" },
    proposta:   { label: "Proposta",    color: "#a78bfa" },
    negociacao: { label: "Negociação",  color: "#fb923c" },
  };
  const ETAPA_ORDER = ["prospecto", "contato", "proposta", "negociacao"];

  return (
    <div className="mx-auto max-w-7xl space-y-5 p-4 sm:space-y-7 sm:p-5">
      {/* ── Cabeçalho ── */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-900 sm:text-2xl">
            {saudacao}, {usuario?.nome?.split(" ")[0] ?? ""}! 👋
          </h1>
          <p className="mt-0.5 text-sm text-gray-500">
            {agora.toLocaleDateString("pt-BR", celularCab ? { weekday: "short", day: "numeric", month: "short" } : { weekday: "long", year: "numeric", month: "long", day: "numeric" })}
          </p>
          {ultimaAtualizacao && (
            <p className="mt-0.5 text-xs text-gray-400">
              Atualizado às {ultimaAtualizacao.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
            </p>
          )}
        </div>
        <button onClick={carregarDados} disabled={loading}
          className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-600 hover:bg-gray-50 disabled:opacity-50">
          <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
          <span className="max-sm:hidden">Atualizar</span>
        </button>
      </div>

      {/* ── Erro ── */}
      {erro && (
        <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 flex-shrink-0" />
          {erro}
        </div>
      )}

      {/* ── Seletor de visão (administrador) ── */}
      {eAdmin && (
        <div className="-mt-2 flex flex-wrap gap-1.5">
          {(Object.keys(VISOES) as Visao[]).map(v => (
            <button key={v} onClick={() => trocarVisao(v)} className={cn("rounded-full px-3 py-1.5 text-xs font-semibold", v === visao ? "bg-gray-900 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200")}>{VISOES[v].label}</button>
          ))}
        </div>
      )}
      {!eAdmin && <p className="-mt-3 text-xs font-semibold uppercase tracking-wide text-gray-400">Painel · {VISOES[visao].label} — {VISOES[visao].descricao}</p>}

      {/* ── Ranking: top 3 do trimestre ── */}
      <RankingTop3 />

      {/* ── IA: o que você vem fazendo × indicadores × objetivos ── */}
      {usuario && (
        <PainelIA usuarioId={usuario.id} nome={usuario.nome} perfil={usuario.perfil} visao={visao} pronto={!!dados && !loading}
          atividade={atividade} metricas={metricasDaVisao(visao, dados)} />
      )}

      {/* ── Seção: Clientes na Base ── */}
      <section hidden={!ver("clientes")}>
        <div className="flex items-center justify-between mb-3">
          <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-gray-400">
            <Building2 className="h-3.5 w-3.5" />
            Clientes na Base
          </h2>
          <Link to="/painel/clientes" className="text-xs text-blue-500 hover:underline flex items-center gap-1">
            Ver todos <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
        <ClientesIndicadores loading={loading} d={dados} />
      </section>

      {/* ── Seção: CRM ── */}
      <section hidden={!ver("crm")}>
        <div className="flex items-center justify-between mb-3">
          <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-gray-400">
            <ClipboardList className="h-3.5 w-3.5" />
            CRM — Leads & Pipeline
          </h2>
          <Link to="/painel/crm" className="text-xs text-blue-500 hover:underline flex items-center gap-1">
            Abrir CRM <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Funil por etapa */}
          <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-gray-700">Distribuição do Funil</h3>
              {!loading && dados && (
                <span className="text-xs text-gray-400">{dados.leadsAbertos} leads em aberto</span>
              )}
            </div>
            {loading ? (
              <div className="h-28 flex items-center justify-center">
                <Loader2 className="h-5 w-5 animate-spin text-gray-300" />
              </div>
            ) : dados ? (
              <div className="space-y-2.5">
                {ETAPA_ORDER.map(e => {
                  const info = ETAPAS_INFO[e];
                  const qtd = dados.leadsPorEtapa[e] ?? 0;
                  const max = Math.max(...ETAPA_ORDER.map(k => dados.leadsPorEtapa[k] ?? 0), 1);
                  return (
                    <div key={e} className="flex items-center gap-3">
                      <span className="w-20 shrink-0 text-xs text-gray-600">{info.label}</span>
                      <div className="flex-1 h-6 rounded-lg bg-gray-100 overflow-hidden">
                        <div
                          className="h-full rounded-lg transition-all duration-500 flex items-center px-2"
                          style={{ width: `${Math.max((qtd / max) * 100, qtd > 0 ? 8 : 0)}%`, backgroundColor: info.color }}
                        >
                          {qtd > 0 && <span className="text-[10px] font-bold text-white">{qtd}</span>}
                        </div>
                      </div>
                      <span className="w-6 shrink-0 text-right text-xs font-semibold text-gray-700">{qtd}</span>
                    </div>
                  );
                })}
              </div>
            ) : null}
          </div>

          {/* Maturação + KPIs leads */}
          <div className="space-y-3">
            <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
              <div className="flex items-start gap-3">
                <div className="rounded-lg p-2.5 bg-purple-50 text-purple-600 flex-shrink-0">
                  <Clock className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Tempo de Maturação</p>
                  {loading ? (
                    <div className="mt-1.5 h-7 w-24 rounded bg-gray-100 animate-pulse" />
                  ) : (
                    <p className="mt-1 text-2xl font-bold text-gray-900">
                      {dados?.maturacaoMediaDias != null
                        ? fmtDias(dados.maturacaoMediaDias)
                        : "—"}
                    </p>
                  )}
                  <p className="mt-0.5 text-xs text-gray-400">Média entre criação e fechamento do lead</p>
                </div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <KPICard
                titulo="Leads Abertas"
                valor={dados?.leadsAbertos ?? "—"}
                icon={Briefcase}
                cor="bg-orange-50 text-orange-600"
                loading={loading}
              />
              <KPICard
                titulo="Em Negociação"
                valor={dados?.leadsPorEtapa?.["negociacao"] ?? 0}
                subtitulo="Mais próximos do fechamento"
                icon={TrendingUp}
                cor="bg-amber-50 text-amber-600"
                loading={loading}
              />
            </div>
          </div>
        </div>
      </section>

      {/* ── Seção: Operacional ── */}
      <section hidden={!ver("operacional")}>
        <h2 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-gray-400">
          <Activity className="h-3.5 w-3.5" />
          Operacional
        </h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <CardTempoAtendimento />
          <KPICard
            titulo="Funcionários"
            valor={dados?.totalFuncionarios ?? "—"}
            subtitulo={dados ? `${dados.funcionariosAtivos} ativos` : undefined}
            icon={Users}
            cor="bg-slate-50 text-slate-600"
            loading={loading}
          />
          <KPICard
            titulo="Em Atendimento"
            valor={dados?.atendimentosEmAndamento ?? "—"}
            subtitulo={dados ? `Pedidos abertos na Logística · ${dados.pedidosEmExecucao} em execução` : ""}
            icon={Wrench}
            cor="bg-emerald-50 text-emerald-600"
            loading={loading}
          />
          <KPICard
            titulo="Programados"
            valor={dados?.atendimentosProgramados ?? "—"}
            subtitulo="Próximos agendados"
            icon={Activity}
            cor="bg-blue-50 text-blue-600"
            loading={loading}
          />
          {/* Contratos com meta */}
          <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between">
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Contratos CA</p>
                {loading ? (
                  <div className="mt-1.5 h-7 w-16 rounded bg-gray-100 animate-pulse" />
                ) : (
                  <p className="mt-1 text-2xl font-bold text-gray-900">{dados?.caContratos ?? "—"}</p>
                )}
                <p className="mt-0.5 text-xs text-gray-400">
                  meta: <span className="font-semibold text-gray-600">{dados?.metaContratos ?? "—"}</span>
                  {dados && dados.caContratos < dados.metaContratos && (
                    <span className="text-orange-500 ml-1">· faltam {dados.metaContratos - dados.caContratos}</span>
                  )}
                  {dados && dados.caContratos >= dados.metaContratos && (
                    <span className="text-green-600 ml-1">· ✓ atingida</span>
                  )}
                </p>
              </div>
              <div className="rounded-lg p-2.5 bg-cyan-50 text-cyan-600 ml-3 flex-shrink-0">
                <Target className="h-4 w-4" />
              </div>
            </div>
            {/* Barra de progresso */}
            {!loading && dados && (
              <div className="mt-2.5 h-1.5 rounded-full bg-gray-100 overflow-hidden">
                <div
                  className={cn("h-full rounded-full transition-all duration-700",
                    dados.caContratos >= dados.metaContratos ? "bg-green-500" : "bg-cyan-500"
                  )}
                  style={{ width: `${Math.min((dados.caContratos / dados.metaContratos) * 100, 100)}%` }}
                />
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ── Seção: Financeiro ── */}
      <section hidden={!ver("financeiro")}>
        <div className="flex items-center justify-between mb-3">
          <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-gray-400">
            <DollarSign className="h-3.5 w-3.5" />
            Financeiro — Conta Azul
          </h2>
          <Link to="/painel/financeiro" className="text-xs text-blue-500 hover:underline flex items-center gap-1">
            Ver financeiro <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
        {(() => {
          const base = dados?.caFaturamento ?? 0;
          const pct = (v: number) => base > 0 ? `${((v / base) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% do faturamento` : "—";
          return (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <KPICard titulo="Faturamento do Mês" valor={dados ? fmt$(dados.caFaturamento) : "—"}
                  subtitulo={dados ? `${dados.caVendasQtd} venda${dados.caVendasQtd !== 1 ? "s" : ""} faturada${dados.caVendasQtd !== 1 ? "s" : ""} · ${agora.toLocaleString("pt-BR", { month: "long" })}` : ""}
                  percentual={dados && base > 0 ? "100% · base" : undefined} icon={TrendingUp} cor="bg-green-50 text-green-600" loading={loading} destaque />
                <KPICard titulo="A Receber" valor={dados ? fmt$(dados.caReceber) : "—"}
                  subtitulo={dados ? `${dados.caReceberQtd} lançamento${dados.caReceberQtd !== 1 ? "s" : ""} · de hoje em diante` : ""}
                  percentual={dados ? pct(dados.caReceber) : undefined} icon={DollarSign} cor="bg-amber-50 text-amber-600" loading={loading} />
                <KPICard titulo="Recebimentos em Atraso" valor={dados ? fmt$(dados.caAtraso) : "—"}
                  subtitulo={dados ? `${dados.caAtrasoQtd} lançamento${dados.caAtrasoQtd !== 1 ? "s" : ""} vencido${dados.caAtrasoQtd !== 1 ? "s" : ""}` : ""}
                  percentual={dados ? pct(dados.caAtraso) : undefined} icon={AlertTriangle} cor="bg-red-50 text-red-600" loading={loading} />
              </div>
              <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-3">
                <KPICard titulo="Custos do Mês" valor={dados ? fmt$(dados.caCustos) : "—"} subtitulo="Contas a pagar com vencimento no mês"
                  percentual={dados ? pct(dados.caCustos) : undefined} icon={Package} cor="bg-red-50 text-red-600" loading={loading} />
                {dados && !loading && (
                  <div className="min-w-0 rounded-xl border border-gray-200 bg-white p-4 shadow-sm lg:col-span-2">
                    <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-gray-500">Financeiro em proporção ao faturamento</p>
                    <BarrasFinanceiro base={base} itens={[
                      { label: "Faturamento", valor: dados.caFaturamento, cor: "#22c55e" },
                      { label: "A receber", valor: dados.caReceber, cor: "#fbbf24" },
                      { label: "Em atraso", valor: dados.caAtraso, cor: "#ef4444" },
                      { label: "Custos", valor: dados.caCustos, cor: "#f97316" },
                    ]} />
                  </div>
                )}
              </div>
            </>
          );
        })()}
        {dados && dados.caFaturamento === 0 && dados.caReceber === 0 && !loading && (
          <p className="mt-2 text-xs text-gray-400">
            💡 Nenhum dado do Conta Azul ainda. Sincronize em{" "}
            <Link to="/painel/financeiro" className="text-blue-500 underline">Financeiro → Conta Azul</Link>.
          </p>
        )}
      </section>

      {/* ── Seção: Compras ── */}
      <section hidden={!ver("compras")}>
        <div className="flex items-center justify-between mb-3">
          <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-gray-400">
            <ShoppingCart className="h-3.5 w-3.5" />
            Compras — Materiais Pendentes
          </h2>
          <Link to="/painel/logistica" className="text-xs text-blue-500 hover:underline flex items-center gap-1">
            Ver logística <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <KPICard
            titulo="Itens a Comprar"
            valor={dados?.materiaisPendentes ?? "—"}
            subtitulo='Status "Pendente" em materiais'
            icon={Package}
            cor="bg-rose-50 text-rose-600"
            loading={loading}
          />
          <KPICard
            titulo="Valor Estimado"
            valor={dados ? (dados.valorMateriais > 0 ? fmt$(dados.valorMateriais) : "Sem valor") : "—"}
            subtitulo="Total dos itens solicitados"
            icon={ShoppingCart}
            cor="bg-rose-50 text-rose-600"
            loading={loading}
          />
        </div>
      </section>

      {/* ── Visão Geral (Donut) ── */}
      <section hidden={!ver("geral")}>
        <h2 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-gray-400">
          <TrendingUp className="h-3.5 w-3.5" />
          Visão Geral
        </h2>
        {loading ? (
          <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm flex items-center justify-center h-40">
            <Loader2 className="h-6 w-6 animate-spin text-gray-300" />
          </div>
        ) : dados ? (
          <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
            <div className="grid grid-cols-2 gap-6 lg:grid-cols-4">
              {/* Clientes */}
              <div className="flex flex-col items-center gap-3">
                <DonutChart
                  size={130}
                  centerLabel={String(dados.totalClientes)}
                  centerSub="clientes"
                  data={[
                    { label: "Ativos", value: dados.clientesAtivos, color: "#22c55e" },
                    { label: "Inativos", value: dados.clientesInativos, color: "#f87171" },
                  ]}
                />
                <div className="space-y-1 text-center">
                  <p className="text-xs font-semibold text-gray-700">Clientes</p>
                  {[
                    { label: "Ativos", valor: dados.clientesAtivos, cor: "#22c55e" },
                    { label: "Inativos", valor: dados.clientesInativos, cor: "#f87171" },
                  ].map(i => (
                    <div key={i.label} className="flex items-center gap-1.5 justify-center">
                      <span className="h-2 w-2 rounded-full flex-shrink-0" style={{ backgroundColor: i.cor }} />
                      <span className="text-[11px] text-gray-600">{i.label}: <strong>{i.valor}</strong></span>
                    </div>
                  ))}
                </div>
              </div>

              {/* CRM Funil */}
              <div className="flex flex-col items-center gap-3">
                <DonutChart
                  size={130}
                  centerLabel={String(dados.leadsAbertos)}
                  centerSub="leads"
                  data={ETAPA_ORDER.map(e => ({
                    label: ETAPAS_INFO[e].label,
                    value: dados.leadsPorEtapa[e] ?? 0,
                    color: ETAPAS_INFO[e].color,
                  }))}
                />
                <div className="space-y-1 text-center">
                  <p className="text-xs font-semibold text-gray-700">Pipeline CRM</p>
                  {ETAPA_ORDER.filter(e => (dados.leadsPorEtapa[e] ?? 0) > 0).map(e => (
                    <div key={e} className="flex items-center gap-1.5 justify-center">
                      <span className="h-2 w-2 rounded-full flex-shrink-0" style={{ backgroundColor: ETAPAS_INFO[e].color }} />
                      <span className="text-[11px] text-gray-600">{ETAPAS_INFO[e].label}: <strong>{dados.leadsPorEtapa[e]}</strong></span>
                    </div>
                  ))}
                  {dados.leadsAbertos === 0 && <span className="text-[11px] text-gray-400">Sem leads em aberto</span>}
                </div>
              </div>

              {/* Contratos */}
              <div className="flex flex-col items-center gap-3">
                <DonutChart
                  size={130}
                  centerLabel={String(dados.caContratos)}
                  centerSub="contratos"
                  data={[
                    { label: "Realizados", value: dados.caContratos, color: "#06b6d4" },
                    { label: "Faltam", value: Math.max(dados.metaContratos - dados.caContratos, 0), color: "#e5e7eb" },
                  ]}
                />
                <div className="space-y-1 text-center">
                  <p className="text-xs font-semibold text-gray-700">Contratos / Meta</p>
                  <div className="flex items-center gap-1.5 justify-center">
                    <span className="h-2 w-2 rounded-full bg-cyan-500" />
                    <span className="text-[11px] text-gray-600">Ativos: <strong>{dados.caContratos}</strong></span>
                  </div>
                  <div className="flex items-center gap-1.5 justify-center">
                    <span className="h-2 w-2 rounded-full bg-gray-200" />
                    <span className="text-[11px] text-gray-500">Meta: {dados.metaContratos}</span>
                  </div>
                </div>
              </div>

            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}
