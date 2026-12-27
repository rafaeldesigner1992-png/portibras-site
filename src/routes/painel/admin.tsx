import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { ClipboardList, MessagesSquare, Calculator, ChevronRight, Gavel, Loader2, Package, ShieldCheck, SlidersHorizontal } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { FUNCIONALIDADES, salvarFuncionalidade, useFuncionalidades } from "@/lib/funcionalidades";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/painel/admin")({ component: AdminPage });

const ATALHOS = [
  { to: "/painel/admin-campo", titulo: "App de campo", texto: "Lista de “Problema encontrado” e solução proposta usada pelos técnicos.", Icon: ClipboardList },
  { to: "/painel/estrategia", titulo: "Sala de Estratégia", texto: "Mesa redonda com os agentes (CEO, Comercial, Financeiro, Logístico, Marketing, Contabilidade, Jurídico) e registro das decisões.", Icon: MessagesSquare },
  { to: "/painel/cargos", titulo: "Acesso e cargos", texto: "Quem vê o quê: cargos, áreas liberadas e painel de cada função.", Icon: ShieldCheck },
  { to: "/painel/contabilidade", titulo: "Contabilidade", texto: "Tributação por CNAE, folha, convenção coletiva, cargos e salários. Com agente especialista.", Icon: Calculator },
  { to: "/painel/juridico", titulo: "Jurídico", texto: "Normas trabalhistas e processuais com base na contabilidade. Com agente especialista.", Icon: Gavel },
  { to: "/painel/configuracoes", titulo: "Custos e suprimentos", texto: "Suprimentos, custos e parâmetros usados nos orçamentos.", Icon: Package },
] as const;

function AdminPage() {
  const { usuario } = useAuth();
  const f = useFuncionalidades();
  const [salvando, setSalvando] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  if (usuario && usuario.perfil !== "admin") return null;

  async function alternar(chave: string) {
    setSalvando(chave); setErro(null);
    const err = await salvarFuncionalidade(chave, !f.ligada(chave));
    setSalvando(null);
    if (err) setErro(`Não consegui salvar (${err.message}). Falta rodar o SQL 20270105_administracao.sql no Supabase?`);
  }
  const grupo = (tipo: "pagina" | "funcao", titulo: string) => (
    <section className="space-y-2">
      <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-400">{titulo}</h2>
      <div className="divide-y divide-gray-100 rounded-2xl border border-gray-200 bg-white">
        {FUNCIONALIDADES.filter(x => x.tipo === tipo).map(x => {
          const on = f.ligada(x.chave);
          return (
            <div key={x.chave} className="flex items-center gap-3 px-4 py-3">
              <div className="mr-auto min-w-0"><p className="text-sm font-semibold text-gray-900">{x.label}</p><p className="text-xs text-gray-500">{x.detalhe}</p></div>
              {salvando === x.chave && <Loader2 className="h-4 w-4 animate-spin text-gray-400" />}
              <button role="switch" aria-checked={on} onClick={() => alternar(x.chave)} disabled={salvando === x.chave}
                className={cn("relative h-7 w-12 shrink-0 rounded-full transition", on ? "bg-[#1a6b2f]" : "bg-gray-300")}>
                <span className={cn("absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all", on ? "left-[22px]" : "left-0.5")} />
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-4 sm:p-5">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700"><SlidersHorizontal className="h-6 w-6" /></span>
        <div><h1 className="text-xl font-bold text-gray-900">Administração</h1><p className="text-sm text-gray-500">Só administradores veem esta área</p></div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {ATALHOS.map(a => (
          <Link key={a.to} to={a.to} className="flex items-start gap-3 rounded-2xl border border-gray-200 bg-white p-4 hover:border-emerald-300">
            <a.Icon className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
            <div className="min-w-0 flex-1"><p className="text-sm font-bold text-gray-900">{a.titulo}</p><p className="text-xs text-gray-500">{a.texto}</p></div>
            <ChevronRight className="mt-0.5 h-4 w-4 text-gray-300" />
          </Link>
        ))}
      </div>

      <div className="space-y-1">
        <h2 className="text-base font-bold text-gray-900">Ligar e desligar</h2>
        <p className="text-xs text-gray-500">Desligado = some do menu para todos (inclusive administradores) e a página deixa de abrir. Os dados continuam guardados; é só ligar de novo.</p>
      </div>
      {erro && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{erro}</p>}
      {grupo("pagina", "Páginas")}
      {grupo("funcao", "Funções")}
    </div>
  );
}
