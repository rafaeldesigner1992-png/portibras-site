import { Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";
import { useTema, type Preferencia } from "@/portal/tema";
import { Anel, BrilhoPilula, PILULA } from "./Anel";

const OPCOES: { v: Exclude<Preferencia, "sistema">; label: string; sub: string; icon: typeof Sun; cor: string }[] = [
  { v: "claro", label: "Claro", sub: "Fundo claro", icon: Sun, cor: "#ffc43d" },
  { v: "escuro", label: "Escuro", sub: "Fundo escuro", icon: Moon, cor: "#e86cf0" },
];

// Duas pílulas na mesma linha (Claro de um lado, Escuro do outro). O anel da escolhida fecha e acende.
// "Automático" fica como opção discreta abaixo: segue o aparelho e acende o anel do tema que estiver valendo.
export function SeletorTema({ compacto = false }: { compacto?: boolean }) {
  const { preferencia, escuro, definir } = useTema();
  const valendo = preferencia === "sistema" ? (escuro ? "escuro" : "claro") : preferencia;
  const auto = preferencia === "sistema";
  return (
    <div role="radiogroup" aria-label="Aparência" className="w-full">
      <div className={cn("grid grid-cols-2", compacto ? "gap-1.5" : "gap-2.5")}>
        {OPCOES.map(({ v, label, sub, icon: Icon, cor }) => {
          const on = valendo === v;
          return (
            <button key={v} type="button" role="radio" aria-checked={on} aria-label={label} onClick={() => definir(v)}
              className={cn(PILULA, "w-full gap-2.5 py-2 pl-2 pr-3 text-left transition active:scale-[.97]", compacto && "gap-2 pr-2", !on && "opacity-70 hover:opacity-100")}>
              {on && <BrilhoPilula cor={cor} />}
              <Anel valor={on ? 100 : 0} cor={cor} tamanho={compacto ? 32 : 44} espessura={compacto ? 4 : 5}>
                <Icon key={String(on)} className={cn(compacto ? "h-3.5 w-3.5" : "h-5 w-5", on && "pt-icone")} style={{ color: on ? cor : "rgba(255,255,255,.6)" }} />
              </Anel>
              <span className="min-w-0">
                <span className={cn("block font-semibold leading-tight", compacto ? "text-xs" : "text-base")}>{label}</span>
                {!compacto && <span className="block truncate text-[11px] text-white/55">{on ? (auto ? "Automático" : "Em uso") : sub}</span>}
              </span>
            </button>
          );
        })}
      </div>
      <button type="button" role="radio" aria-checked={auto} onClick={() => definir("sistema")}
        className={cn("mx-auto mt-2.5 flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium transition", auto ? "bg-[#22e58a]/15 text-[#22e58a]" : "text-white/50 hover:text-white/80")}>
        <span className={cn("h-1.5 w-1.5 rounded-full", auto ? "bg-[#22e58a]" : "bg-white/30")} />
        Automático · segue o aparelho
      </button>
    </div>
  );
}
