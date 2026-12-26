import { useEffect, useState } from "react";
import { FileDown, Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { baixarPdfServico } from "@/lib/campoPdf";
import { nomeMaterial, type Item, type Servico } from "@/lib/campoOffline";

// Aba "Visitas" do card do cliente: tudo que foi feito em campo, com PDF e fotos.
export function ServicosDoCliente({ clienteId, clienteNome }: { clienteId: string; clienteNome: string }) {
  const [lista, setLista] = useState<Servico[] | null>(null);
  const [gerando, setGerando] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const { data } = await supabase.from("servicos_campo").select("*").or(`cliente_id.eq.${clienteId},cliente_nome.ilike.${clienteNome.replace(/[,()]/g, " ")}`).order("data_servico", { ascending: false });
      setLista((data ?? []) as Servico[]);
    })();
  }, [clienteId, clienteNome]);

  async function pdf(s: Servico) {
    setGerando(s.id);
    try {
      const { data } = await supabase.from("servicos_campo_itens").select("*").eq("servico_id", s.id).order("ordem");
      await baixarPdfServico(s, (data ?? []) as Item[]);
    } finally { setGerando(null); }
  }

  if (lista === null) return <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-gray-300" /></div>;
  if (lista.length === 0) return <p className="py-8 text-center text-sm text-gray-400">Nenhuma visita registrada no Serviço de Campo.</p>;

  return (
    <div className="space-y-2">
      {lista.map(s => {
        const r = s.resumo;
        const mats = r ? Object.entries(r.materiais ?? {}).map(([k, v]) => `${v}× ${nomeMaterial(k)}`).join(", ") : "";
        return (
          <div key={s.id} className="rounded-lg border border-gray-100 bg-white px-3 py-2.5">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-gray-800">{new Date(s.data_servico + "T00:00:00").toLocaleDateString("pt-BR")} · {s.descricao || "Serviço"}</p>
                <p className="text-[11px] text-gray-500">{s.tecnico_nome || "—"} · {s.status === "finalizado" ? "Finalizado" : "Em andamento"}</p>
                {r && <p className="mt-1 text-xs text-gray-600">{r.portas} porta{r.portas !== 1 ? "s" : ""} · {r.manutencao} manut. · {r.execucoes} instal. · {r.inviabilidades} inviáv. · {r.condenacoes} cond.</p>}
                {mats && <p className="mt-0.5 text-[11px] text-gray-400">{mats}</p>}
              </div>
              <button onClick={() => pdf(s)} disabled={gerando === s.id} className="flex items-center gap-1 rounded-lg bg-[#1a6b2f] px-2.5 py-1.5 text-xs font-bold text-white disabled:opacity-50">
                {gerando === s.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileDown className="h-3.5 w-3.5" />}PDF
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
