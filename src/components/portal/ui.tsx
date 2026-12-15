import { cn } from "@/lib/utils";

export function Pagina({ titulo, subtitulo, children }: { titulo: string; subtitulo?: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-4xl space-y-5 p-4 md:p-8">
      <div>
        <h1 className="text-xl font-bold text-gray-900 md:text-2xl">{titulo}</h1>
        {subtitulo && <p className="mt-1 text-sm text-gray-500">{subtitulo}</p>}
      </div>
      {children}
    </div>
  );
}

export function Cartao({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("rounded-2xl border border-gray-200 bg-white p-4 md:p-5", className)}>{children}</div>;
}

const TONS: Record<string, string> = {
  verde: "bg-[#1a6b2f]/15 text-[#1a6b2f] dark:bg-[#1a6b2f]/25 dark:text-[#5eea8a]",
  amarelo: "bg-amber-500/15 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300",
  vermelho: "bg-red-500/15 text-red-700 dark:text-red-300",
  azul: "bg-sky-500/15 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300",
  neutro: "bg-gray-500/15 text-gray-600",
};

export function Selo({ tom = "neutro", children }: { tom?: keyof typeof TONS; children: React.ReactNode }) {
  return <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold", TONS[tom])}>{children}</span>;
}

export function Vazio({ texto }: { texto: string }) {
  return <p className="rounded-xl border border-dashed border-gray-200 p-6 text-center text-sm text-gray-500">{texto}</p>;
}

export const botaoPrimario =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-[#1a6b2f] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#218a3a] disabled:cursor-not-allowed disabled:opacity-50";
export const botaoSecundario =
  "inline-flex items-center justify-center gap-2 rounded-lg border border-gray-200 px-4 py-2.5 text-sm font-medium text-gray-700 transition hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50";
