import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  AlertCircle, Bot, Briefcase, Building2, Calculator, Check, CircleDashed, CircleDot, Clock, Cpu,
  Edit2, Flame, GraduationCap, Landmark, ListChecks, Loader2, Maximize2, MousePointerClick, Pause,
  Plus, Shield, UserPlus, Users, Wrench, X, ZoomIn, ZoomOut,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { DEPARTAMENTOS_BASE, FichaModal, conexoesDe, useMembros, type Membro } from "./EquipeFichas";

// ─── Tipos que a página do organograma entrega ────────────────────────────────
export interface MapaCargo {
  id: string; titulo: string; cbo: string | null; cbo_descricao: string | null;
  nivel: keyof typeof NIVEL; departamento: string | null; vagas_total: number;
  sindicato_nome: string | null; convencao_coletiva: string | null; data_validade_cct: string | null;
  piso_salarial: number | null; salario_estimado: number | null; vale_transporte: boolean;
  vale_refeicao_valor: number | null; observacoes: string | null; ativo: boolean;
}
export interface MapaFunc { id: string; cargo_id: string; data_fim: string | null; usuario?: { nome: string } | null }
export interface MapaRec {
  titulo: string; cbo: string; cbo_descricao: string; nivel: keyof typeof NIVEL; departamento: string;
  piso_salarial: number; vale_transporte: boolean; vale_refeicao_valor: number; sindicato_nome: string;
  observacoes: string; emoji: string; destaque: boolean;
}
interface Tarefa { id: string; texto: string; grupo: "contratacao" | "entrega" | "agente" | "extra"; feito: boolean }
interface LinhaPlano { cargo_id: string; titulo: string; habilitada: boolean; tarefas: Tarefa[] }

interface Props {
  cargos: MapaCargo[];
  funcionarios: MapaFunc[];
  recomendacoes: MapaRec[];
  onCalculadora: (c: MapaCargo) => void;
  onEditar: (c: MapaCargo) => void;
  onAlocar: (c: MapaCargo) => void;
  onCriarRecomendada: (r: MapaRec) => void;
  onRecarregar: () => void;
}

// ─── Constantes visuais ───────────────────────────────────────────────────────
const NIVEL = {
  diretoria:    { label: "Diretoria",   ordem: 1, Icon: Shield },
  gerencia:     { label: "Gerência",    ordem: 2, Icon: Briefcase },
  coordenacao:  { label: "Coordenação", ordem: 3, Icon: Users },
  operacional:  { label: "Operacional", ordem: 4, Icon: Wrench },
  estagio:      { label: "Estágio",     ordem: 5, Icon: GraduationCap },
  terceirizado: { label: "Terceirizado",ordem: 6, Icon: Building2 },
} as const;

type Status = "ocupada" | "parcial" | "aberta" | "atencao" | "habilitada" | "planejada" | "ativo" | "planejado" | "pausado";
const ST: Record<Status, { label: string; cor: string; Icon: LucideIcon }> = {
  ocupada:    { label: "Ocupada",    cor: "#34d399", Icon: Check },
  parcial:    { label: "Parcial",    cor: "#fbbf24", Icon: CircleDot },
  aberta:     { label: "Aberta",     cor: "#f87171", Icon: X },
  atencao:    { label: "Atenção",    cor: "#fb923c", Icon: AlertCircle },
  habilitada: { label: "Habilitada", cor: "#22d3ee", Icon: Plus },
  planejada:  { label: "Sugerida",   cor: "#8fb4d9", Icon: CircleDashed },
  ativo:      { label: "Ativo",      cor: "#34d399", Icon: Check },
  planejado:  { label: "Planejado",  cor: "#a78bfa", Icon: Clock },
  pausado:    { label: "Pausado",    cor: "#94a3b8", Icon: Pause },
};

const NW = 176, NH = 92, DH = 74, GAPX = 40, GAPY = 34;
const ROOT_W = 250, ROOT_H = 84, AGW = 116, AGH = 84, AG_GAP = 10, MARGIN = 70;
const COR_AGENTE = "#a78bfa", COR_BOT = "#2dd4bf", COR_ARVORE = "#3b82b8";

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const fmt = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2 });

function iconeDept(nome: string): LucideIcon {
  const n = norm(nome);
  if (n.includes("tecn")) return Wrench;
  if (n.includes("comerc")) return Briefcase;
  if (n.includes("oper")) return ListChecks;
  if (n.includes("admin")) return Landmark;
  if (n.includes("diret")) return Shield;
  return Building2;
}

// ─── Geometria ────────────────────────────────────────────────────────────────
type Pt = [number, number];
function arredondado(pts: Pt[], r = 10): string {
  if (pts.length < 2) return "";
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i - 1], [cx, cy] = pts[i], [nx, ny] = pts[i + 1];
    const l1 = Math.hypot(cx - px, cy - py), l2 = Math.hypot(nx - cx, ny - cy);
    const rr = Math.min(r, l1 / 2, l2 / 2);
    if (rr <= 0.5) { d += ` L${cx},${cy}`; continue; }
    const ax = cx - ((cx - px) / l1) * rr, ay = cy - ((cy - py) / l1) * rr;
    const bx = cx + ((nx - cx) / l2) * rr, by = cy + ((ny - cy) / l2) * rr;
    d += ` L${ax},${ay} Q${cx},${cy} ${bx},${by}`;
  }
  const u = pts[pts.length - 1];
  return d + ` L${u[0]},${u[1]}`;
}

// ─── Modelo do desenho ────────────────────────────────────────────────────────
interface No {
  id: string; tipo: "raiz" | "dept" | "cargo" | "rec" | "agente" | "bot";
  titulo: string; sub: string; x: number; y: number; w: number; h: number; status: Status;
  cargo?: MapaCargo; rec?: MapaRec; membro?: Membro; dept?: string;
  vagasTotal?: number; ocupantes?: string[];
}
interface Aresta {
  id: string; de: string; para: string; tipo: "arvore" | "conexao"; d: string; cor: string;
  agente?: string; agenteTipo?: "agente" | "bot"; planejado?: boolean; entrega?: string; ponta?: Pt;
}
interface Desenho { nos: No[]; arestas: Aresta[]; W: number; H: number; legendas: { x: number; y: number; texto: string }[] }

