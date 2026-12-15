import { createFileRoute } from "@tanstack/react-router";
import { Download, Info } from "lucide-react";
import { Pagina, Cartao, Selo, Vazio, botaoSecundario } from "@/components/portal/ui";
import { usePortalDados } from "@/portal/dadosReais";

export const Route = createFileRoute("/portal/vistorias")({
  component: Vistorias,
});

function Vistorias() {
  const visiveis = usePortalDados().vistorias.filter(v => v.status === "Aprovado");
  return (
    <Pagina titulo="Vistorias técnicas" subtitulo="Laudos (DTS) conforme a NBR 11.742, liberados depois da revisão da nossa equipe.">
      {visiveis.length === 0 ? (
        <Vazio texto="Nenhuma vistoria liberada ainda." />
      ) : (
        <div className="space-y-3">
          {visiveis.map(v => (
            <Cartao key={v.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-base font-semibold text-gray-900">{v.laudo} · {v.data}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Selo tom="verde">{v.conformes} conformes</Selo>
                    <Selo tom={v.naoConformes ? "amarelo" : "verde"}>{v.naoConformes} não conformes</Selo>
                  </div>
                </div>
                <button disabled className={botaoSecundario}><Download className="h-4 w-4" /> Baixar laudo</button>
              </div>
            </Cartao>
          ))}
        </div>
      )}
      <p className="flex items-start gap-2 text-xs text-gray-500"><Info className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" /> Vistorias em revisão não aparecem aqui. Você é avisado quando o laudo for aprovado.</p>
    </Pagina>
  );
}
