import { Link, useRouterState } from "@tanstack/react-router";
import {
  LayoutDashboard, Crosshair,
  Users,
  FileText,
  Calculator,
  Package,
  Wrench,
  DollarSign,
  UserCog,
  LogOut,
  BookOpen,
  Building2,
  GitBranch,
  Target,
  Compass,
  Megaphone,
  Settings,
  LayoutGrid,
  Globe,
  X,
  Trophy, Award, ShieldCheck, SlidersHorizontal, MessagesSquare,
  CalendarDays, History,
} from "lucide-react";
import { Palette } from "lucide-react";
import { SeletorEsquema } from "@/components/painel/SeletorEsquema";
import { useState, useEffect } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useFuncionalidades } from "@/lib/funcionalidades";
import { PERFIS } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { agruparPorSetor } from "@/lib/menuSetores";
import { VISAO_DO_PERFIL } from "@/lib/visoes";

// Candidatos para a barra de baixo, em ordem de prioridade.
// Mostramos os 4 primeiros que o perfil do usuário pode acessar.
const BARRA_ITENS = [
  { modulo: "dashboard",  label: "Meu Dia",    href: "/painel/meu-dia",    icon: LayoutDashboard },
  { modulo: "dashboard",  label: "Início",     href: "/painel",            icon: LayoutDashboard },
  { modulo: "logistica",  label: "Logística",  href: "/painel/logistica",  icon: Package },
  { modulo: "crm",        label: "CRM",        href: "/painel/crm",        icon: Users },
  { modulo: "contratos",  label: "Contratos",  href: "/painel/contratos",  icon: FileText },
  { modulo: "financeiro", label: "Financeiro", href: "/painel/financeiro", icon: DollarSign },
  { modulo: "orcamentos", label: "Orçamentos", href: "/painel/orcamentos", icon: Calculator },
];

