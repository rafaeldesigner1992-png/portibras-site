import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, ExternalLink, FolderSearch, Loader2, TriangleAlert } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/hooks/useAuth";
import { garantirPastaDrive } from "@/lib/campoRelatorio";

type Estado = { pasta: string | null; erro: string | null; cnpj: string };

// Informativo do backup no Google Drive no card do cliente: ligado (pasta vinculada), pasta não encontrada/falha, ou sem CNPJ.
export function PastaDriveCliente({ clienteId, aoMudar }: { clienteId: string; aoMudar?: () => void }) {
  const { usuario } = useAuth();
  const [e, setE] = useState<Estado | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [msg, setMsg] = useState("");
  const [link, setLink] = useState("");

  const carregar = useCallback(async () => {
    let r = await supabase.from("clientes").select("drive_pasta_id, drive_pasta_erro, cnpj").eq("id", clienteId).maybeSingle();
    if (r.error) r = await supabase.from("clientes").select("drive_pasta_id, cnpj").eq("id", clienteId).maybeSingle() as typeof r; // migration do status ainda não rodou
    const d = r.data as { drive_pasta_id?: string | null; drive_pasta_erro?: string | null; cnpj?: string | null } | null;
    setE(d ? { pasta: d.drive_pasta_id ?? null, erro: d.drive_pasta_erro ?? null, cnpj: (d.cnpj ?? "").replace(/\D/g, "") } : null);
  }, [clienteId]);
  useEffect(() => { setMsg(""); void carregar(); }, [carregar]);

  async function buscar() {
    setBuscando(true); setMsg("");
    const r = await garantirPastaDrive(clienteId);
    setMsg(r.ok ? (r.criada ? "Pasta criada no Drive." : "Pasta encontrada no Drive.") : "");
    await carregar(); setBuscando(false); aoMudar?.();
  }
  async function vincular() {
    const id = link.match(/folders\/([\w-]+)/)?.[1] ?? (/^[\w-]{20,}$/.test(link.trim()) ? link.trim() : null);
    if (!id) { setMsg("Cole o link da pasta do Drive (https://drive.google.com/drive/folders/…)."); return; }
    const { error } = await supabase.from("clientes").update({ drive_pasta_id: id }).eq("id", clienteId);
    if (error) { setMsg(`Não consegui vincular: ${error.message}`); return; }
    await supabase.from("clientes").update({ drive_pasta_erro: null }).eq("id", clienteId); // ignora se a migration do status ainda não rodou
    setLink(""); setMsg("Pasta vinculada. Os próximos relatórios deste cliente vão para ela."); await carregar(); aoMudar?.();
  }

  if (!e) return null;
  const semCnpj = e.cnpj.length !== 14;
  const caixa = e.pasta ? "border-green-200 bg-green-50" : e.erro || semCnpj ? "border-amber-200 bg-amber-50" : "border-gray-200 bg-gray-50";
  return (
    <div className={`rounded-lg border px-3 py-2 text-xs ${caixa}`}>
      {e.pasta ? (
        <p className="flex flex-wrap items-center gap-1.5 text-green-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" /><b>Backup no Google Drive ligado.</b> Pasta do cliente vinculada.
          <a className="inline-flex items-center gap-0.5 underline" href={`https://drive.google.com/drive/folders/${e.pasta}`} target="_blank" rel="noreferrer">Abrir pasta<ExternalLink className="h-3 w-3" /></a>
        </p>
      ) : (
        <>
          <p className="flex items-start gap-1.5 text-amber-900">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              <b>Backup no Google Drive desligado: pasta do cliente não encontrada.</b>{" "}
              {semCnpj ? "Cadastre o CNPJ do cliente (14 dígitos) para localizar ou criar a pasta, ou cole o link de uma pasta existente abaixo." : e.erro ? e.erro : "A pasta ainda não foi localizada ou criada."}
            </span>
          </p>
          {!semCnpj && (
            <button onClick={buscar} disabled={buscando} className="mt-1.5 inline-flex items-center gap-1 rounded-md bg-white px-2.5 py-1 text-xs font-bold text-gray-700 ring-1 ring-gray-300 disabled:opacity-50">
              {buscando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FolderSearch className="h-3.5 w-3.5" />}Buscar ou criar pasta agora
            </button>
          )}
        </>
      )}
      {usuario?.perfil === "admin" && (
        <div className="mt-1.5 flex gap-1.5">
          <input value={link} onChange={x => setLink(x.target.value)} placeholder="Colar link de uma pasta existente para vincular" className="min-w-0 flex-1 rounded-md border border-gray-300 bg-white px-2 py-1 text-xs" />
          <button onClick={vincular} className="rounded-md bg-white px-2.5 py-1 text-xs font-bold text-gray-700 ring-1 ring-gray-300">Vincular</button>
        </div>
      )}
      {msg && <p className="mt-1 text-gray-700">{msg}</p>}
    </div>
  );
}

// Selo laranja: "Vinculado ao Drive" / "Não vinculado ao Drive"
export function SeloDrive({ vinculado, pasta, className = "" }: { vinculado: boolean; pasta?: string | null; className?: string }) {
  const base = "inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-semibold sm:text-xs";
  const cor = vinculado ? "border-green-200 bg-green-50 text-green-700" : "border-dashed border-orange-300 bg-orange-50 text-orange-600";
  const txt = vinculado ? "Drive" : "Não vinculado ao Drive";
  if (vinculado && pasta) {
    return <a href={`https://drive.google.com/drive/folders/${pasta}`} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()} className={`${base} ${cor} hover:bg-green-100 ${className}`} title="Pasta vinculada — abrir no Drive do cliente no Drive">{txt}</a>;
  }
  return <span className={`${base} ${cor} ${className}`}>{txt}</span>;
}

// Para o card do CRM: acha o cliente (por id ou CNPJ) e mostra se a pasta do Drive está vinculada
export function SeloDriveDoLead({ clienteId, cnpj }: { clienteId?: string | null; cnpj?: string | null }) {
  const [r, setR] = useState<{ achou: boolean; pasta: string | null } | null>(null);
  useEffect(() => {
    let vivo = true;
    (async () => {
      const dig = (cnpj ?? "").replace(/\D/g, "");
      let q = supabase.from("clientes").select("drive_pasta_id").limit(1);
      if (clienteId) q = q.eq("id", clienteId);
      else if (dig.length === 14) q = q.or(`cnpj.eq.${dig},cnpj.eq.${dig.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5")}`);
      else { if (vivo) setR({ achou: false, pasta: null }); return; }
      const { data } = await q;
      const c = (data as { drive_pasta_id?: string | null }[] | null)?.[0];
      if (vivo) setR({ achou: !!c, pasta: c?.drive_pasta_id ?? null });
    })();
    return () => { vivo = false; };
  }, [clienteId, cnpj]);
  if (!r) return null;
  if (!r.achou) return <span className="inline-flex items-center rounded-full border border-dashed border-orange-300 bg-orange-50 px-2 py-0.5 text-xs font-semibold text-orange-600" title="Cadastre o cliente (com CNPJ) no Banco de Clientes para vincular a pasta">Não vinculado ao Drive · cliente não cadastrado</span>;
  return <SeloDrive vinculado={!!r.pasta} pasta={r.pasta} />;
}
