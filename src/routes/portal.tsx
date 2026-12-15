import { createFileRoute, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
import { PortalShell } from "@/components/portal/PortalShell";
import { TemaProvider, useTema } from "@/portal/tema";
import { AuthPortalProvider, useAuthPortal } from "@/portal/auth";
import { cn } from "@/lib/utils";
import { portal } from "@/lib/portalClient";
import { DadosProvider } from "@/portal/dadosReais";
import { ConversasProvider } from "@/portal/conversas";
import { ErroTela } from "@/components/portal/ErroTela";

export const Route = createFileRoute("/portal")({
  component: PortalLayout,
});

const TELAS_ABERTAS = ["/portal/entrar", "/portal/vincular"];

function PortalLayout() {
  // O portal tem manifesto próprio (instala já abrindo em /portal) e não deve aparecer em buscadores.
  useEffect(() => {
    const link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    const anterior = link?.getAttribute("href") ?? null;
    link?.setAttribute("href", "/portal.webmanifest");
    const apple = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
    const appleAnterior = apple?.getAttribute("href") ?? null;
    apple?.setAttribute("href", "/icons/portal-apple-touch-icon.png");
    const robots = document.createElement("meta");
    robots.name = "robots";
    robots.content = "noindex, nofollow";
    document.head.appendChild(robots);
    const tituloAnterior = document.title;
    document.title = "Portal do Cliente · PORTIBRAS";
    return () => {
      if (link && anterior) link.setAttribute("href", anterior);
      if (apple && appleAnterior) apple.setAttribute("href", appleAnterior);
      robots.remove();
      document.title = tituloAnterior;
    };
  }, []);

  return (
    <ErroTela>
    <TemaProvider>
      <AuthPortalProvider>
        <DadosProvider>
          <ConversasProvider>
            <Porteiro />
          </ConversasProvider>
        </DadosProvider>
      </AuthPortalProvider>
    </TemaProvider>
    </ErroTela>
  );
}

// Decide quem passa: sem login -> entrar; logado sem CNPJ aprovado -> vincular.
// Sem banco do portal configurado, continua a demonstração.
function Porteiro() {
  const { configurado, carregando, session, aprovados } = useAuthPortal();
  const { escuro } = useTema();
  const nav = useNavigate();
  const pathname = useRouterState().location.pathname.replace(/\/$/, "");
  const aberta = TELAS_ABERTAS.includes(pathname);

  // Registra o uso (métrica de clientes ativos): uma linha por tela aberta, só com CNPJ já aprovado
  const cnpjAtivo = aprovados[0]?.cnpj;
  useEffect(() => {
    if (!portal || !session || !cnpjAtivo || aberta) return;
    void portal.rpc("registrar_acesso", { p_cnpj: cnpjAtivo, p_acao: pathname || "/portal" });
  }, [session, cnpjAtivo, pathname, aberta]);

  const destino = !configurado || carregando ? null : !session ? "/portal/entrar" : aprovados.length === 0 ? "/portal/vincular" : null;

  useEffect(() => {
    if (destino && pathname !== destino && !(destino === "/portal/vincular" && pathname === "/portal/entrar")) nav({ to: destino });
  }, [destino, pathname, nav]);

  if (configurado && carregando) return <div className="min-h-[100dvh]" />;
  if (configurado && destino && !aberta) return null; // evita piscar conteúdo antes do redirecionamento

  if (aberta) {
    return (
      <div className={cn("min-h-[100dvh] bg-gray-50", escuro ? "painel-dark dark" : "bg-[#f6f8f6] text-gray-900")}>
        <Outlet />
      </div>
    );
  }
  return (
    <PortalShell>
      <Outlet />
    </PortalShell>
  );
}
