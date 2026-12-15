import { useCallback, useEffect, useState } from "react";
import { Link2, Link2Off, Loader2, MessageSquare } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { ponte } from "@/lib/portalPonte";
import { ConversaPainel } from "./ConversaPainel";
import { cn } from "@/lib/utils";

type Conv = { id: string; evolucao?: string | null; protocolo?: string | null; assunto?: string; status: string; card_origem_id: string | null; atualizado_em: string; ultima_msg: string | null; total: number };
const fmt = (d: string) => new Date(d).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

// Aba "Atendimento" do card da logística: conversas do chat do portal do cliente deste card.
export function AtendimentoCard({ pedidoId, cliente }: { pedidoId: string; cliente: string }) {
  const [estado, setEstado] = useState<"carregando" | "sem_cnpj" | "duplicado" | "erro" | "ok">("carregando");
  const [msgErro, setMsgErro] = useState("");
  const [convs, setConvs] = useState<Conv[]>([]);
  const [aberta, setAberta] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    const nome = cliente.trim();
    if (!nome) { setEstado("sem_cnpj"); return; }
    const { data: cl } = await supabase.from("clientes").select("cnpj").ilike("nome", nome.replace(/[%_]/g, ""));
    const cnpjs = Array.from(new Set(((cl as { cnpj: string | null }[]) ?? []).map((c) => (c.cnpj ?? "").replace(/\D/g, "")).filter((c) => c.length === 14)));
    if (cnpjs.length === 0) { setEstado("sem_cnpj"); return; }
    if (cnpjs.length > 1) { setEstado("duplicado"); return; }
    const { data, error } = await ponte("caixa", { cnpj: cnpjs[0] });
    if (error) { setMsgErro(String((error as { message?: string }).message ?? "")); setEstado("erro"); return; }
    setConvs((data as Conv[]) ?? []);
    setEstado("ok");
  }, [cliente]);

  useEffect(() => { void carregar(); }, [carregar]);

  async function vincular(c: Conv) {
    const desvincular = c.card_origem_id === pedidoId;
    await ponte("vincular_card", { id: c.id, card: desvincular ? "" : pedidoId });
    await carregar();
  }

  if (estado === "carregando") return <p className="flex items-center gap-2 p-5 text-sm text-gray-500"><Loader2 className="h-4 w-4 animate-spin" /> Procurando conversas do cliente…</p>;
  if (estado === "sem_cnpj") return <p className="p-5 text-sm text-gray-500">Não achei um CNPJ para este cliente na Base de Clientes (o nome do card precisa ser igual ao cadastro). Cadastre o CNPJ para ver o chat do portal aqui.</p>;
  if (estado === "duplicado") return <p className="p-5 text-sm text-amber-700">Há mais de um cadastro com esse nome e CNPJs diferentes na Base de Clientes. Una os duplicados para ver o chat aqui.</p>;
  if (estado === "erro") return <p className="p-5 text-sm text-red-600">{msgErro || "Não foi possível abrir o chat do portal."} (Visível apenas para administradores.)</p>;

  return (
    <div className="space-y-3 p-5">
      {convs.length === 0 && <p className="flex items-center gap-2 text-sm text-gray-500"><MessageSquare className="h-4 w-4" /> Este cliente ainda não conversou pelo portal.</p>}
      {convs.map((c) => (
        <div key={c.id} className="rounded-xl border border-gray-100 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => setAberta(aberta === c.id ? null : c.id)} className="min-w-0 flex-1 text-left">
              <p className="truncate text-sm font-semibold text-gray-900">{c.ultima_msg ?? "Conversa"}</p>
              <p className="text-xs text-gray-400">{c.total} mensagens · {fmt(c.atualizado_em)}</p>
            </button>
            <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold", c.status === "aguardando" ? "bg-amber-100 text-amber-800" : c.status === "em_atendimento" ? "bg-blue-100 text-blue-800" : "bg-gray-200 text-gray-700")}>
              {c.status === "aguardando" ? "Aguardando" : c.status === "em_atendimento" ? "Em atendimento" : "Encerrada"}
            </span>
            <button onClick={() => vincular(c)} title={c.card_origem_id === pedidoId ? "Desvincular deste card" : "Vincular a este card"}
              className={cn("flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-semibold",
                c.card_origem_id === pedidoId ? "border-green-200 bg-green-50 text-green-700" : "border-gray-200 text-gray-600 hover:bg-gray-50")}>
              {c.card_origem_id === pedidoId ? <><Link2 className="h-3.5 w-3.5" /> Neste card</> : c.card_origem_id ? <><Link2Off className="h-3.5 w-3.5" /> Em outro card</> : <><Link2 className="h-3.5 w-3.5" /> Vincular</>}
            </button>
          </div>
          {aberta === c.id && <div className="mt-3"><ConversaPainel id={c.id} status={c.status} evolucao={c.evolucao} protocolo={c.protocolo} onMudou={carregar} /></div>}
        </div>
      ))}
    </div>
  );
}
