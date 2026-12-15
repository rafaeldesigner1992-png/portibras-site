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

const PRINCIPAIS: string[] = ["/portal", "/portal/servicos", "/portal/conversas", "/portal/documentos"];

export function PortalShell({ children }: { children: React.ReactNode }) {
  const { escuro } = useTema();
  const dados = usePortalDados();
  const { naoLidas } = useConversas();
  const pathname = useRouterState().location.pathname.replace(/\/$/, "") || "/";
  const ativo = (href: string, exato?: boolean) => (exato ? pathname === href : pathname.startsWith(href));
  const [mais, setMais] = useState(false);
  useEffect(() => { setMais(false); }, [pathname]);
  const emMais = !PRINCIPAIS.some((h) => ativo(h, h === "/portal"));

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
              <p className="line-clamp-2 text-sm font-semibold leading-tight text-gray-900">{dados.cliente.nome}</p>
              <p className="truncate text-xs text-gray-500">CNPJ {dados.cliente.cnpj}</p>
            </div>
          </div>
          <div className="flex flex-shrink-0 items-center gap-2">
            <Sino />
          </div>
        </header>

        <main className="flex-1 pb-32 md:pb-0">{children}</main>
      </div>

      {/* Barra inferior flutuante — celular */}
      {mais && (
        <>
          <div className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm md:hidden" onClick={() => setMais(false)} />
          <div className="pt-pop fixed inset-x-3 bottom-[5.75rem] z-50 rounded-3xl border border-white/10 bg-[#101612]/95 p-4 text-white shadow-2xl backdrop-blur-xl md:hidden">
            <div className="grid grid-cols-3 gap-2">
              {ITENS.filter((i) => !PRINCIPAIS.includes(i.href)).map(({ href, label, icon: Icon }) => (
                <Link key={href} to={href} className={cn("flex flex-col items-center gap-2 rounded-2xl px-2 py-3.5 text-xs font-medium transition",
                  ativo(href) ? "bg-[#1a6b2f]/40 text-[#5eea8a]" : "bg-white/5 text-white/80 hover:bg-white/10")}>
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
      <nav className="fixed inset-x-3 bottom-3 z-40 md:hidden" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
        <div className="mx-auto flex max-w-md items-center justify-around rounded-[28px] border border-gray-200 bg-white/90 px-2 py-2 shadow-2xl backdrop-blur-xl dark:border-white/10 dark:bg-[#101612]/90">
          {ITENS.filter((i) => PRINCIPAIS.includes(i.href)).map(({ href, label, icon: Icon, ...r }) => {
            const on = ativo(href, "exato" in r ? r.exato : false);
            return (
              <Link key={href} to={href} className={cn("flex min-w-[3.75rem] flex-col items-center gap-0.5 rounded-2xl px-2 py-1.5 text-[10px] font-semibold transition", on ? "text-[#1a6b2f] dark:text-[#5eea8a]" : "text-gray-500")}>
                <span className={cn("relative flex h-8 w-11 items-center justify-center rounded-2xl transition", on && "bg-[#1a6b2f]/15")}>
                  <Icon className="h-5 w-5" />
                  {href === "/portal/conversas" && naoLidas > 0 && (
                    <span className="absolute right-0.5 top-0 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[9px] font-bold text-white">{naoLidas > 9 ? "9+" : naoLidas}</span>
                  )}
                </span>
                {label}
              </Link>
            );
          })}
          <button type="button" onClick={() => setMais((v) => !v)} aria-expanded={mais}
            className={cn("flex min-w-[3.75rem] flex-col items-center gap-0.5 rounded-2xl px-2 py-1.5 text-[10px] font-semibold transition", mais || emMais ? "text-[#1a6b2f] dark:text-[#5eea8a]" : "text-gray-500")}>
            <span className={cn("flex h-8 w-11 items-center justify-center rounded-2xl transition", (mais || emMais) && "bg-[#1a6b2f]/15")}><LayoutGrid className="h-5 w-5" /></span>
            Mais
          </button>
        </div>
      </nav>

      <InstallPrompt />
    </div>
  );
}
