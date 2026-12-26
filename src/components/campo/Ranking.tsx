import { RankingView } from "@/components/ranking/RankingView";

// Aba do app de campo: mesmo ranking do sistema (fonte única em src/lib/ranking.ts)
export function Ranking({ meuNome, online }: { meuNome: string | null; online: boolean }) {
  return <div className="mx-auto max-w-3xl p-4 pb-24"><RankingView meuNome={meuNome} online={online} barraVoce /></div>;
}
