import { createFileRoute, Link } from "@tanstack/react-router";
import { CalendarDays, LifeBuoy, Receipt, ShieldCheck, Wrench, ArrowRight } from "lucide-react";
import { Pagina, Cartao, Selo } from "@/components/portal/ui";
import { brl } from "@/portal/dados";
import { usePortalDados } from "@/portal/dadosReais";

export const Route = createFileRoute("/portal/")({
  component: Inicio,
});

function Inicio() {
  const { agendamentos, chamados, cobrancas, servicos } = usePortalDados();
  const proximo = agendamentos[0];
  const abertos = chamados.filter(c => c.status !== "Resolvido").length;
  const boleto = cobrancas.find(c => c.status !== "Pago");
  const ultimo = servicos[0];

  const cards = [
    { titulo: "Próxima visita", icone: CalendarDays, destaque: proximo ? `${proximo.data} · ${proximo.hora}` : "—", detalhe: proximo ? `${proximo.tipo} — ${proximo.status}` : "Nenhuma visita agendada", href: "/portal/agendamentos" },
    { titulo: "Chamados abertos", icone: LifeBuoy, destaque: String(abertos), detalhe: abertos ? "Em andamento com nossa equipe" : "Nenhum chamado em aberto", href: "/portal/chamados" },
    { titulo: "Último serviço", icone: Wrench, destaque: ultimo ? ultimo.data : "—", detalhe: ultimo ? `${ultimo.portas} portas atendidas` : "Nenhum serviço registrado ainda", href: "/portal/servicos" },
    { titulo: "Garantia até", icone: ShieldCheck, destaque: ultimo?.garantiaAte || "—", detalhe: ultimo ? "Serviço de " + ultimo.data : "Aparece após o primeiro serviço", href: "/portal/documentos" },
    ...(boleto ? [{ titulo: "Boleto em aberto", icone: Receipt, destaque: brl(boleto.valor), detalhe: `Vence em ${boleto.venc}`, href: "/portal/financeiro" }] : []),
  ];

  return (
    <Pagina titulo="Olá! Bem-vindo ao seu portal" subtitulo="Acompanhe serviços, vistorias, documentos e fale com a Portibras em um só lugar.">
      <div className="grid gap-3 sm:grid-cols-2">
        {cards.map(({ titulo, icone: Icone, destaque, detalhe, href }) => (
          <Link key={titulo} to={href}>
            <Cartao className="h-full transition hover:border-[#1a6b2f]">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium uppercase tracking-wide text-gray-500">{titulo}</p>
                <Icone className="h-5 w-5 text-[#1a6b2f] dark:text-[#5eea8a]" />
              </div>
              <p className="mt-2 text-2xl font-bold text-gray-900">{destaque}</p>
              <p className="mt-1 text-sm text-gray-500">{detalhe}</p>
            </Cartao>
          </Link>
        ))}
      </div>

      <Cartao>
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-gray-900">Precisa de algo?</h2>
          <Selo tom="verde">Atendimento Portibras</Selo>
        </div>
        <p className="mt-2 text-sm text-gray-500">Porta que não fecha, dúvida sobre um laudo ou pedido de visita: abra um chamado e acompanhe a resposta.</p>
        <Link to="/portal/chamados" className="mt-3 inline-flex items-center gap-2 text-sm font-semibold text-[#1a6b2f] dark:text-[#5eea8a]">
          Abrir um chamado <ArrowRight className="h-4 w-4" />
        </Link>
      </Cartao>
    </Pagina>
  );
}
