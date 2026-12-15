import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { MessageCircle } from "lucide-react";
import { Pagina, Cartao, Selo, Vazio, botaoPrimario } from "@/components/portal/ui";
import { usePortalDados } from "@/portal/dadosReais";
import { useConversas } from "@/portal/conversas";

export const Route = createFileRoute("/portal/chamados")({
  component: Chamados,
});

const TOM_DEMO = { "Aberto": "amarelo", "Em atendimento": "azul", "Resolvido": "verde" } as const;
const ROTULO = { aguardando: "Aberto", em_atendimento: "Em andamento", encerrada: "Concluído" } as const;
const TOM = { aguardando: "amarelo", em_atendimento: "azul", encerrada: "verde" } as const;

// Chamados e solicitações = conversas que a equipe transformou em atendimento formal (com protocolo).
function Chamados() {
  const dados = usePortalDados();
  const { lista } = useConversas();
  const nav = useNavigate();
  const evoluidas = lista.filter((c) => c.evolucao);

  return (
    <Pagina titulo="Chamados e solicitações" subtitulo="Quando uma conversa vira chamado ou solicitação, ela ganha um protocolo e fica acompanhada aqui.">
      <button type="button" onClick={() => nav({ to: "/portal/conversas", search: { c: "falar" } })} className={botaoPrimario}>
        <MessageCircle className="h-4 w-4" /> Falar com a equipe
      </button>

      {dados.demo ? (
        <div className="space-y-3">
          {dados.chamados.map((c) => (
            <Cartao key={c.id}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="text-sm font-medium text-gray-900">{c.assunto}</p>
                <Selo tom={TOM_DEMO[c.status]}>{c.status}</Selo>
              </div>
              <p className="mt-1 text-xs text-gray-500">Aberto em {c.abertoEm}</p>
            </Cartao>
          ))}
        </div>
      ) : evoluidas.length === 0 ? (
        <Vazio texto="Nenhum chamado ou solicitação por enquanto. Comece pela conversa: se precisar de uma visita ou reparo, nossa equipe abre o protocolo para você." />
      ) : (
        <div className="space-y-3">
          {evoluidas.map((c) => (
            <Cartao key={c.id} className="cursor-pointer transition hover:border-[#1a6b2f]/50">
              <div className="flex flex-wrap items-start justify-between gap-2" onClick={() => nav({ to: "/portal/conversas", search: { c: c.id } })}>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-gray-900">{c.assunto}</p>
                  <p className="mt-0.5 text-xs text-gray-500">
                    <span className="font-bold text-[#1a6b2f] dark:text-[#5eea8a]">{c.protocolo}</span> · {c.evolucao === "chamado" ? "Chamado" : "Solicitação"} · aberto em {new Date(c.criado_em).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {c.nao_lidas > 0 && <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#1a6b2f] px-1.5 text-[11px] font-bold text-white">{c.nao_lidas}</span>}
                  <Selo tom={TOM[c.status]}>{ROTULO[c.status]}</Selo>
                </div>
              </div>
              <p className="mt-2 text-xs text-gray-500">Toque para ver a conversa deste atendimento.</p>
            </Cartao>
          ))}
        </div>
      )}
    </Pagina>
  );
}
