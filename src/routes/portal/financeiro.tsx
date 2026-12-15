import { createFileRoute } from "@tanstack/react-router";
import { Download } from "lucide-react";
import { Pagina, Cartao, Selo, Vazio, botaoSecundario } from "@/components/portal/ui";
import { brl } from "@/portal/dados";
import { usePortalDados } from "@/portal/dadosReais";

export const Route = createFileRoute("/portal/financeiro")({
  component: Financeiro,
});

const TOM = { "Pago": "verde", "Em aberto": "amarelo", "Vencido": "vermelho" } as const;

function Financeiro() {
  const { cobrancas } = usePortalDados();
  const aberto = cobrancas.filter(c => c.status !== "Pago").reduce((s, c) => s + c.valor, 0);
  return (
    <Pagina titulo="Notas fiscais e boletos" subtitulo="Acompanhe o que está pago e o que vence, e baixe os documentos.">
      <Cartao>
        <p className="text-xs font-medium uppercase tracking-wide text-gray-500">Total em aberto</p>
        <p className="mt-1 text-2xl font-bold text-gray-900">{brl(aberto)}</p>
      </Cartao>
      {cobrancas.length === 0 && <Vazio texto="Nenhuma nota fiscal ou boleto por aqui ainda." />}
      <div className="space-y-3">
        {cobrancas.map(c => (
          <Cartao key={c.id}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-gray-900">{c.ref}</p>
                <p className="mt-0.5 text-xs text-gray-500">{c.tipo} · vence em {c.venc}</p>
              </div>
              <div className="flex items-center gap-3">
                <p className="text-sm font-semibold text-gray-900">{brl(c.valor)}</p>
                <Selo tom={TOM[c.status]}>{c.status}</Selo>
                <button disabled aria-label="Baixar" className={botaoSecundario + " !px-2.5"}><Download className="h-4 w-4" /></button>
              </div>
            </div>
          </Cartao>
        ))}
      </div>
    </Pagina>
  );
}
