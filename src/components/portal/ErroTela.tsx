import { Component, type ReactNode } from "react";

// Se qualquer tela do portal falhar, mostra um aviso com botão de recarregar (em vez de tela em branco).
export class ErroTela extends Component<{ children: ReactNode }, { erro: Error | null }> {
  state = { erro: null as Error | null };
  static getDerivedStateFromError(erro: Error) { return { erro }; }
  componentDidCatch(erro: Error) { console.error("Portal:", erro); }
  render() {
    if (!this.state.erro) return this.props.children;
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 bg-[#050806] p-6 text-center text-white">
        <img src="/icons/portal-icon-192.png" alt="" className="h-16 w-16 rounded-2xl" />
        <p className="text-lg font-bold">Não foi possível abrir o portal</p>
        <p className="max-w-xs text-sm text-white/60">Toque em recarregar. Se continuar, envie um print desta tela para a Portibras.</p>
        <button type="button" onClick={() => location.reload()} className="rounded-full bg-[#1a6b2f] px-6 py-3 text-sm font-semibold">Recarregar</button>
        <p className="max-w-xs break-words text-[10px] text-white/30">{String(this.state.erro.message).slice(0, 160)}</p>
      </div>
    );
  }
}
