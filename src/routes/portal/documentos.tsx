import { createFileRoute } from "@tanstack/react-router";
import { Download, FileText } from "lucide-react";
import { Pagina, Cartao, Selo, Vazio, botaoSecundario } from "@/components/portal/ui";
import { usePortalDados } from "@/portal/dadosReais";

export const Route = createFileRoute("/portal/documentos")({
  component: Documentos,
});

const TOM = { Garantia: "verde", Contrato: "azul", Certificado: "amarelo", Laudo: "neutro" } as const;

function Documentos() {
  const { documentos } = usePortalDados();
  return (
    <Pagina titulo="Certificados e documentação" subtitulo="Garantias, contratos e laudos do seu condomínio, sempre disponíveis para baixar.">
      {documentos.length === 0 && <Vazio texto="Nenhum documento disponível ainda." />}
      <div className="space-y-3">
        {documentos.map(d => (
          <Cartao key={d.id}>
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <FileText className="h-5 w-5 flex-shrink-0 text-[#1a6b2f] dark:text-[#5eea8a]" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-gray-900">{d.nome}</p>
                  <p className="mt-0.5 text-xs text-gray-500">{d.data}</p>
                </div>
              </div>
              <div className="flex flex-shrink-0 items-center gap-2">
                <Selo tom={TOM[d.categoria]}>{d.categoria}</Selo>
                <button disabled aria-label="Baixar" className={botaoSecundario + " !px-2.5"}><Download className="h-4 w-4" /></button>
              </div>
            </div>
          </Cartao>
        ))}
      </div>
    </Pagina>
  );
}
