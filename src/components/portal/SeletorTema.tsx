import { Monitor, Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";
import { useTema, type Preferencia } from "@/portal/tema";

const OPCOES: { v: Preferencia; label: string; icon: typeof Sun }[] = [
  { v: "claro", label: "Claro", icon: Sun },
  { v: "escuro", label: "Escuro", icon: Moon },
  { v: "sistema", label: "Automático", icon: Monitor },
];

export function SeletorTema({ compacto = false }: { compacto?: boolean }) {
  const { preferencia, definir } = useTema();
  return (
    <div role="radiogroup" aria-label="Aparência" className="inline-flex rounded-lg border border-gray-200 p-0.5">
      {OPCOES.map(({ v, label, icon: Icon }) => (
        <button
          key={v}
          role="radio"
          aria-checked={preferencia === v}
          aria-label={label}
          title={label === "Automático" ? "Automático (segue o aparelho)" : label}
          onClick={() => definir(v)}
          className={cn(
            "flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition",
            preferencia === v ? "bg-[#1a6b2f] text-white" : "text-gray-500 hover:text-gray-900",
          )}
        >
          <Icon className="h-3.5 w-3.5" />
          {!compacto && label}
        </button>
      ))}
    </div>
  );
}
