import { createFileRoute, Outlet, useLocation, useNavigate } from "@tanstack/react-router";
import { moduloDaRota } from "@/lib/modulos";
import { useFuncionalidades } from "@/lib/funcionalidades";
import { useEffect, useMemo, useRef, type CSSProperties } from "react";
import { useAuth } from "@/hooks/useAuth";
import { PainelSidebar } from "@/components/painel/PainelSidebar";
import { MobileNav } from "@/components/painel/MobileNav";
import { BarraDoDia } from "@/components/painel/BarraDoDia";
import { TopoPainel } from "@/components/painel/TopoPainel";
import { useTema, aplicarTemaRemoto, varsDoEsquema, fundoDoEsquema } from "@/lib/tema";
import { registrarPreferenciasRemotas, reiniciarPreferencias } from "@/lib/preferencias";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/painel")({
  component: PainelLayout,
  head: () => ({ meta: [{ name: "robots", content: "noindex, nofollow" }] }),
});

function PainelLayout() {
  const { usuario, loading, temAcesso } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  // Página fora do cargo: volta para o painel. Cargos e Configurações são só da administração.
  const moduloExigido = moduloDaRota(pathname);
  const { rotaLigada, carregado: funcCarregadas } = useFuncionalidades();
  const soAdmin = pathname === "/painel/cargos" || pathname === "/painel/configuracoes" || pathname.startsWith("/painel/admin") || pathname === "/painel/contabilidade" || pathname === "/painel/juridico" || pathname === "/painel/estrategia";
  const bloqueada = !!usuario && ((moduloExigido !== null && !temAcesso(moduloExigido)) || (soAdmin && usuario.perfil !== "admin") || (funcCarregadas && !rotaLigada(pathname)));
  useEffect(() => { if (bloqueada) navigate({ to: "/painel" }); }, [bloqueada, navigate]);
  const mainRef = useRef<HTMLElement>(null);
  const { escuro, acento } = useTema();
  const varsTema = useMemo(() => varsDoEsquema(acento, escuro), [acento, escuro]);
  // fundo da área da barra de status / sobra de rolagem acompanha o esquema escolhido
  useEffect(() => {
    const raiz = document.documentElement, fundo = fundoDoEsquema(acento, escuro);
    raiz.style.setProperty("--tm-bg", fundo);
    const meta = document.querySelector('meta[name="theme-color"]'); const antes = meta?.getAttribute("content") ?? null;
    meta?.setAttribute("content", fundo);
    return () => { raiz.style.removeProperty("--tm-bg"); if (meta && antes !== null) meta.setAttribute("content", antes); };
  }, [acento, escuro]);

  // Tabelas viram "cards" no celular: cada célula recebe o nome da coluna (data-label)
  useEffect(() => {
    const root = mainRef.current;
    if (!root) return;
    let raf = 0;
    const rotular = () => {
      root.querySelectorAll("table").forEach(tb => {
        const ths = Array.from(tb.querySelectorAll("thead th"));
        if (!ths.length) return;
        const nomes: string[] = [];
        ths.forEach(th => {
          const span = (th as HTMLTableCellElement).colSpan || 1;
          for (let k = 0; k < span; k++) nomes.push((th.textContent ?? "").trim());
        });
        tb.querySelectorAll("tbody tr").forEach(tr => {
          let i = 0;
          Array.from(tr.children).forEach(td => {
            const nome = nomes[i] ?? "";
            if (td.getAttribute("data-label") !== nome) td.setAttribute("data-label", nome);
            i += (td as HTMLTableCellElement).colSpan || 1;
          });
        });
      });
    };
    const agendar = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(rotular); };
    const mo = new MutationObserver(agendar);
    mo.observe(root, { childList: true, subtree: true });
    agendar();
    return () => { mo.disconnect(); cancelAnimationFrame(raf); };
  }, [loading, usuario]);

  // Preferências do usuário (tema, cor, menu) vêm do cadastro: iguais no celular, iPad e computador
  const usuarioId = usuario?.id;
  useEffect(() => {
    if (!usuario) return;
    reiniciarPreferencias();
    registrarPreferenciasRemotas(usuario.preferencias);
    aplicarTemaRemoto(usuario.preferencias?.tema_modo, usuario.preferencias?.tema_acento);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usuarioId]);

  useEffect(() => {
    if (!loading && !usuario) {
      navigate({ to: "/acesso" });
    }
  }, [usuario, loading, navigate]);

  if (loading) {
    return (
      <div className="painel-dark flex min-h-[100dvh] items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="mx-auto mb-4 h-8 w-8 animate-spin rounded-full border-4 border-[#1a6b2f] border-t-transparent" />
          <p className="text-sm text-gray-500">Carregando…</p>
        </div>
      </div>
    );
  }

  if (!usuario) return null;

  return (
    <div data-acento={acento} style={varsTema as CSSProperties} className={cn("painel-tema painel-shell flex h-[calc(100dvh-env(safe-area-inset-top,0px))] flex-col overflow-hidden bg-gray-50", escuro && "painel-dark")}>
      {/* Faixa do topo: logo, dias do ano, tempo, perfil e usuários online */}
      <TopoPainel />
      <div className="flex min-h-0 flex-1">
        {/* Sidebar — tablet (só ícones) e computador */}
        <div className="hidden md:flex">
          <PainelSidebar />
        </div>
        {/* painel-main: base das regras responsivas em styles.css */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Tarefas de hoje sempre à mão (só para quem está vinculado no Meu Dia) */}
          {pathname !== "/painel/meu-dia" && <BarraDoDia />}
          <main ref={mainRef} className="painel-main min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain pb-[calc(6.25rem+env(safe-area-inset-bottom,0px))] md:pb-0">
            {bloqueada ? null : <Outlet />}
          </main>
        </div>
      </div>
      {/* Barra flutuante — apenas no celular */}
      <MobileNav />
    </div>
  );
}