function montar(
  cargos: MapaCargo[], funcs: MapaFunc[], recs: MapaRec[], membros: Membro[], plano: Map<string, LinhaPlano>,
): Desenho {
  const ativos = cargos.filter(c => c.ativo);
  const recsFalt = recs.filter(r => !cargos.some(c => (c.cbo && c.cbo === r.cbo) || norm(c.titulo) === norm(r.titulo)));
  const equipe = membros.filter(m => m.tipo !== "pessoa").sort((a, b) => a.ordem - b.ordem);
  const pessoas = membros.filter(m => m.tipo === "pessoa");

  // departamentos
  const deptNomes = new Map<string, string>();
  const addDept = (n?: string | null) => { const nome = (n && n.trim()) || "Geral"; const k = norm(nome); if (!deptNomes.has(k)) deptNomes.set(k, nome); return k; };
  ativos.forEach(c => addDept(c.departamento));
  recsFalt.forEach(r => addDept(r.departamento));
  equipe.forEach(m => conexoesDe(m).forEach(c => c.alvo.split("|").forEach(p => { if (p.startsWith("dept:")) addDept(p.slice(5)); })));
  const base = DEPARTAMENTOS_BASE.map(norm);
  const ordemDept = [...deptNomes.keys()].sort((a, b) => {
    const ia = base.indexOf(a), ib = base.indexOf(b);
    if (ia >= 0 && ib >= 0) return ia - ib; if (ia >= 0) return -1; if (ib >= 0) return 1; return a.localeCompare(b);
  });

  type Item = { tipo: "cargo"; c: MapaCargo } | { tipo: "rec"; r: MapaRec };
  const itens = new Map<string, Item[]>(ordemDept.map(k => [k, []]));
  ativos.forEach(c => itens.get(addDept(c.departamento))!.push({ tipo: "cargo", c }));
  recsFalt.forEach(r => itens.get(addDept(r.departamento))!.push({ tipo: "rec", r }));
  const ordNivel = (i: Item) => NIVEL[i.tipo === "cargo" ? i.c.nivel : i.r.nivel].ordem;
  const tit = (i: Item) => (i.tipo === "cargo" ? i.c.titulo : i.r.titulo);
  itens.forEach(l => l.sort((a, b) => ordNivel(a) - ordNivel(b) || (a.tipo === b.tipo ? 0 : a.tipo === "cargo" ? -1 : 1) || tit(a).localeCompare(tit(b))));

  // tamanhos
  const nDept = Math.max(1, ordemDept.length);
  const deptsW = nDept * NW + (nDept - 1) * GAPX;
  const agentes = equipe.filter(m => m.tipo === "agente");
  const bots = equipe.filter(m => m.tipo === "bot");
  const nAg = equipe.length;
  const laneW = nAg > 0 ? nAg * AGW + (nAg - 1) * AG_GAP + (agentes.length && bots.length ? 24 : 0) : 0;
  const contentW = Math.max(deptsW, laneW, ROOT_W);
  const W = contentW + 2 * MARGIN;
  const deptX0 = MARGIN + (contentW - deptsW) / 2;

  const rootY = 24, deptY = rootY + ROOT_H + 56, busY = rootY + ROOT_H + 28;
  const nos: No[] = [];
  const arestas: Aresta[] = [];

  const raiz: No = {
    id: "raiz", tipo: "raiz", titulo: "PORTIBRAS",
    sub: pessoas.length ? pessoas.map(p => p.nome.split(" ")[0]).join(" · ") : "Direção",
    x: W / 2 - ROOT_W / 2, y: rootY, w: ROOT_W, h: ROOT_H, status: "ativo",
  };
  nos.push(raiz);

  const deptNos = new Map<string, No>();
  const cargoNos: No[] = [];
  let maxBottom = deptY + DH;

  ordemDept.forEach((k, i) => {
    const x = deptX0 + i * (NW + GAPX);
    const lista = itens.get(k)!;
    let totalVagas = 0, ocup = 0, abertas = 0;
    lista.forEach(it => {
      if (it.tipo === "cargo") {
        const o = funcs.filter(f => f.cargo_id === it.c.id && !f.data_fim).length;
        totalVagas += Math.max(1, it.c.vagas_total); ocup += Math.min(o, Math.max(1, it.c.vagas_total));
        abertas += Math.max(0, Math.max(1, it.c.vagas_total) - o);
      } else { totalVagas += 1; abertas += 1; }
    });
    const d: No = {
      id: `dept:${k}`, tipo: "dept", titulo: deptNomes.get(k)!, dept: deptNomes.get(k)!,
      sub: lista.length ? `${lista.length} cargo${lista.length !== 1 ? "s" : ""} · ${ocup}/${totalVagas} vagas` : "sem cargos ainda",
      x, y: deptY, w: NW, h: DH, status: abertas === 0 ? "ocupada" : ocup > 0 ? "parcial" : "aberta",
    };
    nos.push(d); deptNos.set(k, d);
    arestas.push({
      id: `t:raiz>${d.id}`, de: "raiz", para: d.id, tipo: "arvore", cor: COR_ARVORE,
      d: arredondado([[W / 2, rootY + ROOT_H], [W / 2, busY], [x + NW / 2, busY], [x + NW / 2, deptY]], 12),
    });
    let anterior = d;
    lista.forEach((it, idx) => {
      const y = deptY + DH + GAPY + idx * (NH + GAPY);
      let no: No;
      if (it.tipo === "cargo") {
        const c = it.c;
        const oc = funcs.filter(f => f.cargo_id === c.id && !f.data_fim);
        const total = Math.max(1, c.vagas_total);
        const hab = plano.get(c.id)?.habilitada;
        const cctVenc = !!c.data_validade_cct && new Date(c.data_validade_cct) < new Date();
        let status: Status = oc.length >= total ? "ocupada" : oc.length > 0 ? "parcial" : "aberta";
        if (cctVenc) status = "atencao";
        if (hab) status = "habilitada";
        no = {
          id: `cargo:${c.id}`, tipo: "cargo", titulo: c.titulo, dept: d.titulo,
          sub: `${NIVEL[c.nivel].label}${c.piso_salarial ? ` · ${fmt(c.piso_salarial).replace(",00", "")}` : ""}`,
          x, y, w: NW, h: NH, status, cargo: c, vagasTotal: total, ocupantes: oc.map(f => f.usuario?.nome ?? "?"),
        };
      } else {
        const r = it.r;
        no = {
          id: `rec:${r.cbo || norm(r.titulo)}`, tipo: "rec", titulo: r.titulo, dept: d.titulo,
          sub: `${NIVEL[r.nivel].label} · ${fmt(r.piso_salarial).replace(",00", "")}`,
          x, y, w: NW, h: NH, status: "planejada", rec: r, vagasTotal: 1, ocupantes: [],
        };
      }
      nos.push(no); cargoNos.push(no);
      arestas.push({ id: `t:${anterior.id}>${no.id}`, de: anterior.id, para: no.id, tipo: "arvore", cor: COR_ARVORE, d: `M${x + NW / 2},${anterior.y + anterior.h} L${x + NW / 2},${y}` });
      anterior = no;
      maxBottom = Math.max(maxBottom, y + NH);
    });
  });

  // resolver destino de cada conexão
  const achar = (alvo: string): No | undefined => {
    for (const p of alvo.split("|")) {
      if (p === "raiz") return raiz;
      if (p.startsWith("dept:")) { const n = deptNos.get(norm(p.slice(5))); if (n) return n; }
      if (p.startsWith("cargo:")) {
        const q = norm(p.slice(6));
        const hit = cargoNos.find(n => n.tipo === "cargo" && norm(n.titulo).includes(q)) ?? cargoNos.find(n => n.tipo === "rec" && norm(n.titulo).includes(q));
        if (hit) return hit;
      }
    }
    return undefined;
  };
  const ligacoes = equipe.map(m => ({
    m, alvos: conexoesDe(m).map(c => ({ no: achar(c.alvo), entrega: c.entrega })).filter((x): x is { no: No; entrega: string } => !!x.no),
  }));
  const totalArestas = ligacoes.reduce((s, l) => s + l.alvos.length, 0);

  const laneY = maxBottom + 56 + totalArestas * 5 + 30;
  const mediaX = (l: (typeof ligacoes)[number]) => l.alvos.length ? l.alvos.reduce((s, a) => s + a.no.x + a.no.w / 2, 0) / l.alvos.length : W / 2;
  const ordAg = ligacoes.filter(l => l.m.tipo === "agente").sort((a, b) => mediaX(a) - mediaX(b));
  const ordBot = ligacoes.filter(l => l.m.tipo === "bot").sort((a, b) => mediaX(a) - mediaX(b));
  const laneX0 = MARGIN + (contentW - laneW) / 2;
  const legendas: Desenho["legendas"] = [];

  let cursor = laneX0, edgeIdx = 0;
  const colocar = (grupo: typeof ligacoes, titulo: string) => {
    if (!grupo.length) return;
    legendas.push({ x: cursor, y: laneY + AGH + 14, texto: titulo });
    grupo.forEach(l => {
      const m = l.m;
      const st: Status = m.situacao === "ativo" ? "ativo" : m.situacao === "planejado" ? "planejado" : "pausado";
      const ag: No = { id: `m:${m.id || m.nome}`, tipo: m.tipo as "agente" | "bot", titulo: m.nome, sub: m.tipo === "agente" ? "Agente de IA" : "Bot", x: cursor, y: laneY, w: AGW, h: AGH, status: st, membro: m };
      nos.push(ag);
      l.alvos.forEach((a, k) => {
        const T = a.no;
        const n = l.alvos.length;
        const sx = ag.x + AGW / 2 + (k - (n - 1) / 2) * 10;
        const chY = maxBottom + 30 + edgeIdx * 5;
        const jit = ((edgeIdx % 5) - 2);
        let pts: Pt[];
        let ponta: Pt;
        if (T.tipo === "raiz") {
          const esq = sx < W / 2;
          const gx = esq ? MARGIN / 2 + jit * 3 : W - MARGIN / 2 + jit * 3;
          const ty = T.y + T.h / 2 + jit * 4;
          const ex = esq ? T.x : T.x + T.w;
          pts = [[sx, laneY], [sx, chY], [gx, chY], [gx, ty], [ex, ty]]; ponta = [ex, ty];
        } else {
          const esq = sx < T.x + T.w / 2;
          const gx = (esq ? T.x - GAPX / 2 : T.x + T.w + GAPX / 2) + jit * 3;
          const ty = Math.min(T.y + T.h - 14, Math.max(T.y + 14, T.y + T.h / 2 + jit * 4));
          const ex = esq ? T.x : T.x + T.w;
          pts = [[sx, laneY], [sx, chY], [gx, chY], [gx, ty], [ex, ty]]; ponta = [ex, ty];
        }
        arestas.push({
          id: `c:${ag.id}>${T.id}:${k}`, de: ag.id, para: T.id, tipo: "conexao", d: arredondado(pts, 10),
          cor: m.tipo === "agente" ? COR_AGENTE : COR_BOT, agente: m.nome, agenteTipo: m.tipo as "agente" | "bot",
          planejado: m.situacao !== "ativo", entrega: a.entrega, ponta,
        });
        edgeIdx++;
      });
      cursor += AGW + AG_GAP;
    });
    cursor += 24;
  };
  colocar(ordAg, "AGENTES DE IA");
  colocar(ordBot, "BOTS AUTOMÁTICOS");

  const H = (nAg > 0 ? laneY + AGH + 48 : maxBottom + 50);
  return { nos, arestas, W, H, legendas };
}

