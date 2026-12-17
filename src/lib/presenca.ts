import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

/** Quem está com o painel aberto agora (Supabase Realtime Presence — não grava nada no banco). Só o primeiro nome é compartilhado. */
export function usePresenca(usuarioId?: string, nome?: string) {
  const [nomes, setNomes] = useState<string[]>([]);
  useEffect(() => {
    if (!usuarioId) return;
    const primeiro = (nome ?? "").trim().split(/\s+/)[0] || "Usuário";
    const canal = supabase.channel("painel-presenca", { config: { presence: { key: usuarioId } } });
    const atualizar = () => {
      const estado = canal.presenceState() as Record<string, { nome?: string }[]>;
      setNomes(Object.values(estado).map(l => l[0]?.nome ?? "Usuário"));
    };
    canal.on("presence", { event: "sync" }, atualizar).subscribe(async status => {
      if (status === "SUBSCRIBED") { try { await canal.track({ nome: primeiro }); } catch { /* sem presença */ } }
    });
    return () => { void supabase.removeChannel(canal); };
  }, [usuarioId, nome]);
  return nomes;
}
