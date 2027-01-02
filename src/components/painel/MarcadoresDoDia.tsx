import { Link } from "@tanstack/react-router";
import { KeyRound, ListChecks } from "lucide-react";
import { cn } from "@/lib/utils";
import { CONTATOS, parte } from "@/lib/meuDia";
import { useHoje } from "@/lib/meuDiaHoje";

const verde = "!bg-emerald-600 !text-white";

// Dois marcadores na faixa do topo: todas as tarefas do dia e a tarefa-chave da função.
export function MarcadoresDoDia() {
  const { pessoa, tarefas, servicos } = useHoje();
  if (!pessoa) return null;

  const feitas = tarefas.filter((t) => parte(t) >= 1).length;
  // Chave da Marília: contatos com clientes (pode passar da meta). Chave do Rafael: serviços da agenda.
  let nome = "Chave", feito = 0, meta = 0;
  if (pessoa === "marilia") {
    const c = tarefas.filter((t) => t.alvo && CONTATOS.includes(t.tipo));
    nome = "Contatos"; feito = c.reduce((s, t) => s + t.feito, 0); meta = c.reduce((s, t) => s + t.alvo!, 0);
  } else if (servicos.length) {
    nome = "Execuções"; meta = servicos.length;
    feito = tarefas.some((t) => t.tipo === "execucao" && parte(t) >= 1) ? meta : servicos.filter((s) => s.status === "Concluído").length;
  }

  return (
    <>
      <Link to="/painel/meu-dia" className={cn("topo-chip whitespace-nowrap", feitas === tarefas.length && verde)} title="Tarefas concluídas hoje">
        <ListChecks className="h-3.5 w-3.5" />
        <span className="max-sm:hidden">Tarefas&nbsp;</span><b>{tarefas.length ? `${feitas}/${tarefas.length}` : "ok"}</b>
      </Link>
      <Link to="/painel/meu-dia" className={cn("topo-chip whitespace-nowrap", feito >= meta && verde)} title="Tarefa-chave de hoje">
        <KeyRound className="h-3.5 w-3.5" />
        <span className="max-sm:hidden">{nome}&nbsp;</span><b>{meta ? `${feito}/${meta}` : "ok"}</b>
        {meta > 0 && feito > meta && <span className="max-sm:hidden">&nbsp;(+{feito - meta})</span>}
      </Link>
    </>
  );
}
