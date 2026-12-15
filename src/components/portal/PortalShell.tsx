import { useEffect, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import {
  Home, Wrench, ClipboardCheck, CalendarDays, LifeBuoy, FolderOpen, Receipt, MessageCircle, MessagesSquare, FlaskConical, UserCog, LayoutGrid,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { usePortalDados } from "@/portal/dadosReais";
import { InstallPrompt } from "./InstallPrompt";
import { SeletorTema } from "./SeletorTema";
import { useTema } from "@/portal/tema";
import { useConversas } from "@/portal/conversas";
import { Sino } from "./Sino";

export const ITENS = [
  { href: "/portal", label: "Início", icon: Home, exato: true },
  { href: "/portal/servicos", label: "Serviços", icon: Wrench },
  { href: "/portal/vistorias", label: "Vistorias", icon: ClipboardCheck },
  { href: "/portal/agendamentos", label: "Agenda", icon: CalendarDays },
  { href: "/portal/conversas", label: "Conversas", icon: MessagesSquare },
  { href: "/portal/chamados", label: "Chamados", icon: LifeBuoy },
  { href: "/portal/documentos", label: "Documentos", icon: FolderOpen },
  { href: "/portal/financeiro", label: "Financeiro", icon: Receipt },
  { href: "/portal/dados", label: "Meus dados", icon: UserCog },
] as const;

export function PortalShell({ children }: { children: React.ReactNode }) {
  const { escuro } = useTema();
  const dados = usePortalDados();
  const { naoLidas } = useConversas();
  const pathname = useRouterState().location.pathname.replace(/\/$/, "") || "/";
  const ativo = (href: string, exato?: boolean) => (exato ? pathname === href : pathname.startsWith(href));
  const [mais, setMais] = useState(false);
  useEffect(() => { setMais(false); }, [pathname]);
  const noServicos = ["/portal/servicos", "/portal/vistorias", "/portal/chamados"].some((h) => ativo(h));

  return (
    <div className={cn("relative isolate flex min-h-[100dvh] bg-gray-50", escuro ? "painel-dark dark" : "bg-[#f6f8f6] text-gray-900")}>
      <div aria-hidden className="pt-ambient" />
      {/* Menu lateral — computador e tablet */}
      <aside className="glass hidden w-60 flex-shrink-0 flex-col md:flex">
        <div className="flex items-center gap-3 border-b border-gray-100 p-5">
          <img src="/icons/portal-icon-192.png" alt="Portibras" className="h-10 w-10 rounded-xl" />
          <div>
            <p className="text-sm font-bold text-gray-900">PORTIBRAS</p>
            <p className="text-xs text-gray-500">Portal do Cliente</p>
          </div>
        </div>
        <nav className="flex-1 space-y-1 p-3">
          {ITENS.map(({ href, label, icon: Icon, ...r }) => (
            <Link
              key={href}
              to={href}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition",
                ativo(href, "exato" in r ? r.exato : false)
                  ? "bg-[#1a6b2f]/25 text-[#1a6b2f] dark:text-[#5eea8a]"
                  : "text-gray-600 hover:bg-gray-100 hover:text-gray-900",
              )}
            >
              <Icon className="h-[18px] w-[18px]" /> {label}
              {href === "/portal/conversas" && naoLidas > 0 && (
                <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-[#1a6b2f] px-1.5 text-[11px] font-bold text-white">{naoLidas}</span>
              )}
            </Link>
          ))}
        </nav>
        <div className="space-y-3 border-t border-gray-100 p-3">
          <div className="flex justify-center"><SeletorTema compacto /></div>
          <Link to="/portal/conversas" search={{ c: "falar" }}
             className="flex items-center justify-center gap-2 rounded-lg bg-[#1a6b2f] px-3 py-2.5 text-sm font-semibold text-white hover:bg-[#218a3a]">
            <MessageCircle className="h-4 w-4" /> Falar com a Portibras
          </Link>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Faixa de demonstração */}
        {dados.demo && <div className="flex items-center justify-center gap-2 bg-amber-400/20 px-4 py-1.5 text-center text-xs font-medium text-amber-800 dark:bg-amber-400/15 dark:text-amber-300">
          <FlaskConical className="h-3.5 w-3.5 flex-shrink-0" />
          Demonstração do layout com dados fictícios. Seu acesso real será liberado em breve.
        </div>}

        {/* Topo */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-white/30 bg-[#f6f8f6]/55 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur-2xl backdrop-saturate-200 dark:border-white/10 dark:bg-[#050806]/45 md:px-8 md:pt-3">
          <div className="flex min-w-0 items-center gap-3">
            <Link to="/portal" className="flex-shrink-0 md:hidden"><img src="/icons/portal-icon-192.png" alt="Início" className="h-9 w-9 rounded-lg" /></Link>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-gray-900">{dados.cliente.nome}</p>
              <p className="truncate text-xs text-gray-500">CNPJ {dados.cliente.cnpj}</p>
            </div>
          </div>
          <div className="flex flex-shrink-0 items-center gap-2">
            <Sino />
          </div>
        </header>

        <main className="flex-1 pb-36 md:pb-0">{children}</main>
      </div>

      {/* Barra inferior — celular: Serviços | Chat | Menu */}
      {mais && (
        <>
          <div className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm md:hidden" onClick={() => setMais(false)} />
          <div className="pt-pop fixed inset-x-3 bottom-[6.5rem] z-50 glass-dark rounded-3xl p-4 text-white md:hidden">
            <div className="grid grid-cols-3 gap-2">
              {ITENS.filter((i) => i.href !== "/portal/conversas").map(({ href, label, icon: Icon, ...r }) => (
                <Link key={href} to={href} className={cn("flex flex-col items-center gap-1.5 rounded-2xl px-2 py-3 text-xs font-medium transition",
                  ativo(href, "exato" in r ? r.exato : false) ? "bg-[#1a6b2f]/40 text-[#5eea8a]" : "bg-white/5 text-white/80 hover:bg-white/10")}>
                  <Icon className="h-5 w-5" /> {label}
                </Link>
              ))}
            </div>
            <div className="mt-4 flex items-center justify-between gap-3 border-t border-white/10 pt-4">
              <span className="text-xs font-medium text-white/60">Aparência</span>
              <SeletorTema />
            </div>
          </div>
        </>
      )}
      {/* Faixa sólida: nada do conteúdo aparece atrás ou em volta da barra */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 bg-gradient-to-t from-[#f6f8f6] via-[#f6f8f6]/85 to-transparent px-4 pt-10 dark:from-[#050806] dark:via-[#050806]/85 md:hidden" style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}>
        <nav className="glass glass-nav pointer-events-auto relative mx-auto flex h-16 max-w-xs items-center justify-between rounded-full px-7">
          <Link to="/portal/servicos" className={cn("flex flex-col items-center gap-0.5 text-[10px] font-semibold", noServicos ? "text-[#1a6b2f] dark:text-[#5eea8a]" : "text-gray-500")}>
            <Wrench className="h-[22px] w-[22px]" /> Serviços
          </Link>
          <Link to="/portal/conversas" search={{ c: undefined }} aria-label="Conversas"
            className={cn("absolute left-1/2 top-0 flex h-[4.25rem] w-[4.25rem] -translate-x-1/2 -translate-y-1/3 items-center justify-center rounded-full bg-gradient-to-br from-[#2fb85f] to-[#1a6b2f] text-white shadow-lg shadow-[#1a6b2f]/40 ring-4 ring-[#f6f8f6] transition active:scale-95 dark:ring-[#050806]")}>
            <MessagesSquare className="h-7 w-7" />
            {naoLidas > 0 && <span className="absolute -right-0.5 top-0 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white ring-2 ring-[#f6f8f6] dark:ring-[#050806]">{naoLidas > 9 ? "9+" : naoLidas}</span>}
          </Link>
          <button type="button" onClick={() => setMais((v) => !v)} aria-expanded={mais}
            className={cn("flex flex-col items-center gap-0.5 text-[10px] font-semibold", mais ? "text-[#1a6b2f] dark:text-[#5eea8a]" : "text-gray-500")}>
            <LayoutGrid className="h-[22px] w-[22px]" /> Menu
          </button>
        </nav>
      </div>

      <InstallPrompt />
    </div>
  );
}