// Menu completo (mesmos itens da sidebar do computador)
const MENU_ITENS = [
  { modulo: "dashboard",   label: "Meu Dia",           href: "/painel/meu-dia",       icon: LayoutDashboard },
  { modulo: "dashboard",   label: "Dashboard",         href: "/painel",               icon: LayoutDashboard },
  { modulo: "meritos",     label: "Ranking",           href: "/painel/ranking",       icon: Trophy },
  { modulo: "meritos",     label: "Premiação",         href: "/painel/premiacao",     icon: Award },
  { modulo: "dashboard",   label: "Metas & KPIs",      href: "/painel/metas",         icon: Target },
  { modulo: "crm",         label: "CRM",     href: "/painel/crm",           icon: Users },
  { modulo: "hunter",      label: "Hunter",            href: "/painel/hunter",        icon: Target },
  { modulo: "crm",         label: "Clientes",          href: "/painel/clientes",      icon: Building2 },
  { modulo: "crm",         label: "Máquina de Clientes", href: "/painel/maquina-clientes", icon: Crosshair },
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

export function MobileNav() {
  const { usuario, logout, temAcesso } = useAuth();
  const routerState = useRouterState();
  const pathname = routerState.location.pathname;
  const [menuAberto, setMenuAberto] = useState(false);
  const [aparencia, setAparencia] = useState(false);

  // Fecha o menu ao navegar
  useEffect(() => { setMenuAberto(false); }, [pathname]);

  // Trava o scroll do fundo com o menu aberto
  useEffect(() => {
    document.body.style.overflow = menuAberto ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [menuAberto]);

  const { rotaLigada } = useFuncionalidades();
  const barra = BARRA_ITENS.filter(i => temAcesso(i.modulo) && rotaLigada(i.href)).slice(0, 4);
  const menu = MENU_ITENS.filter(i => temAcesso(i.modulo) && rotaLigada(i.href));

  function isAtivo(href: string) {
    return href === "/painel" ? pathname === "/painel" : pathname.startsWith(href);
  }
  const algumaDaBarraAtiva = barra.some(i => isAtivo(i.href));

  return (
    <>
      {/* Barra flutuante (vidro escuro) — só no celular */}
      <nav
        aria-label="Navegação principal"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex items-center justify-center gap-2.5 px-4 md:hidden"
        style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom, 0px))" }}
      >
        <div className="pointer-events-auto flex items-center gap-1 rounded-full border border-white/10 bg-[#0d1710]/85 p-1.5 shadow-[0_10px_30px_-8px_rgba(0,0,0,0.55)] backdrop-blur-xl">
          {barra.map(item => {
            const Icon = item.icon;
            const ativo = isAtivo(item.href);
            return (
              <Link
                key={item.href}
                to={item.href}
                aria-label={item.label}
                aria-current={ativo ? "page" : undefined}
                className={cn(
                  "flex h-11 items-center justify-center gap-2 rounded-full text-[13px] font-semibold transition-all duration-200 active:scale-95",
                  ativo
                    ? "bg-white/14 px-4 text-[color:var(--ac-soft)]"
                    : "w-11 text-white/60"
                )}
              >
                <Icon className="h-5 w-5 flex-shrink-0" strokeWidth={ativo ? 2.4 : 2} />
                {ativo && <span>{item.label}</span>}
              </Link>
            );
          })}
        </div>

        {/* Botão redondo de menu, separado da barra */}
        <button
          type="button"
          onClick={() => setMenuAberto(true)}
          aria-label="Abrir menu"
          className={cn(
            "pointer-events-auto flex h-14 w-14 flex-shrink-0 items-center justify-center rounded-full border border-white/10 bg-[#0d1710]/85 shadow-[0_10px_30px_-8px_rgba(0,0,0,0.55)] backdrop-blur-xl transition-transform active:scale-95",
            !algumaDaBarraAtiva ? "text-[color:var(--ac-soft)]" : "text-white/70"
          )}
        >
          <LayoutGrid className="h-5 w-5" />
        </button>
      </nav>

      {/* Menu completo — folha que sobe de baixo */}
      {menuAberto && (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div
            className="absolute inset-0 bg-black/50 backdrop-blur-sm"
            onClick={() => setMenuAberto(false)}
          />
          <div
            className="absolute inset-x-0 bottom-0 flex max-h-[88dvh] flex-col rounded-t-[28px] bg-[#0d1710] text-white shadow-2xl"
            style={{ paddingBottom: "max(16px, env(safe-area-inset-bottom, 0px))" }}
          >
            <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-white/20" />

            <div className="flex items-center justify-between px-5 pb-3 pt-3">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-[#1a6b2f] text-sm font-bold">
                  {usuario?.nome?.charAt(0).toUpperCase() ?? "P"}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{usuario?.nome ?? "PORTIBRAS"}</p>
                  {usuario && (
                    <p className="text-xs text-white/50">{usuario.perfil === "admin" ? PERFIS.admin.label : (usuario.cargo?.nome ?? PERFIS[usuario.perfil]?.label)}</p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMenuAberto(false)}
                aria-label="Fechar menu"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white/80 active:scale-95"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 overflow-y-auto px-4 pb-3 pt-1">
              {agruparPorSetor(menu, usuario?.cargo?.ativo ? usuario.cargo.visao : usuario ? VISAO_DO_PERFIL[usuario.perfil] : null).map(g => (
                <div key={g.id} className="col-span-2">
                  <p className="mb-1.5 mt-1 px-1 text-[11px] font-bold uppercase tracking-wide text-white/40">{g.label}</p>
                  <div className="grid grid-cols-2 gap-2.5">
                    {g.itens.map((item, idx) => {
                      const Icon = item.icon;
                      const ativo = isAtivo(item.href);
                      return (
                        <Link
                          key={`${item.href}-${idx}`}
                          to={item.href}
                          className={cn(
                            "flex min-h-[72px] flex-col justify-between rounded-2xl border p-3.5 transition-colors active:scale-[0.98]",
                            ativo
                              ? "border-[#5eea8a]/40 bg-[#5eea8a]/12 text-[color:var(--ac-soft)]"
                              : "border-white/8 bg-white/[0.06] text-white/90"
                          )}
                        >
                          <Icon className="h-5 w-5" />
                          <span className="mt-2 text-[13px] font-semibold leading-tight">{item.label}</span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            {aparencia && (
              <div className="mx-4 mb-2.5 max-h-[45dvh] overflow-y-auto rounded-2xl bg-white p-3 text-gray-800">
                <SeletorEsquema colunas={4} />
              </div>
            )}
            <div className="flex flex-wrap gap-2.5 px-4 pt-1">
              <button
                type="button"
                onClick={() => setAparencia(v => !v)}
                className={cn("flex flex-1 items-center justify-center gap-2 rounded-2xl py-3 text-sm font-medium active:scale-[0.98]", aparencia ? "bg-white/20 text-white" : "bg-white/[0.06] text-white/80")}
              >
                <Palette className="h-4 w-4" /> Aparência
              </button>
              {usuario?.perfil === "admin" && (
                <Link
                  to="/painel/admin"
                  className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-white/[0.06] py-3 text-sm font-medium text-white/80 active:scale-[0.98]"
                >
                  <SlidersHorizontal className="h-4 w-4" /> Administração
                </Link>
              )}
              {usuario?.perfil === "admin" && (
                <Link
                  to="/painel/estrategia"
                  className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-white/[0.06] py-3 text-sm font-medium text-white/80 active:scale-[0.98]"
                >
                  <MessagesSquare className="h-4 w-4" /> Estratégia
                </Link>
              )}
              {usuario?.perfil === "admin" && (
                <Link
                  to="/painel/configuracoes"
                  className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-white/[0.06] py-3 text-sm font-medium text-white/80 active:scale-[0.98]"
                >
                  <Settings className="h-4 w-4" /> Configurações
                </Link>
              )}
              <button
                type="button"
                onClick={() => { setMenuAberto(false); logout(); }}
                className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-red-500/15 py-3 text-sm font-medium text-red-300 active:scale-[0.98]"
              >
                <LogOut className="h-4 w-4" /> Sair
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
