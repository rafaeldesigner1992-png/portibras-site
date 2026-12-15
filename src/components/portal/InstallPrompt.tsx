import { useEffect, useState } from "react";
import { Download, Share, X, MoreVertical } from "lucide-react";
import { botaoPrimario, botaoSecundario } from "./ui";

const CHAVE = "portal_instalar_dispensado";

type EventoInstalacao = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

function jaInstalado() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

export function InstallPrompt() {
  const [aberto, setAberto] = useState(false);
  const [evento, setEvento] = useState<EventoInstalacao | null>(null);
  const ios = /iphone|ipad|ipod/i.test(typeof navigator !== "undefined" ? navigator.userAgent : "");

  useEffect(() => {
    if (jaInstalado()) return;
    try { if (localStorage.getItem(CHAVE)) return; } catch { /* ignora */ }
    const capturar = (e: Event) => { e.preventDefault(); setEvento(e as EventoInstalacao); };
    window.addEventListener("beforeinstallprompt", capturar);
    const t = setTimeout(() => setAberto(true), 2500);
    return () => { window.removeEventListener("beforeinstallprompt", capturar); clearTimeout(t); };
  }, []);

  function dispensar() {
    try { localStorage.setItem(CHAVE, "1"); } catch { /* ignora */ }
    setAberto(false);
  }

  async function instalar() {
    if (!evento) return;
    await evento.prompt();
    await evento.userChoice;
    dispensar();
  }

  if (!aberto) return null;

  return (
    <div className="fixed inset-x-0 bottom-20 z-50 mx-auto w-[calc(100%-2rem)] max-w-md md:bottom-6 md:right-6 md:left-auto md:mx-0">
      <div className="rounded-2xl border border-gray-200 bg-[#0d1510] p-4 shadow-2xl">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-[#1a6b2f]">
            <Download className="h-5 w-5 text-white" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-gray-900">Instale o portal no seu celular</p>
            <p className="mt-0.5 text-xs text-gray-500">Acesso rápido, como um aplicativo, sem ocupar espaço.</p>
          </div>
          <button onClick={dispensar} aria-label="Fechar" className="rounded-lg p-1 text-gray-400 hover:bg-gray-100">
            <X className="h-4 w-4" />
          </button>
        </div>

        {evento ? (
          <div className="mt-3 flex gap-2">
            <button onClick={instalar} className={botaoPrimario + " flex-1"}>Instalar agora</button>
            <button onClick={dispensar} className={botaoSecundario}>Depois</button>
          </div>
        ) : ios ? (
          <ol className="mt-3 space-y-1.5 text-xs text-gray-600">
            <li className="flex items-center gap-2">1. Toque em <Share className="inline h-4 w-4 text-[#5eea8a]" /> <b>Compartilhar</b> (barra do Safari).</li>
            <li>2. Escolha <b>Adicionar à Tela de Início</b>.</li>
            <li>3. Toque em <b>Adicionar</b>.</li>
          </ol>
        ) : (
          <ol className="mt-3 space-y-1.5 text-xs text-gray-600">
            <li className="flex items-center gap-2">1. Toque em <MoreVertical className="inline h-4 w-4 text-[#5eea8a]" /> no menu do navegador.</li>
            <li>2. Escolha <b>Instalar aplicativo</b> ou <b>Adicionar à tela inicial</b>.</li>
          </ol>
        )}
      </div>
    </div>
  );
}
