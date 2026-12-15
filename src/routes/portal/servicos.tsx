import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { ChevronDown, Download, PlayCircle, ShieldCheck } from "lucide-react";
import { Pagina, Cartao, Selo, Vazio, botaoSecundario } from "@/components/portal/ui";
import { usePortalDados } from "@/portal/dadosReais";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/portal/servicos")({
  component: Servicos,
});

function Servicos() {
  const { servicos } = usePortalDados();
  const [aberto, setAberto] = useState<string | null>(null);

  return (
    <Pagina titulo="Histórico de serviços" subtitulo="Cada serviço executado, com o laudo (DTE), fotos e, quando houver, o vídeo da porta.">
      {servicos.length === 0 && <Vazio texto="Nenhum serviço registrado ainda. Assim que a Portibras concluir um serviço, o laudo aparece aqui." />}
      <div className="space-y-3">
        {servicos.map(s => {
          const sel = aberto === s.id;
          return (
            <Cartao key={s.id} className="p-0 md:p-0">
              <button onClick={() => setAberto(sel ? null : s.id)} className="flex w-full items-center justify-between gap-3 p-4 text-left md:p-5">
                <div className="min-w-0">
                  <p className="text-base font-semibold text-gray-900">Serviço de {s.data}</p>
                  <p className="mt-0.5 truncate text-sm text-gray-500">{s.descricao}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Selo tom="verde">{s.portas} portas</Selo>
                    {s.condenacoes > 0 && <Selo tom="amarelo">{s.condenacoes} condenada(s)</Selo>}
                    {s.videoAte && <Selo tom="azul">Vídeo disponível</Selo>}
                  </div>
                </div>
                <ChevronDown className={cn("h-5 w-5 flex-shrink-0 text-gray-400 transition", sel && "rotate-180")} />
              </button>

              {sel && (
                <div className="space-y-4 border-t border-gray-100 p-4 md:p-5">
                  <dl className="grid gap-3 text-sm sm:grid-cols-3">
                    <div><dt className="text-xs text-gray-500">Técnico</dt><dd className="font-medium text-gray-900">{s.tecnico}</dd></div>
                    <div><dt className="text-xs text-gray-500">Registro</dt><dd className="font-medium text-gray-900">{s.id}</dd></div>
                    <div><dt className="flex items-center gap-1 text-xs text-gray-500"><ShieldCheck className="h-3.5 w-3.5" />Garantia até</dt><dd className="font-medium text-gray-900">{s.garantiaAte}</dd></div>
                  </dl>

                  <div className="space-y-2">
                    {s.portasDetalhe.map((p, i) => (
                      <div key={i} className="flex items-center justify-between gap-3 rounded-xl border border-gray-100 bg-gray-50 px-3 py-2.5">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-gray-900">{p.local}</p>
                          <p className="truncate text-xs text-gray-500">{p.servico}: {p.tipo}</p>
                        </div>
                        <Selo tom={p.teste === "OK" ? "verde" : "vermelho"}>Teste {p.teste}</Selo>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    {["Foto antes", "Foto depois"].map(t => (
                      <div key={t} className="flex aspect-video items-center justify-center rounded-xl border border-dashed border-gray-200 text-xs text-gray-500">{t}</div>
                    ))}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button disabled className={botaoSecundario}><Download className="h-4 w-4" /> Baixar laudo (PDF)</button>
                    {s.videoAte ? (
                      <button disabled className={botaoSecundario}><PlayCircle className="h-4 w-4" /> Ver vídeo · disponível até {s.videoAte}</button>
                    ) : (
                      <span className="self-center text-xs text-gray-500">Sem vídeo neste serviço.</span>
                    )}
                  </div>
                </div>
              )}
            </Cartao>
          );
        })}
      </div>
    </Pagina>
  );
}
