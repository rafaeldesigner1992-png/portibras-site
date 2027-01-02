// Partes pesadas da Logística carregadas só quando a aba/tela é aberta (desempenho).
// Mesmos nomes e mesmas propriedades dos componentes originais: quem usa não precisa mudar.
import { lazy, Suspense, type ComponentProps, type ComponentType } from "react";

const Carregando = () => <div className="p-4 text-sm text-slate-400">Carregando…</div>;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function preguicoso<C extends ComponentType<any>>(carregar: () => Promise<{ default: C }>) {
  const L = lazy(carregar);
  return function Preguicoso(props: ComponentProps<C>) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return <Suspense fallback={<Carregando />}><L {...(props as any)} /></Suspense>;
  };
}

export const ExecucoesAba = preguicoso(() => import("./ExecucoesAba").then(m => ({ default: m.ExecucoesAba })));
export const AFazerAba = preguicoso(() => import("./AFazerAba").then(m => ({ default: m.AFazerAba })));
export const GanttEntregas = preguicoso(() => import("./GanttEntregas").then(m => ({ default: m.GanttEntregas })));
export const AgenteLogistica = preguicoso(() => import("./AgenteLogistica").then(m => ({ default: m.AgenteLogistica })));
export const ConsumiveisCompras = preguicoso(() => import("./ConsumiveisCompras").then(m => ({ default: m.ConsumiveisCompras })));
export const MateriaisServico = preguicoso(() => import("./MateriaisServico").then(m => ({ default: m.MateriaisServico })));
export const CompraRateio = preguicoso(() => import("./CompraRateio").then(m => ({ default: m.CompraRateio })));
export const ItensCompra = preguicoso(() => import("./CompraRateio").then(m => ({ default: m.ItensCompra })));
export const PagamentoCompra = preguicoso(() => import("./CompraRateio").then(m => ({ default: m.PagamentoCompra })));
