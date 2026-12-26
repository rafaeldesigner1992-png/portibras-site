import { createFileRoute, Link } from "@tanstack/react-router";
import { Award, Trophy } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { RankingView } from "@/components/ranking/RankingView";

export const Route = createFileRoute("/painel/ranking")({ component: RankingPage });

function RankingPage() {
  const { usuario } = useAuth();
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 sm:p-5">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-100 text-amber-600"><Trophy className="h-6 w-6" /></span>
        <div className="mr-auto"><h1 className="text-xl font-bold text-gray-900">Ranking</h1><p className="text-sm text-gray-500">Quem mais conclui serviços e vistorias na PORTIBRAS</p></div>
        <Link to="/painel/premiacao" className="flex items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-2 text-xs font-bold text-white hover:bg-amber-600"><Award className="h-4 w-4" />Premiação</Link>
      </div>
      <RankingView meuNome={usuario?.nome ?? null} inicial="mes" />
    </div>
  );
}
