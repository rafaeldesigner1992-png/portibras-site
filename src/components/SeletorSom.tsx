import { useState } from "react";
import { BellOff, Check, Play } from "lucide-react";
import { SONS, salvarSom, somEscolhido, tocarSom, type Alvo, type SomId } from "@/lib/somAlerta";
import { cn } from "@/lib/utils";

// Escolha do som de "mensagem recebida". Vale para este aparelho.
export function SeletorSom({ alvo }: { alvo: Alvo }) {
  const [atual, setAtual] = useState<SomId>(() => somEscolhido(alvo));
  const escolher = (id: SomId) => { setAtual(id); salvarSom(alvo, id); tocarSom(id); };
  const itens: { id: SomId; nome: string; descricao: string }[] = [...SONS, { id: "desligado", nome: "Sem som", descricao: "Só o aviso visual" }];

  return (
    <div role="radiogroup" aria-label="Som de mensagem recebida" className="space-y-2">
      {itens.map((s) => {
        const on = atual === s.id;
        return (
          <div key={s.id} className={cn("flex items-center gap-3 rounded-2xl border px-3 py-2.5 transition", on ? "border-[#1a6b2f] bg-[#1a6b2f]/10" : "border-gray-200")}>
            <button type="button" role="radio" aria-checked={on} onClick={() => escolher(s.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
              <span className={cn("flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full border", on ? "border-[#1a6b2f] bg-[#1a6b2f] text-white" : "border-gray-300")}>{on && <Check className="h-3 w-3" />}</span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-gray-900">{s.nome}</span>
                <span className="block truncate text-xs text-gray-500">{s.descricao}</span>
              </span>
            </button>
            {s.id === "desligado"
              ? <BellOff className="h-4 w-4 flex-shrink-0 text-gray-400" />
              : <button type="button" onClick={() => tocarSom(s.id)} aria-label={`Ouvir ${s.nome}`} className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-[#1a6b2f]/15 text-[#1a6b2f] hover:bg-[#1a6b2f]/25 dark:text-[#5eea8a]"><Play className="h-3.5 w-3.5" /></button>}
          </div>
        );
      })}
    </div>
  );
}
