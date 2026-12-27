import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Gavel } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/hooks/useAuth";
import { AgenteChat } from "@/components/painel/AgenteChat";

export const Route = createFileRoute("/painel/juridico")({ component: JuridicoPage });

function JuridicoPage() {
  const { usuario } = useAuth();
  const [nPareceres, setNPareceres] = useState<number | null>(null);
  useEffect(() => { supabase.from("agente_pareceres").select("id", { count: "exact", head: true }).eq("agente", "contabilidade").then(({ count }) => setNPareceres(count ?? 0)); }, []);
  if (usuario && usuario.perfil !== "admin") return null;
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 sm:p-5">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700"><Gavel className="h-6 w-6" /></span>
        <div><h1 className="text-xl font-bold text-gray-900">Jurídico</h1><p className="text-sm text-gray-500">Normas trabalhistas e processuais, em linha com a contabilidade</p></div>
      </div>
      <p className="rounded-xl bg-gray-50 p-3 text-xs text-gray-600">
        O agente parte dos dados e dos pareceres da <Link to="/painel/contabilidade" className="font-semibold text-emerald-700 underline">Contabilidade</Link>
        {nPareceres === null ? "." : nPareceres === 0 ? ": ainda não há pareceres salvos (ele usa só o cadastro da empresa)." : `: ${nPareceres} parecer(es) salvo(s) em uso.`}
      </p>
      <AgenteChat agente="juridico" titulo="Agente Jurídico"
        sugestoes={["Quais cuidados para contratar técnicos como PJ sem risco de vínculo?", "O que preciso ter em dia para trabalho em altura (NR-35)?", "Monte um checklist de documentos para admissão e demissão", "Quais prazos e provas importam se um ex-funcionário processar a empresa?"]} />
    </div>
  );
}
