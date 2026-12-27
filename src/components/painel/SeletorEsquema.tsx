import { Check, Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";
import { ESQUEMAS, useTema, type Esquema } from "@/lib/tema";

/** Amostra redonda com as 3 cores do esquema */
function Amostra({ e, marcado }: { e: Esquema; marcado: boolean }) {
  return (
    <span className="relative flex h-9 w-9 items-center justify-center overflow-hidden rounded-full shadow ring-1 ring-black/10"
      style={{ background: `conic-gradient(from 200deg, ${e.amostra[0]} 0 33%, ${e.amostra[1]} 33% 66%, ${e.amostra[2]} 66% 100%)` }}>
      {marcado && <span className="flex h-5 w-5 items-center justify-center rounded-full bg-black/55"><Check className="h-3.5 w-3.5 text-white" strokeWidth={3.5} /></span>}
    </span>
  );
}

/** Escolha de tema (claro/escuro) e esquema de cores, usada no menu lateral e no Perfil */
export function SeletorEsquema({ colunas = 4, rolavel = false }: { colunas?: 3 | 4 | 5; rolavel?: boolean }) {
  const { modo, acento, setModo, setAcento } = useTema();
  const grupos = Array.from(new Set(ESQUEMAS.map(e => e.grupo)));
  const grade = colunas === 5 ? "grid-cols-5" : colunas === 3 ? "grid-cols-3" : "grid-cols-4";
  return (
    <div>
      <p className="sb-label mb-2">Tema</p>
      <div className="flex gap-2">
        {([["claro", "Claro", Sun], ["escuro", "Escuro", Moon]] as const).map(([m, l, Ic]) => (
          <button key={m} type="button" onClick={() => setModo(m)}
            className={cn("flex flex-1 items-center justify-center gap-1.5 rounded-xl border px-2 py-1.5 text-xs font-semibold transition", modo === m ? "border-gray-400 bg-gray-100 text-gray-900" : "border-transparent text-gray-500 hover:bg-gray-100")}>
            <Ic className="h-3.5 w-3.5" />{l}
          </button>
        ))}
      </div>
      <div className={cn("mt-3 space-y-3", rolavel && "max-h-[58vh] overflow-y-auto pr-1")}>
        {grupos.map(g => (
          <div key={g}>
            <p className="sb-label mb-1.5">{g}</p>
            <div className={cn("grid gap-1.5", grade)}>
              {ESQUEMAS.filter(e => e.grupo === g).map(e => (
                <button key={e.key} type="button" onClick={() => setAcento(e.key)} title={e.nome}
                  className={cn("flex flex-col items-center gap-1 rounded-xl border p-1.5 text-[10px] font-medium text-gray-600 transition", acento === e.key ? "border-gray-400 bg-gray-100" : "border-transparent hover:bg-gray-100")}>
                  <Amostra e={e} marcado={acento === e.key} />
                  <span className="w-full truncate text-center">{e.nome}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
