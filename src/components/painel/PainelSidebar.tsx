import { Link, useRouterState } from "@tanstack/react-router";
import { SlidersHorizontal, MessagesSquare,
  LayoutDashboard, Crosshair,
  Users,
  FileText,
  Calculator,
  Package,
  Wrench,
  DollarSign,
  UserCog,
  LogOut,
  ChevronRight,
  ChevronDown,
  PanelLeftClose,
  PanelLeftOpen,
  BookOpen,
  Building2,
  GitBranch,
  Target,
  Compass,
  Megaphone,
  Ticket,
  X,
  Search,
  AlertTriangle,
  Settings,
  Globe,
  Workflow,
  ChevronLeft,
  Sun,
  Moon,
  Palette,
  Plus,
  Check,
  Camera,
  Trophy, Award, ShieldCheck,
  FileCheck, ShoppingBag, Truck, PackageCheck, ClipboardList, BarChart2, HardHat,
  CalendarDays, History,
} from "lucide-react";
import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useFuncionalidades } from "@/lib/funcionalidades";
import { useAuth } from "@/hooks/useAuth";
import { PERFIS, supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useTema } from "@/lib/tema";
import { SeletorEsquema } from "@/components/painel/SeletorEsquema";
import { salvarPreferencias } from "@/lib/preferencias";
import { agruparPorSetor, type Setor } from "@/lib/menuSetores";
import { VISAO_DO_PERFIL } from "@/lib/visoes";

