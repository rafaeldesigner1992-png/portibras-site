import { createFileRoute, Outlet } from "@tanstack/react-router";
import { useEffect } from "react";
import { PortalShell } from "@/components/portal/PortalShell";

export const Route = createFileRoute("/portal")({
  component: PortalLayout,
});

function PortalLayout() {
  // O portal tem manifesto próprio (instala já abrindo em /portal) e não deve aparecer em buscadores.
  useEffect(() => {
    const link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    const anterior = link?.getAttribute("href") ?? null;
    link?.setAttribute("href", "/portal.webmanifest");
    const robots = document.createElement("meta");
    robots.name = "robots";
    robots.content = "noindex, nofollow";
    document.head.appendChild(robots);
    const tituloAnterior = document.title;
    document.title = "Portal do Cliente · PORTIBRAS";
    return () => {
      if (link && anterior) link.setAttribute("href", anterior);
      robots.remove();
      document.title = tituloAnterior;
    };
  }, []);

  return (
    <PortalShell>
      <Outlet />
    </PortalShell>
  );
}
