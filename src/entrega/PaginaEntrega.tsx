import { useEffect, useRef, useState } from "react";
import { Camera, CheckCircle2, Loader2, MapPin, PackageCheck, Phone, ShieldAlert, Truck, X } from "lucide-react";
import { entregaPublica as supabase } from "./cliente";
import { dataBR, horaBR, prepararFoto } from "@/lib/entregas";


interface Item { id: string; cliente: string; endereco: string; contato_nome: string | null; contato_tel: string | null; recomendacao: string | null; itens: string | null; data: string; hora: string | null }
interface Link { titulo: string | null; entregas: Item[] }

const campo = "w-full rounded-xl border border-gray-300 bg-white px-3.5 py-3 text-base text-gray-900 outline-none focus:border-[#1a6b2f] focus:ring-2 focus:ring-[#1a6b2f]/20";

// O token vem do endereço /entrega/<token>. Nada aqui conversa com o sistema interno.
const tokenDaUrl = () => decodeURIComponent(window.location.pathname.split("/").filter(Boolean)[1] ?? "");

export function PaginaEntrega() {
  const token = tokenDaUrl();
  const [dados, setDados] = useState<Link | null | undefined>(undefined);
  const [erroCarga, setErroCarga] = useState(false);
  const [concluidas, setConcluidas] = useState(0);

  useEffect(() => {
    const robots = document.createElement("meta"); robots.name = "robots"; robots.content = "noindex, nofollow"; document.head.appendChild(robots);
    const t = document.title; document.title = "Entrega de materiais · PORTIBRAS";
    return () => { robots.remove(); document.title = t; };
  }, []);

  async function carregar() {
    const { data, error } = await supabase.rpc("fn_entrega_link", { p_token: token });
    if (error) { setErroCarga(true); setDados(null); return; }
    setErroCarga(false); setDados((data as Link | null) ?? null);
  }
  useEffect(() => { void carregar(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [token]);

  function concluida(id: string) {
    setConcluidas(n => n + 1);
    setDados(d => { if (!d) return d; const resto = d.entregas.filter(e => e.id !== id); return resto.length ? { ...d, entregas: resto } : null; });
  }

  return (
    <div className="min-h-screen bg-gray-50 pb-10" style={{ colorScheme: "light" }}>
      <header className="bg-[#1a6b2f] px-4 pb-5 pt-[max(1rem,env(safe-area-inset-top))] text-white">
        <div className="mx-auto flex max-w-xl items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15"><Truck className="h-5 w-5" /></span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-white/70">PORTIBRAS</p>
            <h1 className="text-lg font-bold leading-tight">Entrega de materiais</h1>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-xl space-y-4 px-4 pt-4">
        {dados === undefined && <div className="flex justify-center py-16"><Loader2 className="h-7 w-7 animate-spin text-gray-400" /></div>}

        {dados === null && concluidas > 0 && (
          <div className="rounded-2xl bg-white p-8 text-center shadow-sm">
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-500" />
            <h2 className="mt-3 text-lg font-bold text-gray-900">Todas as entregas foram registradas</h2>
            <p className="mt-1 text-sm text-gray-500">Obrigado! Este link foi encerrado e você já pode fechar esta página.</p>
          </div>
        )}
        {dados === null && concluidas === 0 && (
          <div className="rounded-2xl bg-white p-8 text-center shadow-sm">
            <ShieldAlert className="mx-auto h-12 w-12 text-gray-400" />
            <h2 className="mt-3 text-lg font-bold text-gray-900">{erroCarga ? "Não consegui abrir agora" : "Link indisponível"}</h2>
            <p className="mt-1 text-sm text-gray-500">{erroCarga ? "Verifique a internet e tente de novo." : "Não há entregas em aberto neste link. Se precisar de ajuda, fale com a PORTIBRAS."}</p>
            {erroCarga && <button onClick={() => void carregar()} className="mt-4 rounded-xl bg-[#1a6b2f] px-5 py-2.5 text-sm font-bold text-white">Tentar de novo</button>}
          </div>
        )}

        {dados && (
          <>
            <p className="px-1 text-sm text-gray-600">
              {dados.entregas.length === 1 ? "1 entrega em aberto" : `${dados.entregas.length} entregas em aberto`}
              {dados.titulo ? ` · ${dados.titulo}` : ""}. Ao concluir uma, ela sai desta lista.
            </p>
            {dados.entregas.map(e => <CartaoEntrega key={e.id} e={e} token={token} onConcluida={() => concluida(e.id)} />)}
          </>
        )}
      </main>
    </div>
  );
}

function CartaoEntrega({ e, token, onConcluida }: { e: Item; token: string; onConcluida: () => void }) {
  const [aberto, setAberto] = useState(false);
  const [recebido, setRecebido] = useState("");
  const [entregador, setEntregador] = useState(() => { try { return localStorage.getItem("portibras_entregador") ?? ""; } catch { return ""; } });
  const [obs, setObs] = useState("");
  const [fotos, setFotos] = useState<string[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [lendo, setLendo] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const mapa = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(e.endereco)}`;
  const tel = e.contato_tel?.replace(/[^\d+]/g, "");

  async function addFotos(ev: React.ChangeEvent<HTMLInputElement>) {
    const arquivos = Array.from(ev.target.files ?? []); ev.target.value = "";
    if (!arquivos.length) return;
    setLendo(true); setErro(null);
    try {
      const novas: string[] = [];
      for (const a of arquivos.slice(0, 2 - fotos.length)) novas.push(await prepararFoto(a));
      setFotos(f => [...f, ...novas].slice(0, 2));
    } catch (x) { setErro(x instanceof Error ? x.message : "Não consegui ler a foto."); }
    setLendo(false);
  }

  async function confirmar() {
    if (recebido.trim().length < 2) return setErro("Informe o nome de quem recebeu.");
    if (fotos.length < 1) return setErro("Anexe pelo menos 1 foto da entrega.");
    setEnviando(true); setErro(null);
    const { error } = await supabase.rpc("fn_entrega_confirmar", { p_token: token, p_entrega: e.id, p_recebido_por: recebido.trim(), p_entregue_por: entregador.trim() || null, p_obs: obs.trim() || null, p_fotos: fotos });
    setEnviando(false);
    if (error) return setErro(error.message.includes("já foi concluída") ? "Esta entrega já foi registrada." : "Não consegui registrar. Verifique a internet e tente de novo.");
    try { if (entregador.trim()) localStorage.setItem("portibras_entregador", entregador.trim()); } catch { /* sem armazenamento */ }
    onConcluida();
  }

  return (
    <section className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-black/5">
      <div className="space-y-3 p-4">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-lg font-bold leading-snug text-gray-900">{e.cliente}</h2>
          <span className="shrink-0 rounded-full bg-[#1a6b2f]/10 px-2.5 py-1 text-xs font-bold text-[#1a6b2f]">{dataBR(e.data)}{e.hora ? ` · ${horaBR(e.hora)}` : ""}</span>
        </div>

        <a href={mapa} target="_blank" rel="noopener noreferrer" className="flex items-start gap-2.5 rounded-xl bg-gray-50 p-3 text-sm text-gray-800">
          <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#1a6b2f]" />
          <span className="flex-1">{e.endereco}<span className="mt-0.5 block text-xs font-semibold text-[#1a6b2f]">Abrir no mapa</span></span>
        </a>

        {(e.contato_nome || e.contato_tel) && (
          <div className="flex items-center gap-2.5 rounded-xl bg-gray-50 p-3 text-sm text-gray-800">
            <Phone className="h-4 w-4 shrink-0 text-[#1a6b2f]" />
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">Quem vai receber</p>
              <p className="font-medium">{e.contato_nome || "Responsável"}</p>
            </div>
            {tel && <a href={`tel:${tel}`} className="rounded-lg bg-[#1a6b2f] px-3 py-2 text-xs font-bold text-white">{e.contato_tel}</a>}
          </div>
        )}

        {e.recomendacao && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <p className="text-[11px] font-bold uppercase tracking-wide text-amber-700">Recomendação de entrega</p>
            <p className="mt-0.5">{e.recomendacao}</p>
          </div>
        )}

        {e.itens && (
          <div className="text-sm text-gray-700">
            <p className="mb-1 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-gray-400"><PackageCheck className="h-3.5 w-3.5" />Materiais</p>
            <p className="whitespace-pre-line">{e.itens}</p>
          </div>
        )}

        {!aberto && <button onClick={() => setAberto(true)} className="w-full rounded-xl bg-[#1a6b2f] py-3.5 text-base font-bold text-white active:scale-[0.99]">Registrar entrega</button>}
      </div>

      {aberto && (
        <div className="space-y-3 border-t border-gray-100 bg-gray-50/60 p-4">
          <label className="block text-sm font-semibold text-gray-700">Quem recebeu <span className="text-red-500">*</span>
            <input value={recebido} onChange={ev => setRecebido(ev.target.value)} maxLength={120} placeholder="Nome de quem recebeu" className={`${campo} mt-1 font-normal`} />
          </label>
          <label className="block text-sm font-semibold text-gray-700">Seu nome (quem entregou)
            <input value={entregador} onChange={ev => setEntregador(ev.target.value)} maxLength={120} placeholder="Opcional" className={`${campo} mt-1 font-normal`} />
          </label>
          <div>
            <p className="text-sm font-semibold text-gray-700">Fotos da entrega <span className="text-red-500">*</span> <span className="font-normal text-gray-400">(até 2)</span></p>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              {fotos.map((f, i) => (
                <div key={i} className="relative aspect-[4/3] overflow-hidden rounded-xl bg-gray-200">
                  <img src={f} alt={`Foto ${i + 1}`} className="h-full w-full object-cover" />
                  <button onClick={() => setFotos(x => x.filter((_, j) => j !== i))} aria-label="Remover foto" className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white"><X className="h-4 w-4" /></button>
                </div>
              ))}
              {fotos.length < 2 && (
                <button type="button" onClick={() => input.current?.click()} disabled={lendo}
                  className="flex aspect-[4/3] flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-gray-300 text-sm font-semibold text-gray-500 active:bg-gray-100">
                  {lendo ? <Loader2 className="h-6 w-6 animate-spin" /> : <Camera className="h-6 w-6" />}
                  {lendo ? "Lendo…" : "Tirar / escolher foto"}
                </button>
              )}
            </div>
            <input ref={input} type="file" accept="image/*" multiple className="hidden" onChange={addFotos} />
          </div>
          <label className="block text-sm font-semibold text-gray-700">Observação
            <textarea value={obs} onChange={ev => setObs(ev.target.value)} rows={2} maxLength={1000} placeholder="Opcional (ex.: deixado com o porteiro)" className={`${campo} mt-1 font-normal`} />
          </label>
          {erro && <p className="rounded-lg bg-red-50 p-2.5 text-sm font-medium text-red-600">{erro}</p>}
          <p className="text-xs text-gray-400">A data e a hora são registradas automaticamente ao confirmar.</p>
          <div className="flex gap-2">
            <button onClick={() => setAberto(false)} disabled={enviando} className="rounded-xl bg-gray-200 px-4 py-3.5 text-sm font-semibold text-gray-700">Voltar</button>
            <button onClick={confirmar} disabled={enviando || lendo} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#1a6b2f] py-3.5 text-base font-bold text-white disabled:opacity-60">
              {enviando ? <Loader2 className="h-5 w-5 animate-spin" /> : <CheckCircle2 className="h-5 w-5" />}Confirmar entrega
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
