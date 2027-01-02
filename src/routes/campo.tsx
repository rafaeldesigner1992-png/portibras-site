import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { CalendarDays, ClipboardList, CloudOff, Hammer, Loader2, RefreshCw, Trophy, Wifi } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";
import { processarArquivamentos } from "@/lib/campoRelatorio";
import { baixarAgenda, baixarDoServidor, cachearClientes, listarPendencias, pendentes, sincronizar, type ClienteCache } from "@/lib/campoOffline";
import { Agenda, useCompromissos } from "@/components/campo/Agenda";
import { OsAbertas } from "@/components/campo/OsAbertas";
import { Execucao } from "@/components/campo/Execucao";
import { Ranking } from "@/components/campo/Ranking";
import { hojeISO } from "@/lib/campoIniciar";

export const Route = createFileRoute("/campo")({ component: CampoApp });

type Aba = "agenda" | "os" | "execucao" | "ranking";

function CampoApp() {
  const { usuario, loading, temAcesso } = useAuth();
  const navigate = useNavigate();
  const [aba, setAba] = useState<Aba>("agenda");
  const [online, setOnline] = useState(typeof navigator === "undefined" ? true : navigator.onLine);
  const [pend, setPend] = useState(0);
  const [listaPend, setListaPend] = useState<string[]>([]);
  const [verPend, setVerPend] = useState(false);
  const [sync, setSync] = useState<"idle" | "enviando" | "erro">("idle");
  const [erroSync, setErroSync] = useState("");
  const [avisoBanco, setAvisoBanco] = useState("");
  const [abrirId, setAbrirId] = useState<string | null>(null);
  const { lista, servicos, recarregar: recarregarComp } = useCompromissos();

  // App próprio: manifesto, ícone e título de "Campo" (instala já abrindo em /campo)
  useEffect(() => {
    const link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    const antes = link?.getAttribute("href") ?? null;
    link?.setAttribute("href", "/campo.webmanifest");
    // Topo sólido (sem faixa borrada do iOS): a área da barra de status tem a mesma cor do cabeçalho
    const tema = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const temaAntes = tema?.getAttribute("content") ?? null;
    tema?.setAttribute("content", "#1a6b2f");
    const htmlBg = document.documentElement.style.background; const bodyBg = document.body.style.background;
    document.documentElement.style.background = "#1a6b2f"; document.body.style.background = "#1a6b2f";
    const tituloAntes = document.title; document.title = "Campo · PORTIBRAS";
    const robots = document.createElement("meta"); robots.name = "robots"; robots.content = "noindex, nofollow"; document.head.appendChild(robots);
    return () => {
      if (link && antes) link.setAttribute("href", antes);
      if (tema && temaAntes) tema.setAttribute("content", temaAntes);
      document.documentElement.style.background = htmlBg; document.body.style.background = bodyBg;
      document.title = tituloAntes; robots.remove();
    };
  }, []);

  useEffect(() => { if (!loading && !usuario) navigate({ to: "/acesso" }); }, [loading, usuario, navigate]);

  const atualizarContagem = useCallback(async () => { setPend(await pendentes()); setListaPend(await listarPendencias().catch(() => [])); await recarregarComp(); }, [recarregarComp]);

  const enviar = useCallback(async () => {
    if (!navigator.onLine) return;
    setSync("enviando");
    const r = await sincronizar();
    if (r.ok) { await processarArquivamentos().catch(() => undefined); await baixarDoServidor().catch(() => undefined); await baixarAgenda().catch(() => undefined); }
    setSync(r.ok ? "idle" : "erro"); setErroSync(r.erro ?? ""); setAvisoBanco(r.aviso ?? "");
    await atualizarContagem();
  }, [atualizarContagem]);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").then(async () => {
        const reg = await navigator.serviceWorker.ready;
        // Os pedaços pesados do PDF agora carregam sob demanda: baixa-os aqui (com internet) para o PDF funcionar offline no campo.
        if (navigator.onLine) await Promise.all([import("jspdf"), import("jspdf-autotable"), import("qrcode-generator"), import("@/lib/campoBandeiras"), import("@/lib/campoCrea"), import("@/lib/campoSelosMocelin")]).catch(() => undefined);
        const urls = Array.from(new Set(performance.getEntriesByType("resource").map(r => r.name).filter(u => u.startsWith(location.origin))));
        reg.active?.postMessage({ type: "cache", urls: [...urls, "/logo-portibras.png", "/campo.webmanifest"] });
      }).catch(() => undefined);
    }
    (async () => {
      await atualizarContagem();
      if (!navigator.onLine) return;
      const todos: ClienteCache[] = [];
      for (let de = 0; de < 20000; de += 1000) {
        const { data, error } = await supabase.from("clientes").select("id, nome, endereco, bairro, cidade, uf, cep").order("nome").range(de, de + 999);
        if (error) break;
        todos.push(...((data ?? []) as ClienteCache[]));
        if (!data || data.length < 1000) break;
      }
      if (todos.length) await cachearClientes(todos);
      await baixarAgenda().catch(() => undefined);
      await enviar();
    })();
    const on = () => { setOnline(true); enviar(); };
    const off = () => setOnline(false);
    const vis = () => { if (document.visibilityState === "visible" && navigator.onLine) enviar(); };
    window.addEventListener("online", on); window.addEventListener("offline", off); document.addEventListener("visibilitychange", vis);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); document.removeEventListener("visibilitychange", vis); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const iniciar = useCallback((id: string) => { setAbrirId(id); setAba("execucao"); atualizarContagem(); }, [atualizarContagem]);
  const consumido = useCallback(() => setAbrirId(null), []);

  if (loading || !usuario) {
    return <div className="flex h-[100dvh] items-center justify-center bg-gray-50"><Loader2 className="h-7 w-7 animate-spin text-[#1a6b2f]" /></div>;
  }

  if (!temAcesso("logistica")) {
    return <div className="flex h-[100dvh] items-center justify-center bg-gray-50 p-8 text-center text-sm text-gray-500">Seu perfil não tem acesso ao app de campo. Fale com o administrador.</div>;
  }

  const hoje = hojeISO();
  const meu = usuario.nome;
  const nHoje = lista.filter(c => c.data === hoje && c.status !== "Cancelado" && c.status !== "Concluído").length;
  const nOs = lista.filter(c => !!c.data && ["Programado", "Em andamento", "Pendente"].includes(c.status)).length;
  const nExec = servicos.filter(s => s.status === "em_andamento").length;

  const abas: { k: Aba; r: string; Icon: typeof CalendarDays; n: number }[] = [
    { k: "agenda", r: "Agenda", Icon: CalendarDays, n: nHoje },
    { k: "os", r: "OS abertas", Icon: ClipboardList, n: nOs },
    { k: "execucao", r: "Em execução", Icon: Hammer, n: nExec },
    { k: "ranking", r: "Ranking", Icon: Trophy, n: 0 },
  ];

  return (
    <div className={cn("flex h-[100dvh] flex-col", aba === "agenda" ? "bg-[#171918]" : "bg-gray-50")}>
      <header className="flex items-center gap-2 bg-[#1a6b2f] px-4 pb-2.5 pt-[calc(env(safe-area-inset-top)+0.625rem)] text-white">
        <img src="/logo-portibras.png" alt="" className="h-6 w-auto brightness-0 invert" />
        <h1 className="mr-auto text-sm font-bold">Campo</h1>
        <span className={cn("flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold", online ? "bg-white/20" : "bg-amber-400 text-amber-950")}>
          {online ? <Wifi className="h-3 w-3" /> : <CloudOff className="h-3 w-3" />}{online ? "Online" : "Offline"}
        </span>
        <button onClick={enviar} disabled={!online || sync === "enviando"} className="flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-1 text-[11px] font-bold disabled:opacity-50">
          {sync === "enviando" ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}{pend > 0 ? `Enviar (${pend})` : "Em dia"}
        </button>
      </header>
      {avisoBanco && <p className="bg-amber-50 px-4 py-2 text-xs text-amber-900">{avisoBanco}</p>}
      {sync === "erro" && <p className="bg-red-50 px-4 py-2 text-xs text-red-700">Não consegui sincronizar: {erroSync}. Seus dados continuam salvos neste aparelho.</p>}

      {pend > 0 && (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900">
          <button onClick={() => setVerPend(v => !v)} className="font-bold underline">{verPend ? "Esconder" : "Ver"} o que falta enviar ({pend})</button>
          {verPend && (
            <ul className="mt-1.5 list-disc space-y-0.5 pl-4">
              {listaPend.length ? listaPend.map((t, n) => <li key={n}>{t}</li>) : <li>Não consegui identificar o item. Toque em Enviar e me mande um print.</li>}
            </ul>
          )}
        </div>
      )}
      <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {aba === "agenda" && <Agenda meuNome={meu} lista={lista} servicos={servicos} onIniciar={iniciar} />}
        {aba === "os" && <OsAbertas meuNome={meu} lista={lista} servicos={servicos} onIniciar={iniciar} />}
        {aba === "ranking" && <Ranking meuNome={meu} online={online} />}
        {/* Mantido montado para não perder o serviço aberto ao trocar de aba */}
        <div className={aba === "execucao" ? "" : "hidden"}>
          <Execucao online={online} usuarioNome={meu} abrirId={abrirId} onAbrirConsumido={consumido} onMudou={atualizarContagem} onEnviar={enviar} />
        </div>
      </main>

      <nav className={cn("grid grid-cols-4 border-t pb-[env(safe-area-inset-bottom)]", aba === "agenda" ? "border-white/10 bg-[#171918]" : "border-gray-200 bg-white")}>
        {abas.map(({ k, r, Icon, n }) => (
          <button key={k} onClick={() => setAba(k)} className={cn("relative flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-semibold", aba === k ? (aba === "agenda" ? "text-[#4fae6c]" : "text-[#1a6b2f]") : "text-gray-400")}>
            <Icon className="h-5 w-5" />{r}
            {n > 0 && <span className="absolute right-1/4 top-1.5 min-w-[16px] rounded-full bg-[#1a6b2f] px-1 text-center text-[10px] font-bold leading-4 text-white">{n}</span>}
          </button>
        ))}
      </nav>
    </div>
  );
}