// ─── Tarefas geradas ao habilitar uma vaga ────────────────────────────────────
const ENTREGAS_DEPT: Record<string, string[]> = {
  tecn: [
    "Executar os atendimentos agendados dentro do tempo-padrão (dobradiça 21 min, fechadura 24 min, porta corta-fogo 66 min)",
    "Registrar antes e depois (fotos e horários) no AppSheet em todo atendimento",
    "Avisar o coordenador no mesmo dia quando houver porta inviável (condenação da estrutura)",
  ],
  comerc: [
    "Responder todo lead novo em até 1 dia útil",
    "Contatar toda renovação vencida (cards vermelhos) na semana",
    "Atualizar a etapa do card no CRM depois de cada contato",
  ],
  oper: [
    "Montar a agenda dos técnicos e a rota do dia",
    "Aprovar o plano de compras e prazo gerado pelo Agente de Logística",
    "Conferir se a compra de material saiu no dia seguinte ao sinal",
  ],
  admin: [
    "Emitir notas e boletos no Conta Azul no prazo",
    "Conferir a sincronização diária (vendas, cobranças e contas a pagar)",
    "Manter cadastro e CNPJ dos clientes corretos",
  ],
  diret: [
    "Aprovar planos e compras propostos pelos agentes",
    "Revisar o relatório semanal dos agentes toda segunda",
  ],
};

function gerarTarefas(p: { titulo: string; dept: string; aberta: boolean; agentes: { nome: string; entrega: string }[]; existente?: Tarefa[] }): Tarefa[] {
  const out: Tarefa[] = [];
  const t = Date.now();
  let i = 0;
  const add = (grupo: Tarefa["grupo"], texto: string) => out.push({ id: `${t}-${i++}`, grupo, texto, feito: false });
  if (p.aberta) {
    add("contratacao", "Definir salário e custo total na Calculadora salarial");
    add("contratacao", "Conferir piso e convenção coletiva do sindicato");
    add("contratacao", "Publicar a vaga e pedir indicações");
    add("contratacao", "Triar currículos e entrevistar pelo menos 3 candidatos");
    add("contratacao", "Exame admissional e registro em carteira (combinar com o contador)");
    add("contratacao", "Integração: EPIs, treinamentos de segurança e acesso ao painel e ao AppSheet");
    add("contratacao", "Alocar o colaborador neste cargo no organograma");
  }
  const k = norm(p.dept);
  const chave = Object.keys(ENTREGAS_DEPT).find(x => k.includes(x));
  (chave ? ENTREGAS_DEPT[chave] : ["Definir a missão e 3 indicadores deste cargo na Gestão de Equipe"]).forEach(e => add("entrega", e));
  p.agentes.forEach(a => add("agente", `Passar a usar o que ${a.nome} entrega: ${a.entrega}`));
  // preserva o que já estava marcado e as tarefas extras
  if (p.existente?.length) {
    const feitos = new Set(p.existente.filter(x => x.feito).map(x => x.texto));
    out.forEach(o => { if (feitos.has(o.texto)) o.feito = true; });
    p.existente.filter(x => x.grupo === "extra").forEach(x => out.push(x));
  }
  return out;
}

const GRUPOS: Record<Tarefa["grupo"], string> = {
  contratacao: "Para preencher a vaga",
  entrega: "O que este cargo precisa entregar",
  agente: "Rotina com agentes e bots",
  extra: "Minhas tarefas",
};

