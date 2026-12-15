import { Link, useRouterState } from "@tanstack/react-router";
import {
  Home, Wrench, ClipboardCheck, CalendarDays, LifeBuoy, FolderOpen, Receipt, MessageCircle, MessagesSquare, FlaskConical, UserCog,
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

  return (
    <div className={cn("flex min-h-[100dvh] bg-gray-50", escuro ? "painel-dark dark" : "bg-[#f6f8f6] text-gray-900")}>
      {/* Menu lateral — computador e tablet */}
      <aside className="hidden w-60 flex-shrink-0 flex-col border-r border-gray-200 bg-white md:flex">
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
        <header className="flex items-center justify-between gap-3 border-b border-gray-200 px-4 py-3 md:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <img src="/icons/portal-icon-192.png" alt="Portibras" className="h-9 w-9 flex-shrink-0 rounded-lg md:hidden" />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-gray-900">{dados.cliente.nome}</p>
              <p className="truncate text-xs text-gray-500">CNPJ {dados.cliente.cnpj}</p>
            </div>
          </div>
          <div className="flex flex-shrink-0 items-center gap-2">
            <div className="md:hidden"><SeletorTema compacto /></div>
            <Sino />
            <Link to="/portal/conversas" search={{ c: "falar" }} aria-label="Falar com a Portibras"
               className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#1a6b2f] text-white md:hidden">
              <MessageCircle className="h-4 w-4" />
            </Link>
          </div>
        </header>

        <main className="flex-1 pb-24 md:pb-0">{children}</main>
      </div>

      {/* Barra inferior — celular */}
      <nav className="fixed inset-x-0 bottom-0 z-40 flex overflow-x-auto border-t border-gray-200 bg-white/95 dark:bg-[#0a110c]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        {ITENS.map(({ href, label, icon: Icon, ...r }) => (
          <Link
            key={href}
            to={href}
            className={cn(
              "flex min-w-[4.5rem] flex-1 flex-col items-center gap-0.5 px-2 py-2 text-[11px] font-medium",
              ativo(href, "exato" in r ? r.exato : false) ? "text-[#1a6b2f] dark:text-[#5eea8a]" : "text-gray-500",
            )}
          >
            <span className="relative">
              <Icon className="h-5 w-5" />
              {href === "/portal/conversas" && naoLidas > 0 && (
                <span className="absolute -right-2 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[9px] font-bold text-white">{naoLidas > 9 ? "9+" : naoLidas}</span>
              )}
            </span>
            {label}
          </Link>
        ))}
      </nav>

      <InstallPrompt />
    </div>
  );
}
