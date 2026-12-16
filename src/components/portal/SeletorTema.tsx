import { Monitor, Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";
import { useTema, type Preferencia } from "@/portal/tema";
import { Anel, BrilhoPilula, PILULA } from "./Anel";

const OPCOES: { v: Preferencia; label: string; sub: string; icon: typeof Sun; cor: string }[] = [
  { v: "sistema", label: "Automático", sub: "Segue o aparelho", icon: Monitor, cor: "#22e58a" },
  { v: "claro", label: "Claro", sub: "Fundo claro", icon: Sun, cor: "#ffc43d" },
  { v: "escuro", label: "Escuro", sub: "Fundo escuro", icon: Moon, cor: "#e86cf0" },
];

// Botões de tema em "pílulas" com anel animado: o anel fecha na opção escolhida.
export function SeletorTema({ compacto = false }: { compacto?: boolean }) {
  const { preferencia, definir } = useTema();
  return (
    <div role="radiogroup" aria-label="Aparência" className={cn(compacto ? "flex justify-center gap-2" : "grid w-full gap-2.5")}>
      {OPCOES.map(({ v, label, sub, icon: Icon, cor }) => {
        const on = preferencia === v;
        return (
          <button key={v} type="button" role="radio" aria-checked={on} aria-label={label} title={label} onClick={() => definir(v)}
            className={cn(compacto ? "rounded-full border border-white/10 bg-[#1c1d1e] p-1 shadow-md" : cn(PILULA, "w-full py-2 text-left"), "transition active:scale-[.97]", !on && "opacity-70 hover:opacity-100")}>
            {!compacto && on && <BrilhoPilula cor={cor} />}
            <Anel valor={on ? 100 : 0} cor={cor} tamanho={compacto ? 34 : 44} espessura={compacto ? 4 : 5}>
              <Icon key={String(on)} className={cn(compacto ? "h-3.5 w-3.5" : "h-5 w-5", on && "pt-icone")} style={{ color: on ? cor : "rgba(255,255,255,.6)" }} />
            </Anel>
            {!compacto && (
              <span className="min-w-0">
                <span className="block text-base font-semibold leading-tight">{label}</span>
                <span className="block text-xs text-white/55">{on ? "Em uso" : sub}</span>
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
