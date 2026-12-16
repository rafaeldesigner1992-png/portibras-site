import { createFileRoute, Link } from "@tanstack/react-router";
import {
  CalendarDays, LifeBuoy, Receipt, ShieldCheck, Wrench, ArrowRight, MessagesSquare, ClipboardCheck, FolderOpen, MessageCircle, Sparkles,
} from "lucide-react";
import { brl } from "@/portal/dados";
import { usePortalDados } from "@/portal/dadosReais";
import { useConversas } from "@/portal/conversas";
import { cn } from "@/lib/utils";
import { Anel, BrilhoPilula, PILULA } from "@/components/portal/Anel";

export const Route = createFileRoute("/portal/")({
  component: Inicio,
});

const GRADIENTE = "glass-spec relative bg-gradient-to-br from-[#8af5b0]/95 to-[#22b05f]/95 text-[#04210f]";

function Inicio() {
  const { agendamentos, chamados, cobrancas, servicos, andamentos } = usePortalDados();
  const { naoLidas } = useConversas();
  const proximo = agendamentos[0];
  const abertos = chamados.filter((c) => c.status !== "Resolvido").length;
  const boleto = cobrancas.find((c) => c.status !== "Pago");
  const ultimo = servicos[0];
  const portas = servicos.reduce((n, s) => n + (s.portas || 0), 0);
  const hoje = new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Sao_Paulo" });

  const atalhos = [
    { href: "/portal/servicos", rotulo: "Serviços", icone: Wrench },
    { href: "/portal/vistorias", rotulo: "Vistorias", icone: ClipboardCheck },
    { href: "/portal/agendamentos", rotulo: "Agenda", icone: CalendarDays },
    { href: "/portal/documentos", rotulo: "Documentos", icone: FolderOpen },
    { href: "/portal/financeiro", rotulo: "Financeiro", icone: Receipt },
  ];

  const tiles = [
    { href: "/portal/conversas", icone: MessagesSquare, titulo: "Conversas", valor: naoLidas > 0 ? `${naoLidas} ${naoLidas === 1 ? "nova" : "novas"}` : "Em dia", detalhe: naoLidas > 0 ? "Resposta da equipe" : "Sem mensagens novas", destaque: naoLidas > 0 },
    { href: "/portal/chamados", icone: LifeBuoy, titulo: "Chamados", valor: String(abertos), detalhe: abertos ? "Em andamento" : "Nenhum aberto", destaque: false },
    { href: "/portal/servicos", icone: Wrench, titulo: "Último serviço", valor: ultimo ? ultimo.data : "—", detalhe: ultimo ? `${ultimo.portas} portas atendidas` : "Nenhum ainda", destaque: false },
    { href: "/portal/financeiro", icone: Receipt, titulo: "Financeiro", valor: boleto ? brl(boleto.valor) : "Em dia", detalhe: boleto ? `Vence em ${boleto.venc}` : "Nada em aberto", destaque: !!boleto },
  ];

  const stats: [string, string][] = [
    ["Serviços", String(servicos.length)],
    ["Portas", String(portas)],
    ["Garantia", ultimo?.garantiaAte || "—"],
    ["Chamados", String(abertos)],
  ];

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5 p-4 md:p-8">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 md:text-3xl">Olá!</h1>
        <p className="mt-0.5 text-sm text-gray-500 first-letter:uppercase">{hoje}</p>
      </div>

      {/* Serviço em andamento: percentual */}
      {andamentos.slice(0, 3).map((a) => (
        <Link key={a.id} to="/portal/servicos" className={cn(PILULA, "w-full transition active:scale-[.98]")}>
          <BrilhoPilula cor="#22e58a" />
          <Anel valor={a.percentual} cor="#22e58a" tamanho={64} espessura={7} />
          <span className="min-w-0 flex-1">
            <span className="block text-3xl font-semibold leading-none tracking-tight">{a.percentual}%</span>
            <span className="mt-1 block truncate text-xs text-white/60">{a.titulo}</span>
            <span className="block truncate text-[11px] font-medium text-[#5eea8a]">{a.etapa}</span>
          </span>
          <ArrowRight className="h-4 w-4 flex-shrink-0 text-white/40" />
        </Link>
      ))}

      {/* Destaque: próxima visita + números do condomínio */}
      <Link to="/portal/agendamentos" className={cn("block rounded-[28px] p-5 transition active:scale-[.99]", GRADIENTE)}>
        <div className="flex items-start gap-3">
          <span className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl bg-white/35"><CalendarDays className="h-6 w-6" /></span>
          <div className="min-w-0 flex-1">
            <p className="whitespace-nowrap text-base font-bold leading-tight">Próxima visita</p>
            <p className="mt-0.5 text-xs font-medium opacity-70">{proximo ? `${proximo.tipo} · ${proximo.status}` : "Nenhuma visita agendada"}</p>
          </div>
          <p className="flex-shrink-0 text-lg font-extrabold leading-none">{proximo ? proximo.data : "—"}</p>
        </div>
        <div className="mt-5 grid grid-cols-4 gap-2 border-t border-[#04210f]/15 pt-4 text-center">
          {stats.map(([rot, val]) => (
            <div key={rot}>
              <p className="text-sm font-bold leading-tight sm:text-base">{val}</p>
              <p className="mt-0.5 text-[10px] font-medium opacity-70">{rot}</p>
            </div>
          ))}
        </div>
      </Link>

      {/* Atalhos */}
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0">
        {atalhos.map(({ href, rotulo, icone: Icone }) => (
          <Link key={href} to={href} className="glass relative flex flex-shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold text-gray-700 transition active:scale-95">
            <Icone className="h-3.5 w-3.5 text-[#1a6b2f] dark:text-[#5eea8a]" /> {rotulo}
          </Link>
        ))}
      </div>

      {/* Cartões */}
      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
        {tiles.map(({ href, icone: Icone, titulo, valor, detalhe, destaque }) => (
          <Link key={titulo} to={href}
            className={cn("relative flex min-h-[6.75rem] flex-col justify-between gap-2.5 rounded-3xl p-3.5 transition active:scale-[.98]",
              destaque ? cn(GRADIENTE, "shadow-lg shadow-[#1a6b2f]/20") : "glass")}>
            <Icone className={cn("h-5 w-5", destaque ? "" : "text-[#1a6b2f] dark:text-[#5eea8a]")} />
            <div>
              <p className={cn("text-xs font-medium", destaque ? "opacity-70" : "text-gray-500")}>{titulo}</p>
              <p className={cn("mt-0.5 truncate text-base font-bold", destaque ? "" : "text-gray-900")}>{valor}</p>
              <p className={cn("mt-0.5 truncate text-[11px]", destaque ? "opacity-70" : "text-gray-500")}>{detalhe}</p>
            </div>
          </Link>
        ))}
      </div>

      {/* Convite à conversa */}
      <Link to="/portal/conversas" search={{ c: "falar" }} className="glass relative flex items-center gap-4 rounded-3xl p-4 transition active:scale-[.99]">
        <span className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl bg-[#1a6b2f]/15"><MessageCircle className="h-6 w-6 text-[#1a6b2f] dark:text-[#5eea8a]" /></span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 text-sm font-bold text-gray-900">Precisa de algo? <Sparkles className="h-3.5 w-3.5 text-[#1a6b2f] dark:text-[#5eea8a]" /></span>
          <span className="mt-0.5 block text-xs text-gray-500">Porta com problema, dúvida num laudo ou pedido de visita: fale com a equipe.</span>
        </span>
        <ArrowRight className="h-5 w-5 flex-shrink-0 text-[#1a6b2f] dark:text-[#5eea8a]" />
      </Link>

      <p className="pt-1 text-center text-[11px] text-gray-400"><ShieldCheck className="mr-1 inline h-3 w-3" />Seus dados ficam protegidos e só você e a Portibras têm acesso.</p>
    </div>
  );
}
