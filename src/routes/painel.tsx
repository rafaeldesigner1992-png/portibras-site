import { createFileRoute, Outlet, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { useAuth } from "@/hooks/useAuth";
import { PainelSidebar } from "@/components/painel/PainelSidebar";
import { MobileNav } from "@/components/painel/MobileNav";

export const Route = createFileRoute("/painel")({
  component: PainelLayout,
});

function PainelLayout() {
  const { usuario, loading } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!loading && !usuario) {
      navigate({ to: "/acesso" });
    }
  }, [usuario, loading, navigate]);

  if (loading) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="mx-auto mb-4 h-8 w-8 animate-spin rounded-full border-4 border-[#1a6b2f] border-t-transparent" />
          <p className="text-sm text-gray-500">Carregando…</p>
        </div>
      </div>
    );
  }

  if (!usuario) return null;

  return (
    <div className="flex h-[calc(100dvh-env(safe-area-inset-top,0px))] overflow-hidden bg-gray-50">
      {/* Sidebar — tablet (só ícones) e computador */}
      <div className="hidden md:flex">
        <PainelSidebar />
      </div>
      {/* painel-main: base das regras responsivas em styles.css */}
      <main className="painel-main min-w-0 flex-1 overflow-y-auto overscroll-contain pb-[calc(6.25rem+env(safe-area-inset-bottom,0px))] md:pb-0">
        <Outlet />
      </main>
      {/* Barra flutuante — apenas no celular */}
      <MobileNav />
    </div>
  );
}