// ─── Componente principal ─────────────────────────────────────────────────────
export function MapaOrganograma({ cargos, funcionarios, recomendacoes, onCalculadora, onEditar, onAlocar, onCriarRecomendada, onRecarregar }: Props) {
  const { membros, recarregar: recarregarMembros } = useMembros();
  const [plano, setPlano] = useState<Map<string, LinhaPlano>>(new Map());
  const [planoErro, setPlanoErro] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [foco, setFoco] = useState<string | null>(null);
  const [ficha, setFicha] = useState<Membro | null>(null);
  const [hovNo, setHovNo] = useState<string | null>(null);
  const [hovEdge, setHovEdge] = useState<string | null>(null);
  const [pinEdge, setPinEdge] = useState<string | null>(null);
  const [tip, setTip] = useState<{ x: number; y: number } | null>(null);
  const [scale, setScale] = useState(0.6);
  const [autoFit, setAutoFit] = useState(true);
  const wrapRef = useRef<HTMLDivElement>(null);

  // plano de vagas (habilitadas + tarefas)
  const carregarPlano = useCallback(async () => {
    const { data, error } = await supabase.from("organograma_plano").select("*");
    if (error) { setPlanoErro(error.message); return; }
    setPlanoErro(null);
    const m = new Map<string, LinhaPlano>();
    (data ?? []).forEach((r: { cargo_id: string | null; titulo: string | null; habilitada: boolean; tarefas: Tarefa[] | null }) => {
      if (r.cargo_id) m.set(r.cargo_id, { cargo_id: r.cargo_id, titulo: r.titulo ?? "", habilitada: r.habilitada, tarefas: r.tarefas ?? [] });
    });
    setPlano(m);
  }, []);
  useEffect(() => { carregarPlano(); }, [carregarPlano]);

  const desenho = useMemo(() => montar(cargos, funcionarios, recomendacoes, membros, plano), [cargos, funcionarios, recomendacoes, membros, plano]);
  const { nos, arestas, W, H, legendas } = desenho;
  const noPorId = useMemo(() => new Map(nos.map(n => [n.id, n])), [nos]);

  // ajuste automático ao tamanho da tela
  const ajustar = useCallback(() => {
    const el = wrapRef.current; if (!el) return;
    const s = Math.min(1, Math.max(el.clientWidth < 700 ? 0.5 : 0.3, (el.clientWidth - 2) / W));
    setScale(Number(s.toFixed(3)));
  }, [W]);
  useLayoutEffect(() => {
    if (!autoFit) return;
    ajustar();
    const el = wrapRef.current; if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => ajustar());
    ro.observe(el);
    return () => ro.disconnect();
  }, [autoFit, ajustar]);
  const zoom = (f: number) => { setAutoFit(false); setScale(s => Math.min(1.4, Math.max(0.3, Number((s * f).toFixed(3))))); };

  // ── resumo para o painel ──
  const resumo = useMemo(() => {
    let totalVagas = 0, ocup = 0, atencao = 0, hab = 0, sugeridas = 0;
    nos.forEach(n => {
      if (n.tipo === "cargo" && n.cargo) {
        const t = n.vagasTotal ?? 1; totalVagas += t; ocup += Math.min(n.ocupantes?.length ?? 0, t);
        if (n.status === "atencao") atencao++;
        if (n.status === "habilitada") hab++;
      }
      if (n.tipo === "rec") sugeridas++;
    });
    const eq = nos.filter(n => n.tipo === "agente" || n.tipo === "bot");
    return { totalVagas, ocup, abertas: Math.max(0, totalVagas - ocup), atencao, hab, sugeridas, eqAtivos: eq.filter(n => n.status === "ativo").length, eqTotal: eq.length };
  }, [nos]);

  // ── seleção e habilitação ──
  const selecionaveis = nos.filter(n => n.tipo === "cargo" || n.tipo === "rec");
  const alternarSel = (id: string) => setSel(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const entregasPara = useCallback((no: No) => {
    const dept = no.dept ? `dept:${norm(no.dept)}` : "";
    return arestas.filter(a => a.tipo === "conexao" && (a.para === no.id || a.para === dept)).map(a => ({ nome: a.agente ?? "", entrega: a.entrega ?? "" }));
  }, [arestas]);

  const persistir = async (linha: LinhaPlano & { habilitada_em?: string }) => {
    const { error } = await supabase.from("organograma_plano").upsert({
      chave: `cargo:${linha.cargo_id}`, cargo_id: linha.cargo_id, titulo: linha.titulo, habilitada: linha.habilitada,
      habilitada_em: linha.habilitada ? new Date().toISOString() : null, tarefas: linha.tarefas, atualizado_em: new Date().toISOString(),
    }, { onConflict: "chave" });
    if (error) setPlanoErro(error.message);
  };

  const habilitar = async (ids: string[]) => {
    setBusy(true); setAviso(null);
    let ok = 0; const erros: string[] = [];
    const novo = new Map(plano);
    for (const id of ids) {
      const no = noPorId.get(id); if (!no) continue;
      let cargoId = no.cargo?.id;
      if (no.tipo === "rec" && no.rec) {
        const r = no.rec;
        const { data, error } = await supabase.from("cargos").insert({
          titulo: r.titulo, cbo: r.cbo, cbo_descricao: r.cbo_descricao, nivel: r.nivel, departamento: r.departamento, vagas_total: 1,
          sindicato_nome: r.sindicato_nome, piso_salarial: r.piso_salarial, salario_estimado: r.piso_salarial,
          vale_transporte: r.vale_transporte, vale_refeicao_valor: r.vale_refeicao_valor, observacoes: r.observacoes, ativo: true,
        }).select("id").single();
        if (error || !data) { erros.push(`${r.titulo}: ${error?.message ?? "não foi possível criar"}`); continue; }
        cargoId = data.id as string;
      }
      if (!cargoId) continue;
      const existente = novo.get(cargoId);
      const aberta = no.tipo === "rec" || (no.ocupantes?.length ?? 0) < (no.vagasTotal ?? 1);
      const linha: LinhaPlano = {
        cargo_id: cargoId, titulo: no.titulo, habilitada: true,
        tarefas: gerarTarefas({ titulo: no.titulo, dept: no.dept ?? "", aberta, agentes: entregasPara(no), existente: existente?.tarefas }),
      };
      novo.set(cargoId, linha);
      await persistir(linha);
      ok++;
    }
    setPlano(novo); setSel(new Set()); setBusy(false);
    if (ok) setAviso(`${ok} vaga${ok !== 1 ? "s" : ""} habilitada${ok !== 1 ? "s" : ""}. As tarefas estão no mapa de ações, logo abaixo.`);
    if (erros.length) setAviso(a => `${a ? a + " " : ""}Não deu para criar: ${erros.join("; ")}`);
    onRecarregar();
  };

  const desabilitar = async (ids: string[]) => {
    setBusy(true);
    const novo = new Map(plano);
    for (const id of ids) {
      const cargoId = noPorId.get(id)?.cargo?.id; if (!cargoId) continue;
      const atual = novo.get(cargoId); if (!atual) continue;
      const linha = { ...atual, habilitada: false };
      novo.set(cargoId, linha); await persistir(linha);
    }
    setPlano(novo); setSel(new Set()); setBusy(false);
  };

  const salvarTarefas = async (cargoId: string, tarefas: Tarefa[]) => {
    const atual = plano.get(cargoId); if (!atual) return;
    const linha = { ...atual, tarefas };
    setPlano(new Map(plano).set(cargoId, linha));
    const { error } = await supabase.from("organograma_plano").update({ tarefas, atualizado_em: new Date().toISOString() }).eq("chave", `cargo:${cargoId}`);
    if (error) setPlanoErro(error.message);
  };

  // ── destaque ──
  const arestaAtiva = hovEdge ?? pinEdge;
  const relacionadoAoNo = (a: Aresta) => hovNo !== null && (a.de === hovNo || a.para === hovNo);
  const nosDaAresta = arestaAtiva ? (() => { const a = arestas.find(x => x.id === arestaAtiva); return a ? [a.de, a.para] : []; })() : [];
  const arestaTip = arestas.find(a => a.id === arestaAtiva);

  const mover = (e: React.MouseEvent, id: string) => {
    const r = wrapRef.current?.getBoundingClientRect(); if (!r) return;
    setHovEdge(id); setTip({ x: e.clientX - r.left, y: e.clientY - r.top });
  };

  const noFoco = foco ? noPorId.get(foco) : undefined;
  const planoHab = [...plano.values()].filter(p => p.habilitada && cargos.some(c => c.id === p.cargo_id));
  const totalTarefas = planoHab.reduce((s, p) => s + p.tarefas.length, 0);
  const feitas = planoHab.reduce((s, p) => s + p.tarefas.filter(t => t.feito).length, 0);
  const selHab = [...sel].filter(id => noPorId.get(id)?.status === "habilitada");
  const selNaoHab = [...sel].filter(id => noPorId.get(id)?.status !== "habilitada");

  return (
    <div className="space-y-6">
      {/* Barra de ações da seleção */}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <button onClick={() => setSel(new Set(selecionaveis.filter(n => n.status === "aberta" || n.status === "planejada" || n.status === "parcial").map(n => n.id)))}
          className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50">Marcar vagas abertas e sugeridas</button>
        <button onClick={() => setSel(new Set(selecionaveis.map(n => n.id)))}
          className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50">Marcar todas</button>
        {sel.size > 0 && <button onClick={() => setSel(new Set())} className="rounded-lg px-3 py-1.5 text-xs font-medium text-gray-500 hover:bg-gray-100">Limpar ({sel.size})</button>}
        <div className="ml-auto flex items-center gap-1 rounded-lg border border-gray-200 bg-white p-1">
          <button onClick={() => zoom(0.85)} title="Diminuir" className="rounded-md p-1.5 text-gray-600 hover:bg-gray-100"><ZoomOut className="h-4 w-4" /></button>
          <span className="w-10 text-center text-xs tabular-nums text-gray-500">{Math.round(scale * 100)}%</span>
          <button onClick={() => zoom(1.18)} title="Aumentar" className="rounded-md p-1.5 text-gray-600 hover:bg-gray-100"><ZoomIn className="h-4 w-4" /></button>
          <button onClick={() => { setAutoFit(true); ajustar(); }} title="Ajustar à tela" className="rounded-md p-1.5 text-gray-600 hover:bg-gray-100"><Maximize2 className="h-4 w-4" /></button>
        </div>
      </div>
      <p className="-mt-3 flex items-center gap-1.5 text-xs text-gray-500">
        <MousePointerClick className="h-3.5 w-3.5" />
        Passe o mouse (ou toque) nas linhas tracejadas para ver o que cada agente entrega. Marque várias vagas no canto do cartão e clique em Habilitar.
      </p>

      {(planoErro || aviso) && (
        <div className={cn("rounded-lg border px-3 py-2 text-xs", planoErro ? "border-amber-200 bg-amber-50 text-amber-800" : "border-emerald-200 bg-emerald-50 text-emerald-800")}>
          {planoErro ? <>O plano ainda não está sendo salvo no banco ({planoErro}). Rode a migration <code>20261218_organograma_mapa.sql</code> no Supabase. Enquanto isso, o que você habilitar vale só nesta tela.</> : aviso}
          {planoErro && aviso ? <> {aviso}</> : null}
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
        {/* ── Canvas ── */}
        <div className="relative overflow-hidden rounded-2xl border border-[#173a66] shadow-lg"
          style={{ background: "radial-gradient(ellipse at 50% 0%, #0f2b4f 0%, #071629 62%, #050f1d 100%)" }}>
          <div className="pointer-events-none absolute inset-0 opacity-[0.07]"
            style={{ backgroundImage: "linear-gradient(#7fb4ff 1px, transparent 1px), linear-gradient(90deg, #7fb4ff 1px, transparent 1px)", backgroundSize: "28px 28px" }} />
          <div ref={wrapRef} className="relative overflow-x-auto overflow-y-hidden"
            onClick={() => { setPinEdge(null); }}>
            <div style={{ width: W * scale, height: H * scale, position: "relative" }}>
              <div style={{ width: W, height: H, transform: `scale(${scale})`, transformOrigin: "0 0", position: "absolute", left: 0, top: 0 }}>
                <svg width={W} height={H} className="absolute inset-0" style={{ overflow: "visible" }}>
                  {arestas.map(a => {
                    const conexao = a.tipo === "conexao";
                    const destaque = arestaAtiva === a.id || relacionadoAoNo(a);
                    const apagada = (arestaAtiva && arestaAtiva !== a.id) || (hovNo !== null && !relacionadoAoNo(a));
                    return (
                      <g key={a.id} opacity={apagada ? 0.18 : 1} style={{ transition: "opacity .15s" }}>
                        {conexao && (
                          <path d={a.d} fill="none" stroke="transparent" strokeWidth={18} pointerEvents="stroke" style={{ cursor: "help" }}
                            onMouseEnter={e => mover(e, a.id)} onMouseMove={e => mover(e, a.id)} onMouseLeave={() => { setHovEdge(null); setTip(null); }}
                            onClick={e => { e.stopPropagation(); const r = wrapRef.current?.getBoundingClientRect(); if (r) setTip({ x: e.clientX - r.left, y: e.clientY - r.top }); setPinEdge(p => (p === a.id ? null : a.id)); }} />
                        )}
                        <path d={a.d} fill="none" stroke={a.cor} strokeWidth={destaque ? 3 : conexao ? 1.8 : 1.6} strokeLinecap="round"
                          strokeDasharray={conexao ? "6 5" : undefined} className={conexao && !a.planejado ? "mapa-fluxo" : undefined}
                          opacity={conexao ? (a.planejado ? 0.55 : 0.95) : 0.75}
                          style={{ filter: destaque ? `drop-shadow(0 0 5px ${a.cor})` : `drop-shadow(0 0 2px ${a.cor}88)`, pointerEvents: "none" }} />
                        {conexao && a.ponta && <circle cx={a.ponta[0]} cy={a.ponta[1]} r={destaque ? 4.5 : 3.2} fill={a.cor} style={{ pointerEvents: "none" }} />}
                      </g>
                    );
                  })}
                </svg>

                {nos.map(n => (
                  <NoCard key={n.id} no={n} selecionado={sel.has(n.id)}
                    apagado={(!!arestaAtiva && !nosDaAresta.includes(n.id)) }
                    destaque={hovNo === n.id || nosDaAresta.includes(n.id)}
                    onHover={v => setHovNo(v ? n.id : null)}
                    onAbrir={() => setFoco(n.id)}
                    onSel={() => alternarSel(n.id)} />
                ))}

                {legendas.map(l => (
                  <p key={l.texto} className="absolute text-[10px] font-semibold tracking-[0.18em] text-sky-300/55" style={{ left: l.x, top: l.y }}>{l.texto}</p>
                ))}
              </div>
            </div>
          </div>

          {/* tooltip da linha */}
          {arestaTip && tip && (
            <div className="pointer-events-none absolute z-30 w-[300px] rounded-xl border p-3 shadow-2xl"
              style={{
                left: Math.max(8, Math.min(tip.x + 16, (wrapRef.current?.clientWidth ?? 600) - 308)), top: Math.max(8, tip.y + 16),
                background: "rgba(6,20,40,.96)", borderColor: arestaTip.cor, boxShadow: `0 0 24px ${arestaTip.cor}55`,
              }}>
              <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide" style={{ color: arestaTip.cor }}>
                {arestaTip.agenteTipo === "agente" ? <Cpu className="h-3.5 w-3.5" /> : <Bot className="h-3.5 w-3.5" />}
                {arestaTip.agente}{arestaTip.planejado ? " · planejado" : ""}
              </p>
              <p className="mt-0.5 text-xs text-sky-200/80">→ {noPorId.get(arestaTip.para)?.titulo}</p>
              <p className="mt-2 text-[10px] font-semibold uppercase tracking-wider text-sky-300/60">Tem que entregar</p>
              <p className="mt-0.5 text-[13px] leading-snug text-sky-50">{arestaTip.entrega}</p>
            </div>
          )}

          {/* barra flutuante da seleção */}
          {sel.size > 0 && (
            <div className="absolute bottom-16 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-xl border border-cyan-400/50 bg-[#06182e]/95 px-3 py-2 shadow-2xl">
              <span className="text-xs font-semibold text-cyan-200">{sel.size} marcada{sel.size !== 1 ? "s" : ""}</span>
              {selNaoHab.length > 0 && (
                <button disabled={busy} onClick={() => habilitar(selNaoHab)}
                  className="flex items-center gap-1.5 rounded-lg bg-cyan-400 px-3 py-1.5 text-xs font-bold text-[#04223a] hover:bg-cyan-300 disabled:opacity-50">
                  {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}Habilitar {selNaoHab.length}
                </button>
              )}
              {selHab.length > 0 && (
                <button disabled={busy} onClick={() => desabilitar(selHab)}
                  className="rounded-lg border border-cyan-400/50 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-400/10 disabled:opacity-50">Desabilitar {selHab.length}</button>
              )}
              <button onClick={() => setSel(new Set())} className="rounded-md p-1 text-sky-300/70 hover:text-white"><X className="h-4 w-4" /></button>
            </div>
          )}

          {/* legenda */}
          <div className="relative grid grid-cols-2 gap-x-4 gap-y-3 border-t border-[#173a66] bg-[#06142a]/85 px-4 py-3 text-[11px] sm:grid-cols-3 lg:grid-cols-6">
            <p className="col-span-full text-[10px] font-semibold tracking-[0.2em] text-sky-300/60">LEGENDA</p>
            {([
              ["ocupada", "Vaga ocupada", "Todas as vagas preenchidas"],
              ["aberta", "Vaga aberta", "Ninguém alocado ainda"],
              ["atencao", "Atenção", "Convenção coletiva vencida"],
              ["habilitada", "Habilitada", "Entrou no plano de ação"],
              ["planejada", "Sugerida", "Recomendada, ainda não criada"],
            ] as [Status, string, string][]).map(([s, t, d]) => {
              const I = ST[s].Icon;
              return (
                <div key={s} className="flex items-start gap-2">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full" style={{ background: ST[s].cor, color: "#06182e" }}><I className="h-3 w-3" strokeWidth={3} /></span>
                  <span><b className="block text-sky-100">{t}</b><span className="text-sky-300/60">{d}</span></span>
                </div>
              );
            })}
            <div className="flex items-start gap-2">
              <svg width="20" height="20" className="mt-0.5 shrink-0"><line x1="2" y1="10" x2="18" y2="10" stroke={COR_AGENTE} strokeWidth="2" strokeDasharray="4 3" /></svg>
              <span><b className="block text-sky-100">Entrega</b><span className="text-sky-300/60">Agente roxo, bot verde-água; tracejado = planejado</span></span>
            </div>
          </div>
        </div>

        {/* ── Relatório ── */}
        <aside className="rounded-2xl border border-[#173a66] p-4 text-sky-100 shadow-lg" style={{ background: "linear-gradient(180deg,#0b2240,#071629)" }}>
          <h3 className="text-[11px] font-bold tracking-[0.2em] text-sky-300">RELATÓRIO DO ORGANOGRAMA</h3>
          <p className="mt-0.5 text-[11px] text-sky-300/60">Mapa gerado agora · {selecionaveis.length} cargos e vagas</p>
          <ul className="mt-3 space-y-2.5">
            {([
              ["ocupada", "Vagas ocupadas", `${resumo.ocup} / ${resumo.totalVagas}`],
              ["aberta", "Vagas abertas", `${resumo.abertas}`],
              ["atencao", "Com atenção", `${resumo.atencao}`],
              ["habilitada", "Habilitadas no plano", `${resumo.hab}`],
              ["planejada", "Sugeridas (não criadas)", `${resumo.sugeridas}`],
              ["ativo", "Agentes e bots ativos", `${resumo.eqAtivos} / ${resumo.eqTotal}`],
            ] as [Status, string, string][]).map(([s, t, v]) => {
              const I = ST[s].Icon;
              return (
                <li key={t} className="flex items-center gap-2.5 text-sm">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full" style={{ background: ST[s].cor, color: "#06182e" }}><I className="h-3 w-3" strokeWidth={3} /></span>
                  <span className="flex-1 text-sky-100/90">{t}</span>
                  <b className="tabular-nums text-sky-50">{v}</b>
                </li>
              );
            })}
          </ul>
          <h4 className="mb-2 mt-5 border-t border-[#173a66] pt-4 text-[10px] font-bold tracking-[0.2em] text-sky-300/70">RESULTADOS DETALHADOS</h4>
          <ul className="max-h-[360px] space-y-0.5 overflow-y-auto pr-1">
            {nos.filter(n => n.tipo !== "raiz").map(n => {
              const I = ST[n.status].Icon;
              return (
                <li key={n.id}>
                  <button onClick={() => setFoco(n.id)} onMouseEnter={() => setHovNo(n.id)} onMouseLeave={() => setHovNo(null)}
                    className="flex w-full items-center gap-2 rounded-md px-1.5 py-1.5 text-left text-xs hover:bg-white/5">
                    <span className={cn("w-[84px] shrink-0 truncate text-[10px]", n.tipo === "dept" ? "font-bold text-sky-200" : "text-sky-300/50")}>
                      {n.tipo === "dept" ? n.titulo : n.tipo === "agente" ? "Agente" : n.tipo === "bot" ? "Bot" : n.dept}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sky-100">{n.tipo === "dept" ? "Departamento" : n.titulo}</span>
                    <span className="flex shrink-0 items-center gap-1 text-[10px]" style={{ color: ST[n.status].cor }}><I className="h-3 w-3" strokeWidth={3} />{ST[n.status].label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>
      </div>

      {/* ── Mapa de ações e tarefas ── */}
      <section>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-gray-900"><ListChecks className="h-5 w-5 text-[#1a6b2f]" />Mapa de ações e tarefas</h2>
            <p className="text-xs text-gray-500">
              {planoHab.length === 0 ? "Marque vagas no mapa e clique em Habilitar: cada uma vira um bloco de tarefas aqui." :
                `${planoHab.length} vaga${planoHab.length !== 1 ? "s" : ""} habilitada${planoHab.length !== 1 ? "s" : ""} · ${feitas} de ${totalTarefas} tarefas concluídas`}
            </p>
          </div>
          {totalTarefas > 0 && (
            <div className="w-48"><div className="h-2 rounded-full bg-gray-200"><div className="h-full rounded-full bg-[#1a6b2f]" style={{ width: `${(feitas / totalTarefas) * 100}%` }} /></div></div>
          )}
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          {planoHab.map(p => {
            const c = cargos.find(x => x.id === p.cargo_id)!;
            return <CartaoPlano key={p.cargo_id} linha={p} dept={c.departamento ?? "Geral"} onSalvar={t => salvarTarefas(p.cargo_id, t)} onDesabilitar={() => desabilitar([`cargo:${p.cargo_id}`])} onAbrir={() => setFoco(`cargo:${p.cargo_id}`)} />;
          })}
        </div>
      </section>

      {/* ── Detalhe do nó ── */}
      {noFoco && (
        <Detalhe no={noFoco} nos={noPorId} arestas={arestas} plano={plano} busy={busy}
          onClose={() => setFoco(null)}
          onCalculadora={c => { setFoco(null); onCalculadora(c); }}
          onEditar={c => { setFoco(null); onEditar(c); }}
          onAlocar={c => { setFoco(null); onAlocar(c); }}
          onCriar={r => { setFoco(null); onCriarRecomendada(r); }}
          onFicha={m => { setFoco(null); setFicha(m); }}
          onHabilitar={id => { setFoco(null); habilitar([id]); }}
          onDesabilitar={id => { setFoco(null); desabilitar([id]); }} />
      )}
      {ficha && <FichaModal membro={ficha} podeEditar onClose={() => setFicha(null)} onSalvo={recarregarMembros} />}
    </div>
  );
}

// ─── Cartão de nó ─────────────────────────────────────────────────────────────
function NoCard({ no, selecionado, apagado, destaque, onHover, onAbrir, onSel }: {
  no: No; selecionado: boolean; apagado: boolean; destaque: boolean;
  onHover: (v: boolean) => void; onAbrir: () => void; onSel: () => void;
}) {
  const st = ST[no.status];
  const BadgeIcon = st.Icon;
  const equipe = no.tipo === "agente" || no.tipo === "bot";
  const corBorda = no.tipo === "agente" ? COR_AGENTE : no.tipo === "bot" ? COR_BOT : st.cor;
  const borda = no.tipo === "dept" || no.tipo === "raiz" ? "#4d8fd1" : corBorda;
  const tracejado = no.status === "planejada" || no.status === "planejado";
  const selecionavel = no.tipo === "cargo" || no.tipo === "rec";
  const Icone: LucideIcon = no.tipo === "raiz" ? Flame : no.tipo === "dept" ? iconeDept(no.titulo)
    : no.tipo === "agente" ? Cpu : no.tipo === "bot" ? Bot : no.cargo ? NIVEL[no.cargo.nivel].Icon : no.rec ? NIVEL[no.rec.nivel].Icon : Building2;
  const brilho = destaque ? 0.55 : no.status === "habilitada" || selecionado ? 0.45 : 0.18;

  return (
    <div role="button" tabIndex={0} onClick={e => { e.stopPropagation(); onAbrir(); }}
      onKeyDown={e => { if (e.key === "Enter") onAbrir(); }}
      onMouseEnter={() => onHover(true)} onMouseLeave={() => onHover(false)}
      className="absolute cursor-pointer rounded-xl text-left backdrop-blur-sm transition-[opacity,box-shadow] duration-150"
      style={{
        left: no.x, top: no.y, width: no.w, height: no.h, opacity: apagado ? 0.4 : 1,
        background: no.tipo === "raiz" ? "linear-gradient(160deg,#103a6b,#0a2748)" : "rgba(12,39,72,.82)",
        border: `${selecionado ? 2 : 1.5}px ${tracejado ? "dashed" : "solid"} ${selecionado ? "#22d3ee" : borda}`,
        boxShadow: `0 0 ${destaque ? 26 : 16}px ${(selecionado ? "#22d3ee" : borda)}${Math.round(brilho * 255).toString(16).padStart(2, "0")}`,
      }}>
      {/* selo de estado */}
      <span className="absolute -right-2 -top-2 flex h-[22px] w-[22px] items-center justify-center rounded-full shadow-md" style={{ background: st.cor, color: "#06182e" }}>
        <BadgeIcon className="h-3 w-3" strokeWidth={3} />
      </span>
      {/* caixa de seleção */}
      {selecionavel && (
        <button onClick={e => { e.stopPropagation(); onSel(); }} title={selecionado ? "Desmarcar" : "Marcar para habilitar"}
          className={cn("absolute -left-2 -top-2 flex h-[22px] w-[22px] items-center justify-center rounded-md border-2 shadow-md transition-colors",
            selecionado ? "border-cyan-300 bg-cyan-400 text-[#04223a]" : "border-sky-400/60 bg-[#0a2342] text-transparent hover:border-cyan-300")}>
          <Check className="h-3.5 w-3.5" strokeWidth={3.5} />
        </button>
      )}

      {no.tipo === "raiz" ? (
        <div className="flex h-full items-center gap-3 px-4">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#1a6b2f] text-white shadow-[0_0_18px_#5eea8a66]"><Icone className="h-6 w-6" /></span>
          <div className="min-w-0">
            <p className="text-base font-extrabold tracking-wide text-white">{no.titulo}</p>
            <p className="truncate text-[11px] text-sky-200/80">{no.sub}</p>
          </div>
        </div>
      ) : (
        <div className={cn("flex h-full flex-col p-2.5", equipe ? "gap-1" : "justify-between")}>
          <div className="flex items-start gap-2">
            <span className={cn("flex shrink-0 items-center justify-center rounded-lg", equipe ? "h-6 w-6" : "h-7 w-7")} style={{ background: `${borda}26`, color: borda }}><Icone className="h-4 w-4" /></span>
            <div className="min-w-0 flex-1">
              <p className={cn("line-clamp-3 break-words font-semibold leading-tight text-sky-50 [overflow-wrap:anywhere]", no.tipo === "dept" ? "text-[13px] uppercase tracking-wide" : equipe ? "text-[11px]" : "text-[12px]")}>{no.titulo}</p>
              <p className="mt-0.5 truncate text-[10px] text-sky-300/70">{no.sub}</p>
            </div>
          </div>
          {(no.tipo === "cargo" || no.tipo === "rec") && <ChipsVagas total={no.vagasTotal ?? 1} ocupantes={no.ocupantes ?? []} sugerida={no.tipo === "rec"} />}
        </div>
      )}
      {no.status === "habilitada" && (
        <span className="mapa-pulso absolute -bottom-3 left-1/2 -translate-x-1/2 rounded-md bg-cyan-400 px-2 py-0.5 text-[9px] font-extrabold tracking-wider text-[#04223a]">HABILITADA</span>
      )}
    </div>
  );
}

function ChipsVagas({ total, ocupantes, sugerida }: { total: number; ocupantes: string[]; sugerida: boolean }) {
  const mostrar = Math.min(total, 8);
  return (
    <div className="flex items-center gap-1">
      {Array.from({ length: mostrar }).map((_, i) => {
        const nome = ocupantes[i];
        return nome ? (
          <span key={i} title={nome} className="flex h-[18px] w-[18px] items-center justify-center rounded-full border border-emerald-400/70 bg-emerald-400/20 text-[9px] font-bold text-emerald-200">{nome.charAt(0).toUpperCase()}</span>
        ) : (
          <span key={i} title={sugerida ? "Vaga sugerida" : "Vaga aberta"} className="h-[18px] w-[18px] rounded-full border border-dashed border-sky-300/60" />
        );
      })}
      {total > 8 && <span className="text-[10px] text-sky-300/70">+{total - 8}</span>}
      <span className="ml-1 text-[10px] text-sky-300/60">{sugerida ? "sugerida" : `${Math.min(ocupantes.length, total)}/${total}`}</span>
    </div>
  );
}

// ─── Cartão do plano (tarefas de uma vaga habilitada) ─────────────────────────
function CartaoPlano({ linha, dept, onSalvar, onDesabilitar, onAbrir }: {
  linha: LinhaPlano; dept: string; onSalvar: (t: Tarefa[]) => void; onDesabilitar: () => void; onAbrir: () => void;
}) {
  const [novo, setNovo] = useState("");
  const feitas = linha.tarefas.filter(t => t.feito).length;
  const alternar = (id: string) => onSalvar(linha.tarefas.map(t => (t.id === id ? { ...t, feito: !t.feito } : t)));
  const adicionar = () => {
    if (!novo.trim()) return;
    onSalvar([...linha.tarefas, { id: `x-${Date.now()}`, grupo: "extra", texto: novo.trim(), feito: false }]); setNovo("");
  };
  return (
    <div className="rounded-xl border-2 border-cyan-400/60 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <button onClick={onAbrir} className="min-w-0 text-left">
          <p className="truncate text-sm font-bold text-gray-900">{linha.titulo}</p>
          <p className="text-xs text-gray-500">{dept} · {feitas}/{linha.tarefas.length} tarefas</p>
        </button>
        <button onClick={onDesabilitar} className="shrink-0 rounded-md px-2 py-1 text-xs text-gray-500 hover:bg-gray-100">Tirar do plano</button>
      </div>
      <div className="mt-2 h-1.5 rounded-full bg-gray-200"><div className="h-full rounded-full bg-cyan-500" style={{ width: `${linha.tarefas.length ? (feitas / linha.tarefas.length) * 100 : 0}%` }} /></div>
      <div className="mt-3 space-y-3">
        {(Object.keys(GRUPOS) as Tarefa["grupo"][]).map(g => {
          const lista = linha.tarefas.filter(t => t.grupo === g);
          if (!lista.length) return null;
          return (
            <div key={g}>
              <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-gray-400">{GRUPOS[g]}</p>
              <ul className="space-y-1">
                {lista.map(t => (
                  <li key={t.id}>
                    <label className="flex cursor-pointer items-start gap-2 text-[13px] leading-snug text-gray-700">
                      <input type="checkbox" checked={t.feito} onChange={() => alternar(t.id)} className="mt-0.5 h-4 w-4 shrink-0 accent-[#1a6b2f]" />
                      <span className={t.feito ? "text-gray-400 line-through" : ""}>{t.texto}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
      <div className="mt-3 flex gap-2">
        <input value={novo} onChange={e => setNovo(e.target.value)} onKeyDown={e => { if (e.key === "Enter") adicionar(); }} placeholder="Adicionar tarefa"
          className="min-w-0 flex-1 rounded-lg border border-gray-200 px-3 py-1.5 text-sm outline-none focus:border-[#1a6b2f]" />
        <button onClick={adicionar} className="rounded-lg bg-[#1a6b2f] px-3 py-1.5 text-sm font-medium text-white hover:bg-[#155a27]"><Plus className="h-4 w-4" /></button>
      </div>
    </div>
  );
}

// ─── Janela de detalhe (dados internos de cada nó) ────────────────────────────
function Linha({ k, v }: { k: string; v: React.ReactNode }) {
  if (v === null || v === undefined || v === "") return null;
  return <div className="flex gap-2 text-sm"><span className="w-28 shrink-0 text-gray-500">{k}</span><span className="min-w-0 flex-1 font-medium text-gray-800">{v}</span></div>;
}

function Detalhe({ no, nos, arestas, plano, busy, onClose, onCalculadora, onEditar, onAlocar, onCriar, onFicha, onHabilitar, onDesabilitar }: {
  no: No; nos: Map<string, No>; arestas: Aresta[]; plano: Map<string, LinhaPlano>; busy: boolean; onClose: () => void;
  onCalculadora: (c: MapaCargo) => void; onEditar: (c: MapaCargo) => void; onAlocar: (c: MapaCargo) => void;
  onCriar: (r: MapaRec) => void; onFicha: (m: Membro) => void; onHabilitar: (id: string) => void; onDesabilitar: (id: string) => void;
}) {
  const st = ST[no.status];
  const dept = no.dept ? `dept:${norm(no.dept)}` : "";
  const recebe = arestas.filter(a => a.tipo === "conexao" && (a.para === no.id || (no.tipo !== "dept" && a.para === dept)));
  const envia = arestas.filter(a => a.tipo === "conexao" && a.de === no.id);
  const doDept = no.tipo === "dept" ? arestas.filter(a => a.tipo === "conexao" && a.para === no.id) : [];
  const c = no.cargo, r = no.rec, m = no.membro;
  const linhaPlano = c ? plano.get(c.id) : undefined;
  const cctVenc = !!c?.data_validade_cct && new Date(c.data_validade_cct) < new Date();
  const filhos = no.tipo === "dept" ? [...nos.values()].filter(n => (n.tipo === "cargo" || n.tipo === "rec") && n.dept === no.titulo) : [];

  const LinhasEntrega = ({ lista, mostrar }: { lista: Aresta[]; mostrar: "agente" | "alvo" }) => (
    <ul className="space-y-2">
      {lista.map(a => (
        <li key={a.id} className="rounded-lg border-l-4 bg-gray-50 px-3 py-2" style={{ borderColor: a.cor }}>
          <p className="text-xs font-bold" style={{ color: a.cor }}>{mostrar === "agente" ? a.agente : `→ ${nos.get(a.para)?.titulo}`}{a.planejado ? " · planejado" : ""}</p>
          <p className="text-[13px] leading-snug text-gray-700">{a.entrega}</p>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="relative flex max-h-[88vh] w-full max-w-lg flex-col rounded-2xl bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-gray-900">{no.titulo}</h2>
            <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-gray-500">
              <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold" style={{ background: `${st.cor}22`, color: st.cor === "#8fb4d9" ? "#4b7fb0" : st.cor }}>
                <st.Icon className="h-3 w-3" strokeWidth={3} />{st.label}
              </span>
              {no.tipo === "cargo" || no.tipo === "rec" ? <span>{no.dept}</span> : null}
              {m ? <span>{m.tipo === "agente" ? "Agente de IA" : "Bot automático"}</span> : null}
            </p>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 hover:bg-gray-100"><X className="h-5 w-5 text-gray-400" /></button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {c && (
            <div className="space-y-1.5">
              <Linha k="Nível" v={NIVEL[c.nivel].label} />
              <Linha k="CBO" v={c.cbo ? `${c.cbo}${c.cbo_descricao ? ` — ${c.cbo_descricao}` : ""}` : null} />
              <Linha k="Vagas" v={`${no.ocupantes?.length ?? 0} de ${no.vagasTotal} ocupadas${no.ocupantes?.length ? ` (${no.ocupantes.join(", ")})` : ""}`} />
              <Linha k="Piso" v={c.piso_salarial ? fmt(c.piso_salarial) : null} />
              <Linha k="Salário estimado" v={c.salario_estimado ? fmt(c.salario_estimado) : null} />
              <Linha k="Benefícios" v={[c.vale_transporte ? "Vale-transporte" : null, c.vale_refeicao_valor ? `VR ${fmt(c.vale_refeicao_valor)}/dia` : null].filter(Boolean).join(" · ") || null} />
              <Linha k="Sindicato" v={c.sindicato_nome} />
              <Linha k="Convenção (CCT)" v={c.convencao_coletiva ? <>{c.convencao_coletiva}{cctVenc && <b className="ml-1 text-red-500">⚠ vencida</b>}</> : null} />
              <Linha k="Observações" v={c.observacoes} />
            </div>
          )}
          {r && (
            <div className="space-y-1.5">
              <p className="rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-800">Vaga sugerida para a PORTIBRAS. Ainda não existe como cargo. Ao habilitar, o cargo é criado com estes dados e entra no plano.</p>
              <Linha k="Nível" v={NIVEL[r.nivel].label} />
              <Linha k="CBO" v={`${r.cbo} — ${r.cbo_descricao}`} />
              <Linha k="Piso sugerido" v={fmt(r.piso_salarial)} />
              <Linha k="Benefícios" v={[r.vale_transporte ? "Vale-transporte" : null, r.vale_refeicao_valor ? `VR ${fmt(r.vale_refeicao_valor)}/dia` : null].filter(Boolean).join(" · ") || null} />
              <Linha k="Sindicato" v={r.sindicato_nome} />
              <Linha k="Por que existe" v={r.observacoes} />
            </div>
          )}
          {m && (
            <div className="space-y-1.5">
              <Linha k="Função" v={m.funcao} />
              <Linha k="Missão" v={m.missao} />
              <Linha k="Quando roda" v={m.como_roda} />
              <Linha k="Responde a" v={m.supervisor} />
            </div>
          )}
          {no.tipo === "raiz" && <p className="text-sm text-gray-600">Direção da PORTIBRAS: {no.sub}. As linhas roxas e verde-água que chegam aqui são relatórios e decisões que os agentes mandam para aprovação.</p>}
          {no.tipo === "dept" && (
            <div>
              <p className="mb-1 text-xs font-bold uppercase tracking-wide text-gray-400">Cargos e vagas</p>
              <ul className="space-y-1">
                {filhos.map(f => <li key={f.id} className="flex items-center justify-between text-sm"><span className="text-gray-800">{f.titulo}</span><span className="text-xs font-semibold" style={{ color: f.status === "planejada" ? "#4b7fb0" : ST[f.status].cor }}>{ST[f.status].label}</span></li>)}
                {!filhos.length && <li className="text-sm text-gray-400">Nenhum cargo neste departamento ainda.</li>}
              </ul>
            </div>
          )}
          {(recebe.length > 0 || doDept.length > 0) && (
            <div>
              <p className="mb-1 text-xs font-bold uppercase tracking-wide text-gray-400">{no.tipo === "cargo" || no.tipo === "rec" ? "Recebe dos agentes e bots (do cargo e do departamento)" : "Recebe dos agentes e bots"}</p>
              <LinhasEntrega lista={no.tipo === "dept" ? doDept : recebe} mostrar="agente" />
            </div>
          )}
          {envia.length > 0 && (
            <div>
              <p className="mb-1 text-xs font-bold uppercase tracking-wide text-gray-400">Entrega para</p>
              <LinhasEntrega lista={envia} mostrar="alvo" />
            </div>
          )}
          {linhaPlano?.habilitada && (
            <p className="rounded-lg bg-cyan-50 px-3 py-2 text-xs text-cyan-800">
              No plano de ação: {linhaPlano.tarefas.filter(t => t.feito).length} de {linhaPlano.tarefas.length} tarefas concluídas. Veja o bloco desta vaga em "Mapa de ações e tarefas".
            </p>
          )}
        </div>

        <div className="flex flex-wrap gap-2 border-t px-5 py-3">
          {c && <>
            <button onClick={() => onCalculadora(c)} className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50"><Calculator className="h-3.5 w-3.5" />Calculadora salarial</button>
            <button onClick={() => onEditar(c)} className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50"><Edit2 className="h-3.5 w-3.5" />Editar cargo</button>
            <button onClick={() => onAlocar(c)} className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50"><UserPlus className="h-3.5 w-3.5" />Alocar colaborador</button>
          </>}
          {r && <button onClick={() => onCriar(r)} className="flex items-center gap-1.5 rounded-lg border border-[#1a6b2f] px-3 py-2 text-xs font-medium text-[#1a6b2f] hover:bg-[#f0f9f2]"><Edit2 className="h-3.5 w-3.5" />Criar este cargo (revisar antes)</button>}
          {m && <button onClick={() => onFicha(m)} className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50"><ListChecks className="h-3.5 w-3.5" />Ficha completa (RACI e indicadores)</button>}
          {(c || r) && (linhaPlano?.habilitada
            ? <button disabled={busy} onClick={() => onDesabilitar(no.id)} className="ml-auto rounded-lg border border-cyan-500 px-3 py-2 text-xs font-semibold text-cyan-700 hover:bg-cyan-50">Tirar do plano</button>
            : <button disabled={busy} onClick={() => onHabilitar(no.id)} className="ml-auto flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3 py-2 text-xs font-bold text-white hover:bg-cyan-600 disabled:opacity-50"><Plus className="h-3.5 w-3.5" />Habilitar vaga</button>)}
        </div>
      </div>
    </div>
  );
}