const saudacao = () => { const h = new Date().getHours(); return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite"; };

const MENU = [
  { modulo: "dashboard",   label: "Meu Dia",          href: "/painel/meu-dia",       icon: LayoutDashboard },
  { modulo: "dashboard",   label: "Dashboard",        href: "/painel",               icon: LayoutDashboard },
  { modulo: "meritos",     label: "Ranking",          href: "/painel/ranking",       icon: Trophy },
  { modulo: "meritos",     label: "Premiação",        href: "/painel/premiacao",     icon: Award },
  { modulo: "dashboard",   label: "Metas & KPIs",     href: "/painel/metas",         icon: Target },
  { modulo: "crm",         label: "CRM",    href: "/painel/crm",           icon: Users },
  { modulo: "hunter",      label: "Hunter",            href: "/painel/hunter",        icon: Target },
  { modulo: "crm",         label: "Clientes",          href: "/painel/clientes",      icon: Building2 },
  { modulo: "crm",         label: "Máquina de Clientes", href: "/painel/maquina-clientes", icon: Crosshair },
  { modulo: "crm",         label: "Fluxo dos Cards",   href: "/painel/fluxo",         icon: Workflow },
  { modulo: "contratos",   label: "Contratos",         href: "/painel/contratos",     icon: FileText },
  { modulo: "orcamentos",  label: "Orçamentos",        href: "/painel/orcamentos",    icon: Calculator },
  { modulo: "logistica",   label: "Logística",         href: "/painel/logistica",     icon: Package },
  { modulo: "logistica",   label: "Serviço de Campo",  href: "/campo",         icon: Wrench },
  { modulo: "financeiro",  label: "Financeiro",        href: "/painel/financeiro",    icon: DollarSign },
  { modulo: "organograma", label: "Planejamento 2027", href: "/painel/planejamento",  icon: Compass },
  { modulo: "organograma", label: "Mapa da Empresa",  href: "/painel/mapa",          icon: CalendarDays },
  { modulo: "versoes",     label: "Versões e melhorias", href: "/painel/versoes",    icon: History },
  { modulo: "organograma", label: "Gestão de Equipe", href: "/painel/pessoas",       icon: UserCog },
  { modulo: "organograma", label: "Organograma / RH",  href: "/painel/organograma",   icon: GitBranch },
  { modulo: "crm",         label: "Script de Vendas",  href: "/painel/script-vendas", icon: BookOpen },
  { modulo: "marketing",   label: "Marketing / Ads",   href: "/painel/marketing",     icon: Megaphone },
  { modulo: "portal",      label: "Portal do Cliente", href: "/painel/portal",        icon: Globe },
];

const STORAGE_KEY = "portibras_sidebar_collapsed";

// Abas da Logística: aparecem dentro do menu (pasta "Logística")
const LOGISTICA_ABAS = [
  { key: "pedidos", label: "Pedidos", icon: FileCheck },
  { key: "afazer", label: "A fazer", icon: ClipboardList },
  { key: "compras", label: "Compras", icon: ShoppingBag },
  { key: "entregas", label: "Entregas", icon: Truck },
  { key: "entregaveis", label: "Entregáveis", icon: PackageCheck },
  { key: "contratos", label: "Contratos", icon: FileText },
  { key: "atendimentos", label: "Atendimentos", icon: ClipboardList },
  { key: "execucoes", label: "Execuções", icon: FileCheck },
  { key: "gantt", label: "Gantt", icon: BarChart2 },
  { key: "estoque", label: "Estoque", icon: Package },
  { key: "equipe", label: "Equipe", icon: HardHat },
  { key: "tecnico", label: "Área Técnica", icon: Wrench },
] as const;

type TicketForm = {
  busca: string;
  pedidoId: string;
  clienteNome: string;
  clienteEmail: string;
  motivo: string;
  prioridade: "alta" | "media" | "baixa";
  contatoNome: string;
  contatoTel: string;
};

type PedidoOpt = { id: string; label: string; endereco: string | null; email: string | null; origem: "pedido" | "cliente" };

export function PainelSidebar() {
  const { usuario, logout, temAcesso } = useAuth();
  const routerState = useRouterState();
  const pathname = routerState.location.pathname;

  const [recolhidoManual, setRecolhido] = useState<boolean>(() => {
    try { return localStorage.getItem(STORAGE_KEY) === "true"; }
    catch { return false; }
  });
  // iPad e telas até 1279px: menu sempre compacto (só ícones) para sobrar espaço ao conteúdo
  const compacto = useMediaQuery("(max-width: 1279px)");
  // No iPad o menu fica em trilho de ícones e abre por cima do conteúdo (sem empurrar a tela)
  const [aberto, setAberto] = useState(false);
  const recolhido = compacto ? !aberto : recolhidoManual;
  // Durante a animação do menu, desliga o desfoque ("vidro") dos cards para não travar (volta sozinho)
  const animTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const alternar = () => {
    try {
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        const el = document.documentElement;
        el.classList.add("sb-animando");
        if (animTimer.current) clearTimeout(animTimer.current);
        animTimer.current = setTimeout(() => { el.classList.remove("sb-animando"); animTimer.current = null; }, 340);
      }
    } catch { /* sem efeito visual: segue */ }
    return compacto ? setAberto((a) => !a) : setRecolhido((r) => !r);
  };
  useEffect(() => () => {
    if (animTimer.current) clearTimeout(animTimer.current);
    document.documentElement.classList.remove("sb-animando");
  }, []);
  useEffect(() => { setAberto(false); }, [pathname]);
  useEffect(() => {
    if (!aberto) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setAberto(false); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [aberto]);

  const abaLogistica = pathname.startsWith("/painel/logistica") ? ((routerState.location.search as { aba?: string } | undefined)?.aba ?? "pedidos") : null;
  const [pastaLog, setPastaLog] = useState(false);
  useEffect(() => { if (abaLogistica) setPastaLog(true); }, [abaLogistica]);
  const [modalAberto, setModalAberto] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [pedidosOpts, setPedidosOpts] = useState<PedidoOpt[]>([]);
  const [form, setForm] = useState<TicketForm>({
    busca: "", pedidoId: "", clienteNome: "",
    motivo: "", prioridade: "alta", contatoNome: "", contatoTel: "",
  });
  const buscaRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, String(recolhidoManual)); }
    catch { /* ignore */ }
    salvarPreferencias({ sidebar_recolhida: recolhidoManual });
  }, [recolhidoManual]);
  // menu recolhido/aberto guardado no cadastro vale em todos os aparelhos
  useEffect(() => {
    const v = usuario?.preferencias?.sidebar_recolhida;
    if (typeof v === "boolean") setRecolhido(v);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usuario?.id]);

  async function abrirModal() {
    setModalAberto(true);
    setForm({ busca: "", pedidoId: "", clienteNome: "", clienteEmail: "", motivo: "", prioridade: "alta", contatoNome: "", contatoTel: "" });
    // Carrega pedidos e clientes em paralelo
    const [{ data: pedidos }, { data: clientes }] = await Promise.all([
      supabase
        .from("logistica_pedidos")
        .select("id, cliente_nome, cliente_empresa, cliente_endereco, cliente_email")
        .not("etapa", "in", "(cancelado)")
        .order("criado_em", { ascending: false })
        .limit(100),
      supabase
        .from("clientes")
        .select("id, nome, endereco, bairro, cidade, email")
        .order("nome", { ascending: true })
        .limit(300),
    ]);
    const opts: PedidoOpt[] = [];
    if (pedidos) pedidos.forEach(p => opts.push({
      id: p.id,
      label: p.cliente_empresa || p.cliente_nome || "Cliente",
      endereco: p.cliente_endereco,
      email: p.cliente_email,
      origem: "pedido",
    }));
    // Adiciona clientes da base que não estejam já nos pedidos
    if (clientes) {
      const nomesNoPedido = new Set(opts.map(o => o.label.toLowerCase()));
      clientes.forEach(c => {
        if (!nomesNoPedido.has(c.nome.toLowerCase())) {
          opts.push({
            id: `cli_${c.id}`,
            label: c.nome,
            endereco: [c.endereco, c.bairro, c.cidade].filter(Boolean).join(", ") || null,
            email: c.email ?? null,
            origem: "cliente",
          });
        }
      });
    }
    setPedidosOpts(opts);
    setTimeout(() => buscaRef.current?.focus(), 100);
  }

  const pedidosFiltrados = pedidosOpts.filter(p =>
    p.label.toLowerCase().includes(form.busca.toLowerCase())
  );

  async function salvarTicket() {
    if (!form.motivo.trim()) return;
    setSalvando(true);
    const slaAt = new Date();
    slaAt.setDate(slaAt.getDate() + 4);

    const payload: Record<string, unknown> = {
      is_ticket: true,
      ticket_motivo: form.motivo.trim(),
      ticket_prioridade: form.prioridade,
      ticket_contato_nome: form.contatoNome.trim() || null,
      ticket_contato_tel: form.contatoTel.trim() || null,
      ticket_sla_at: slaAt.toISOString(),
      etapa: "tratamento",
      tipo_cobranca: "antes",
    };

    if (form.pedidoId) {
      // Link to existing pedido: clone key fields
      const orig = pedidosOpts.find(p => p.id === form.pedidoId);
      if (orig) {
        payload.cliente_nome = orig.label;
        payload.cliente_empresa = orig.label;
        payload.cliente_endereco = orig.endereco;
      }
      payload.observacoes = `Ticket vinculado ao pedido: ${form.pedidoId}`;
    } else {
      payload.cliente_nome = form.clienteNome.trim() || "Ticket sem vínculo";
      payload.cliente_empresa = form.clienteNome.trim() || null;
    }
    // Salva o email do cliente no pedido ticket
    if (form.clienteEmail.trim()) {
      payload.cliente_email = form.clienteEmail.trim();
    }

    await supabase.from("logistica_pedidos").insert(payload);

    // Enviar e-mail de confirmação ao cliente (se houver e-mail informado)
    const clienteEmail = form.clienteEmail.trim() || null;
    if (clienteEmail) {
      try {
        const { error: emailError } = await supabase.functions.invoke("send-ticket-email", {
          body: {
            cliente_email: clienteEmail,
            cliente_nome: payload.cliente_nome as string,
            cliente_empresa: payload.cliente_empresa as string | undefined,
            ticket_motivo: payload.ticket_motivo as string,
            ticket_prioridade: payload.ticket_prioridade as string,
            ticket_sla_at: slaAt.toISOString(),
            ticket_contato_nome: payload.ticket_contato_nome as string | undefined,
            ticket_contato_tel: payload.ticket_contato_tel as string | undefined,
          },
        });
        if (emailError) {
          console.warn("[Ticket] Erro do SDK ao enviar e-mail, tentando fetch direto:", emailError);
          // Fallback: fetch direto sem passar pelo SDK (evita problemas de auth/CORS do cliente Supabase)
          const res = await fetch(
            "https://odmuutijqikhzlgzjnwv.supabase.co/functions/v1/send-ticket-email",
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${(await supabase.auth.getSession()).data.session?.access_token ?? ""}`,
              },
              body: JSON.stringify({
                cliente_email: clienteEmail,
                cliente_nome: payload.cliente_nome as string,
                cliente_empresa: payload.cliente_empresa as string | undefined,
                ticket_motivo: payload.ticket_motivo as string,
                ticket_prioridade: payload.ticket_prioridade as string,
                ticket_sla_at: slaAt.toISOString(),
                ticket_contato_nome: payload.ticket_contato_nome as string | undefined,
                ticket_contato_tel: payload.ticket_contato_tel as string | undefined,
              }),
            }
          );
          if (!res.ok) {
            console.warn("[Ticket] Fetch direto também falhou:", res.status, await res.text());
          } else {
            console.log("[Ticket] E-mail enviado via fetch direto com sucesso");
          }
        } else {
          console.log("[Ticket] E-mail enviado com sucesso via SDK");
        }
      } catch (err) {
        console.warn("[Ticket] Exceção ao enviar e-mail:", err);
        // Não bloqueia o fluxo — ticket já foi criado
      }
    }

    setSalvando(false);
    setModalAberto(false);
    // Dispatch event so logistica page can refresh
    window.dispatchEvent(new CustomEvent("portibras:ticket-criado"));
  }

  const { escuro, alternarModo } = useTema();
  const [paletaAberta, setPaletaAberta] = useState(false);
  const { rotaLigada } = useFuncionalidades();
  const itensVisiveis = MENU.filter((item) => temAcesso(item.modulo) && rotaLigada(item.href));
  const visaoDaPessoa = usuario?.cargo?.ativo ? usuario.cargo.visao : usuario ? VISAO_DO_PERFIL[usuario.perfil] : null;
  const grupos = agruparPorSetor(itensVisiveis, visaoDaPessoa);

  // Setores: cada um é um botão; ao clicar abre um painel flutuante ao lado com o que há dentro
  const ICONE_SETOR: Record<Setor, typeof LayoutDashboard> = { inicio: LayoutDashboard, comercial: Users, operacoes: Package, financeiro: DollarSign, marketing: Megaphone, gestao: UserCog };
  const [flutuante, setFlutuante] = useState<{ id: Setor; top: number; left: number } | null>(null);
  useEffect(() => { setFlutuante(null); }, [pathname]);
  useEffect(() => {
    if (!flutuante) return;
    const fechar = () => setFlutuante(null);
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setFlutuante(null); };
    window.addEventListener("resize", fechar);
    window.addEventListener("keydown", esc);
    return () => { window.removeEventListener("resize", fechar); window.removeEventListener("keydown", esc); };
  }, [flutuante]);
  const ehAtivo = (href: string) => pathname === href || (href !== "/painel" && pathname.startsWith(href));
  const grupoAberto = flutuante ? grupos.find(g => g.id === flutuante.id) : undefined;

  // Sanfona: no menu aberto, cada setor expande PARA BAIXO, dentro do próprio menu (lembra o que ficou aberto)
  const CHAVE_ABERTOS = "portibras_menu_setores";
  const [abertos, setAbertos] = useState<Setor[]>(() => { try { return JSON.parse(localStorage.getItem(CHAVE_ABERTOS) || "[]"); } catch { return []; } });
  const gravarAbertos = (l: Setor[]) => { setAbertos(l); try { localStorage.setItem(CHAVE_ABERTOS, JSON.stringify(l)); } catch { /* sem armazenamento */ } };
  const alternarSetor = (id: Setor) => gravarAbertos(abertos.includes(id) ? abertos.filter(x => x !== id) : [...abertos, id]);
  // ao entrar numa página, o setor dela se abre sozinho
  useEffect(() => {
    const dono = grupos.find(g => g.itens.some(i => ehAtivo(i.href)));
    if (dono && dono.itens.length > 1 && !abertos.includes(dono.id)) gravarAbertos([...abertos, dono.id]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  /** Item dentro do setor aberto (inline, para baixo) */
  const ItemInline = (item: (typeof grupos)[number]["itens"][number]) => {
    const Icon = item.icon; const on = ehAtivo(item.href);
    if (item.href === "/painel/logistica") {
      return (
        <li key={item.modulo + item.href}>
          <button type="button" aria-expanded={pastaLog} onClick={() => setPastaLog(v => !v)} className={cn("sb-sub w-full", on && "sb-sub-on")}>
            <Icon className="h-4 w-4 flex-shrink-0" />
            <span className="flex-1 truncate text-left">{item.label}</span>
            <ChevronDown className={cn("h-3.5 w-3.5 opacity-50 transition-transform", pastaLog && "rotate-180")} />
          </button>
          <div className={cn("grid transition-[grid-template-rows] duration-200 ease-out", pastaLog ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
            <ul className="sb-sub-lista overflow-hidden !my-0 !ml-4">
              {LOGISTICA_ABAS.map(a => {
                const AIcon = a.icon; const ativa = abaLogistica === a.key;
                return (
                  <li key={a.key}>
                    <Link to="/painel/logistica" search={{ aba: a.key }} className={cn("sb-sub !py-1.5 !text-[12.5px]", ativa && "sb-sub-on")}>
                      <AIcon className="h-3.5 w-3.5 flex-shrink-0" />
                      <span className="flex-1 truncate">{a.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        </li>
      );
    }
    return (
      <li key={item.modulo + item.href}>
        <Link to={item.href} className={cn("sb-sub", on && "sb-sub-on")}>
          <Icon className="h-4 w-4 flex-shrink-0" />
          <span className="flex-1 truncate">{item.label}</span>
        </Link>
      </li>
    );
  };

  // (função comum, não componente: assim o item não é recriado a cada renderização e a animação funciona)
  const BotaoSetor = ({ g }: { g: (typeof grupos)[number] }) => {
    const Icon = ICONE_SETOR[g.id];
    const dentro = g.itens.some(i => ehAtivo(i.href));
    const sanfona = !recolhido && g.itens.length > 1;
    const aberta = sanfona ? abertos.includes(g.id) : flutuante?.id === g.id;
    const classe = cn("sb-item w-full", recolhido && "mx-auto h-10 w-10 justify-center !px-0 !py-0", dentro && "sb-item-on", !dentro && aberta && "bg-[var(--sb-hover)]");
    const conteudo = (<>
      <Icon className="h-[18px] w-[18px] flex-shrink-0" />
      {!recolhido && <span className="flex-1 truncate text-left">{g.label}</span>}
      {sanfona && <ChevronDown className={cn("h-4 w-4 flex-shrink-0 opacity-60 transition-transform duration-200", aberta && "rotate-180")} />}
    </>);
    // Setor com um item só: vai direto, sem lista
    if (g.itens.length === 1) {
      return <Link to={g.itens[0].href} title={recolhido ? g.label : undefined} className={classe}>{conteudo}</Link>;
    }
    if (sanfona) {
      return (
        <>
          <button type="button" aria-expanded={aberta} className={classe} onClick={() => alternarSetor(g.id)}>{conteudo}</button>
          <div className={cn("grid transition-[grid-template-rows] duration-200 ease-out", aberta ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
            <ul className="sb-sub-lista space-y-0.5 overflow-hidden">{g.itens.map(ItemInline)}</ul>
          </div>
        </>
      );
    }
    // Menu recolhido (só ícones): não há espaço para abrir embaixo, então mostra o painel ao lado
    return (
      <button type="button" title={recolhido ? g.label : undefined} aria-expanded={aberta} aria-haspopup="menu" className={classe}
        onClick={e => {
          if (aberta) return setFlutuante(null);
          const r = e.currentTarget.getBoundingClientRect();
          const alturaPainel = g.itens.length * 44 + 64 + (g.itens.some(i => i.href === "/painel/logistica") ? 10 * 36 : 0);
          setFlutuante({ id: g.id, top: Math.max(12, Math.min(r.top, window.innerHeight - alturaPainel - 12)), left: r.right + 14 });
        }}>
        {conteudo}
      </button>
    );
  };

  return (
    <>
      {compacto && aberto && <div className="fixed inset-0 z-30 bg-black/40" onClick={() => setAberto(false)} />}
      <div className={cn("relative z-30 h-full flex-shrink-0 p-3 pr-0", compacto ? "w-[84px]" : recolhido ? "w-[calc(72px+0.75rem)]" : "w-[calc(17rem+0.75rem)]")}>
      <aside
        className={cn(
          "sb relative flex h-full flex-col rounded-[28px] p-3 transition-[width] duration-300 ease-in-out motion-reduce:transition-none flex-shrink-0",
          compacto && "absolute left-3 top-3 z-40 h-[calc(100%-1.5rem)]",
          compacto && aberto && "shadow-2xl",
          recolhido ? "w-[72px]" : "w-[17rem]"
        )}
      >
        {/* Aba para recolher / abrir, na borda do painel */}
        <button onClick={alternar} title={recolhido ? "Abrir menu" : "Recolher menu"} aria-label={recolhido ? "Abrir menu" : "Recolher menu"}
          className="sb-card absolute -right-3 top-6 z-10 flex h-7 w-6 items-center justify-center rounded-lg text-gray-500 shadow-md transition hover:text-gray-900">
          {recolhido ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>

        <nav className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden pr-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <ul className="space-y-1">
            {grupos.map(g => <li key={g.id}>{BotaoSetor({ g })}</li>)}
          </ul>
        </nav>

        {/* Aparência e conta */}
        <div className="relative mt-3">
          {paletaAberta && <div className="fixed inset-0 z-40" onClick={() => setPaletaAberta(false)} />}
          {paletaAberta && (
            <div className={cn("sb-card absolute z-50 w-72 rounded-2xl p-3 shadow-2xl", recolhido ? "bottom-0 left-[calc(100%+22px)]" : "bottom-[calc(100%+8px)] left-0")} style={{ background: "var(--pd-solid)" }}>
              <SeletorEsquema colunas={4} rolavel />
            </div>
          )}
          <div className={cn("sb-card flex rounded-2xl p-1.5", recolhido ? "flex-col items-center gap-0.5 !p-1" : "items-center justify-between")}>
            <button onClick={alternarModo} title={escuro ? "Mudar para tema claro" : "Mudar para tema escuro"} aria-label="Alternar tema claro/escuro" className={cn("sb-btn", recolhido && "!h-8 !w-8")}>
              {escuro ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
            </button>
            <button onClick={() => setPaletaAberta(v => !v)} title="Esquema de cores" aria-label="Esquema de cores" className={cn("sb-btn", paletaAberta && "sb-btn-on", recolhido && "!h-8 !w-8")}>
              <Palette className="h-[18px] w-[18px]" />
            </button>
            {usuario?.perfil === "admin" && (
              <Link to="/painel/estrategia" title="Sala de Estratégia" aria-label="Sala de Estratégia" className={cn("sb-btn", pathname === "/painel/estrategia" && "sb-btn-on", recolhido && "!h-8 !w-8")}>
                <MessagesSquare className="h-[18px] w-[18px]" />
              </Link>
            )}
            {usuario?.perfil === "admin" && (
              <Link to="/painel/admin" title="Administração" aria-label="Administração" className={cn("sb-btn", pathname.startsWith("/painel/admin") && "sb-btn-on", recolhido && "!h-8 !w-8")}>
                <SlidersHorizontal className="h-[18px] w-[18px]" />
              </Link>
            )}
            {usuario?.perfil === "admin" && (
              <Link to="/painel/cargos" title="Cargos e Acessos" aria-label="Cargos e Acessos" className={cn("sb-btn", pathname === "/painel/cargos" && "sb-btn-on", recolhido && "!h-8 !w-8")}>
                <ShieldCheck className="h-[18px] w-[18px]" />
              </Link>
            )}
            {usuario?.perfil === "admin" && (
              <Link to="/painel/configuracoes" title="Configurações" aria-label="Configurações" className={cn("sb-btn", pathname === "/painel/configuracoes" && "sb-btn-on", recolhido && "!h-8 !w-8")}>
                <Settings className="h-[18px] w-[18px]" />
              </Link>
            )}
            <button onClick={logout} title="Sair" aria-label="Sair" className={cn("sb-btn hover:!bg-red-500/15 hover:!text-red-500", recolhido && "!h-8 !w-8")}>
              <LogOut className="h-[18px] w-[18px]" />
            </button>
          </div>
        </div>

        {/* Abrir ticket */}
        {temAcesso("logistica") && (
          recolhido ? (
            <button onClick={abrirModal} title="Abrir Ticket" aria-label="Abrir Ticket"
              className="mx-auto mt-3 flex h-11 w-11 items-center justify-center rounded-full bg-red-600 text-white shadow-lg shadow-red-600/30 transition hover:bg-red-700 active:scale-95">
              <Plus className="h-5 w-5" />
            </button>
          ) : (
            <button onClick={abrirModal} className="sb-card mt-3 flex flex-col items-center gap-1.5 rounded-2xl px-3 py-3 text-center transition hover:shadow-lg active:scale-[0.98]">
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-red-600 text-white shadow-lg shadow-red-600/30"><Plus className="h-6 w-6" /></span>
              <span className="text-sm font-semibold text-gray-900">Abrir ticket</span>
              <span className="text-[10px] text-gray-400">retorno · SLA de 4 dias</span>
            </button>
          )
        )}
      </aside>
      </div>

      {flutuante && grupoAberto && createPortal(
        <>
          <div className="fixed inset-0 z-[60]" onClick={() => setFlutuante(null)} />
          <div role="menu" aria-label={grupoAberto.label} style={{ top: flutuante.top, left: flutuante.left }}
            className="fixed z-[61] w-64 rounded-[26px] border border-white/10 bg-neutral-900/95 p-2 text-white shadow-2xl backdrop-blur-xl">
            <p className="px-3.5 pb-1 pt-2 text-[10px] font-bold uppercase tracking-widest text-white/40">{grupoAberto.label}</p>
            <ul className="space-y-0.5">
              {grupoAberto.itens.map(item => {
                const Icon = item.icon; const on = ehAtivo(item.href);
                if (item.href === "/painel/logistica") {
                  return (
                    <li key={item.modulo + item.href}>
                      <button type="button" role="menuitem" aria-expanded={pastaLog} onClick={() => setPastaLog(v => !v)}
                        className={cn("flex w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-left text-sm font-medium transition", on ? "bg-white/15 text-white" : "text-white/75 hover:bg-white/10 hover:text-white")}>
                        <Icon className="h-[18px] w-[18px] flex-shrink-0" />
                        <span className="flex-1 truncate">{item.label}</span>
                        <ChevronRight className={cn("h-4 w-4 opacity-60 transition-transform", pastaLog && "rotate-90")} />
                      </button>
                      {pastaLog && (
                        <ul className="mb-1 ml-5 mt-0.5 space-y-0.5 border-l border-white/10 pl-2">
                          {LOGISTICA_ABAS.map(a => {
                            const AIcon = a.icon; const ativa = abaLogistica === a.key;
                            return (
                              <li key={a.key}>
                                <Link to="/painel/logistica" search={{ aba: a.key }} onClick={() => setFlutuante(null)}
                                  className={cn("flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] font-medium transition", ativa ? "bg-white/15 text-white" : "text-white/65 hover:bg-white/10 hover:text-white")}>
                                  <AIcon className="h-4 w-4 flex-shrink-0" />
                                  <span className="flex-1 truncate">{a.label}</span>
                                  {ativa && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />}
                                </Link>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </li>
                  );
                }
                return (
                  <li key={item.modulo + item.href}>
                    <Link to={item.href} role="menuitem" onClick={() => setFlutuante(null)}
                      className={cn("flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-medium transition", on ? "bg-white/15 text-white" : "text-white/75 hover:bg-white/10 hover:text-white")}>
                      <Icon className="h-[18px] w-[18px] flex-shrink-0" />
                      <span className="flex-1 truncate">{item.label}</span>
                      {on && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        </>, document.body)}

      {/* Modal Abrir Ticket */}
      {modalAberto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl flex flex-col max-h-[90vh]">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-red-100">
                  <Ticket className="h-4 w-4 text-red-600" />
                </div>
                <div>
                  <p className="text-sm font-bold text-gray-900">Abrir Ticket de Retorno</p>
                  <p className="text-xs text-gray-400">SLA emergencial: 4 dias</p>
                </div>
              </div>
              <button onClick={() => setModalAberto(false)} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="overflow-y-auto px-5 py-4 space-y-4">
              {/* Busca de cliente */}
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1.5">Cliente / Pedido vinculado</label>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400 pointer-events-none" />
                  <input
                    ref={buscaRef}
                    type="text"
                    placeholder="Buscar cliente..."
                    value={form.busca}
                    onChange={e => setForm(f => ({ ...f, busca: e.target.value, pedidoId: "", clienteNome: "", clienteEmail: "" }))}
                    className="w-full rounded-lg border border-gray-200 pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-300"
                  />
                </div>
                {form.busca && !form.pedidoId && (
                  <div className="mt-1 rounded-lg border border-gray-100 bg-white shadow-lg max-h-40 overflow-y-auto">
                    {pedidosFiltrados.length === 0 && (
                      <p className="px-3 py-2 text-xs text-gray-400">Nenhum cliente encontrado</p>
                    )}
                    {pedidosFiltrados.map(p => (
                      <button
                        key={p.id}
                        className="w-full text-left px-3 py-2 hover:bg-red-50 text-sm border-b border-gray-50 last:border-0"
                        onClick={() => setForm(f => ({
                          ...f,
                          busca: p.label,
                          pedidoId: p.origem === "pedido" ? p.id : "",
                          clienteNome: p.label,
                          clienteEmail: p.email ?? "",
                        }))}
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-gray-900">{p.label}</span>
                          {p.origem === "cliente" && (
                            <span className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold bg-blue-100 text-blue-700">Base</span>
                          )}
                        </div>
                        {p.endereco && <span className="block text-xs text-gray-400 truncate">{p.endereco}</span>}
                      </button>
                    ))}
                  </div>
                )}
                {form.clienteNome && form.busca === form.clienteNome && (
                  <p className="mt-1 text-xs text-green-700 font-medium">
                    {form.pedidoId ? `✓ Vinculado ao pedido: ${form.clienteNome}` : `✓ Cliente: ${form.clienteNome}`}
                  </p>
                )}
                {!form.pedidoId && form.busca && (
                  <div className="mt-1.5">
                    <label className="block text-xs text-gray-500 mb-1">Ou informe o nome manualmente:</label>
                    <input
                      type="text"
                      placeholder="Nome do cliente"
                      value={form.clienteNome}
                      onChange={e => setForm(f => ({ ...f, clienteNome: e.target.value }))}
                      className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-300"
                    />
                  </div>
                )}
              </div>

              {/* E-mail do cliente */}
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1.5">
                  E-mail do cliente
                  <span className="ml-1 font-normal text-gray-400">(para confirmação automática)</span>
                </label>
                <input
                  type="email"
                  placeholder="cliente@email.com"
                  value={form.clienteEmail}
                  onChange={e => setForm(f => ({ ...f, clienteEmail: e.target.value }))}
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-300"
                />
                {form.clienteEmail && (
                  <p className="mt-1 text-xs text-green-700">✓ E-mail de confirmação será enviado automaticamente</p>
                )}
                {!form.clienteEmail && (
                  <p className="mt-1 text-xs text-gray-400">Sem e-mail — confirmação não será enviada</p>
                )}
              </div>

              {/* Motivo */}
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1.5">Motivo do contato <span className="text-red-500">*</span></label>
                <textarea
                  rows={3}
                  placeholder="Ex: Porta não fecha corretamente, fechadura travada..."
                  value={form.motivo}
                  onChange={e => setForm(f => ({ ...f, motivo: e.target.value }))}
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-300 resize-none"
                />
              </div>

              {/* Prioridade */}
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1.5">Urgência / Prioridade</label>
                <div className="flex gap-2">
                  {([["alta","Alta","bg-red-100 text-red-700 border-red-300"],["media","Média","bg-yellow-100 text-yellow-700 border-yellow-300"],["baixa","Baixa","bg-gray-100 text-gray-700 border-gray-300"]] as const).map(([v, l, cls]) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setForm(f => ({ ...f, prioridade: v }))}
                      className={cn("flex-1 rounded-lg border px-3 py-2 text-xs font-semibold transition-all", 
                        form.prioridade === v ? cls + " ring-2 ring-offset-1 " + (v === "alta" ? "ring-red-400" : v === "media" ? "ring-yellow-400" : "ring-gray-400") : "border-gray-200 text-gray-500 hover:bg-gray-50"
                      )}
                    >{l}</button>
                  ))}
                </div>
              </div>

              {/* Contato responsável */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1.5">Contato responsável</label>
                  <input
                    type="text"
                    placeholder="Nome"
                    value={form.contatoNome}
                    onChange={e => setForm(f => ({ ...f, contatoNome: e.target.value }))}
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-300"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1.5">&nbsp;</label>
                  <input
                    type="text"
                    placeholder="Telefone"
                    value={form.contatoTel}
                    onChange={e => setForm(f => ({ ...f, contatoTel: e.target.value }))}
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-300"
                  />
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="border-t border-gray-100 px-5 py-4 flex gap-3">
              <button
                onClick={() => setModalAberto(false)}
                className="flex-1 rounded-lg border border-gray-200 px-4 py-2.5 text-sm font-medium text-gray-600 hover:bg-gray-50"
              >
                Cancelar
              </button>
              <button
                onClick={salvarTicket}
                disabled={!form.motivo.trim() || salvando}
                className="flex-1 rounded-lg bg-red-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50 transition-colors"
              >
                {salvando ? "Criando..." : "Criar Ticket"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
