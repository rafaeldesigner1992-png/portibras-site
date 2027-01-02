import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Bell, Camera, CalendarClock, MessageCircle, User, Users, X } from "lucide-react";
import { MarcadoresDoDia } from "@/components/painel/MarcadoresDoDia";
import { useAuth } from "@/hooks/useAuth";
import { useFotoUsuario } from "@/lib/fotoUsuario";
import { useClimaHoje, diasParaFimDoAno } from "@/lib/clima";
import { usePresenca } from "@/lib/presenca";
import { enviarAvisosPendentes, ponte, ponteCaixaCompartilhada } from "@/lib/portalPonte";
import { cn } from "@/lib/utils";
import { tocarAlerta } from "@/lib/somAlerta";

type Conversa = { id: string; cliente_nome: string | null; cnpj: string; assunto?: string; status: string; protocolo?: string | null; ultima_msg: string | null; ultimo_autor: string | null; atualizado_em: string };

const hora = (d: string) => {
  const dt = new Date(d); const hoje = new Date();
  return dt.toDateString() === hoje.toDateString()
    ? dt.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
    : dt.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
};

// Faixa fixa no alto de todas as telas do sistema interno: avisa quando há cliente falando com a equipe.
export function TopoPainel() {
  const nav = useNavigate();
  const [lista, setLista] = useState<Conversa[]>([]);
  const [permitido, setPermitido] = useState(true);
  const [aberto, setAberto] = useState(false);
  const antes = useRef<number | null>(null);
  const [novo, setNovo] = useState(false);

  const carregar = useCallback(async () => {
    const { data, error, status } = await ponteCaixaCompartilhada();
    if (error) { if (status === 403 || status === 503) setPermitido(false); return; }
    const l = ((data as Conversa[]) ?? []).filter((c) => c.status === "aguardando");
    setLista(l);
    if (antes.current !== null && l.length > antes.current) { setNovo(true); tocarAlerta("equipe"); setTimeout(() => setNovo(false), 6000); }
    antes.current = l.length;
    if (l.length > 0) enviarAvisosPendentes();
  }, []);

  useEffect(() => {
    void carregar();
    const t = setInterval(() => { if (document.visibilityState === "visible") void carregar(); }, 30000);
    const vis = () => { if (document.visibilityState === "visible") void carregar(); };
    document.addEventListener("visibilitychange", vis);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", vis); };
  }, [carregar]);

  // Mantém o cadastro dos clientes no portal igual ao da Base de Clientes: ao abrir e a cada 10 min.
  useEffect(() => {
    if (!permitido) return;
    const sinc = () => { if (document.visibilityState === "visible") void ponte("sincronizar"); };
    const t0 = setTimeout(sinc, 4000);
    const t = setInterval(sinc, 10 * 60 * 1000);
    return () => { clearTimeout(t0); clearInterval(t); };
  }, [permitido]);

  // número no título da aba
  useEffect(() => {
    const base = document.title.replace(/^\(\d+\)\s/, "");
    document.title = lista.length > 0 ? `(${lista.length}) ${base}` : base;
    return () => { document.title = base; };
  }, [lista.length]);

  const { usuario } = useAuth();
  const clima = useClimaHoje();
  const online = usePresenca(usuario?.id, usuario?.nome);
  const [dias, setDias] = useState(() => diasParaFimDoAno());
  useEffect(() => { const t = setInterval(() => setDias(diasParaFimDoAno()), 60 * 1000); return () => clearInterval(t); }, []);
  const { foto, salvar: salvarFoto, remover: removerFoto } = useFotoUsuario(usuario?.id, usuario?.foto_url);
  const [perfilAberto, setPerfilAberto] = useState(false);
  const [fotoMsg, setFotoMsg] = useState<string | null>(null);
  const fotoInput = useRef<HTMLInputElement>(null);
  async function escolherFoto(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setPerfilAberto(false);
    const r = await salvarFoto(f);
    setFotoMsg(!r.ok ? (r.erro ?? "Não consegui salvar a foto.") : r.noCadastro ? "Foto atualizada ✓" : "Foto salva neste navegador (rode a migração para valer em todos os aparelhos).");
    setTimeout(() => setFotoMsg(null), 5000);
  }
  const n = lista.length;
  const ano = new Date().getFullYear();

  function abrirConversas() {
    setAberto(false);
    nav({ to: "/painel/portal", search: { aba: "conversas" } });
  }

  return (
    <div className="topo-vidro relative z-40 flex h-10 flex-shrink-0 items-center gap-2 px-3 text-white md:gap-3 md:px-4">
      {/* Logo da empresa (reduzida para caber na faixa) */}
      <span className="topo-logo flex h-7 flex-shrink-0 items-center">
        <img src="/logo-portibras.png" alt="PORTIBRAS" className="h-6 w-auto object-contain" />
      </span>

      {/* Número da versão: sobe a cada atualização publicada */}
      <span className="topo-chip" title={`Versão ${__APP_VERSAO__} · commit ${__APP_COMMIT__ || "—"} · publicada em ${__APP_BUILD__}`}>
        <b>v{__APP_VERSAO__}</b>
      </span>

      {/* Dias que faltam para acabar o ano */}
      <span className="topo-chip max-md:!hidden" title={`Hoje é ${new Date().toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" })}`}>
        <CalendarClock className="h-3.5 w-3.5" />
        {dias === 0 ? `Último dia de ${ano}!` : <><b>{dias}</b>&nbsp;{dias === 1 ? "dia" : "dias"}<span className="max-sm:hidden">&nbsp;para acabar {ano}</span></>}
      </span>

      {/* Previsão do tempo de hoje */}
      {clima && (
        <span className="topo-chip max-md:!hidden" title={`${clima.local}: ${clima.texto}. Mín ${clima.min}° · Máx ${clima.max}° · chance de chuva ${clima.chuva}%`}>
          <span className="text-sm leading-none">{clima.emoji}</span>
          <b>{clima.agora}°</b>
          <span className="max-lg:hidden">{clima.min}°/{clima.max}° · 💧{clima.chuva}%</span>
          <span className="max-xl:hidden opacity-80">· {clima.local}</span>
        </span>
      )}

      <MarcadoresDoDia />

      <div className="ml-auto flex min-w-0 items-center gap-2 md:gap-3">
        {permitido && n > 0 && (
          <button type="button" onClick={abrirConversas}
            className={cn("flex min-w-0 items-center gap-2 rounded-full bg-white/90 px-3 py-0.5 text-xs font-semibold text-amber-700 shadow-sm", novo && "animate-pulse")}>
            <span className="relative flex h-2 w-2 flex-shrink-0"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-500 opacity-75" /><span className="relative inline-flex h-2 w-2 rounded-full bg-amber-500" /></span>
            <span className="truncate max-md:hidden">{n === 1 ? "1 cliente aguardando atendimento" : `${n} clientes aguardando atendimento`}</span>
            <span className="md:hidden">{n}</span>
          </button>
        )}

        {/* Usuários online agora */}
        {online.length > 0 && (
          <span className="topo-chip" title={`Online agora: ${online.join(", ")}`}>
            <Users className="h-3.5 w-3.5" />
            <b>{online.length}</b><span className="max-sm:hidden">&nbsp;online</span>
          </span>
        )}

        {/* Perfil: foto + nome */}
        <input ref={fotoInput} type="file" accept="image/*" className="hidden" onChange={escolherFoto} />
        <div className="relative flex-shrink-0">
          <button type="button" onClick={() => setPerfilAberto(v => !v)} title="Foto do perfil" aria-label="Perfil e foto" aria-expanded={perfilAberto}
            className="flex items-center gap-2 rounded-full py-0.5 pl-0.5 pr-1 transition hover:bg-white/15 md:pr-2.5">
            <span className="group relative flex h-7 w-7 items-center justify-center overflow-hidden rounded-full bg-white/25 text-xs font-bold text-white ring-2 ring-white/70">
              {foto ? <img src={foto} alt={usuario?.nome ?? "Foto"} className="h-full w-full object-cover" /> : (usuario?.nome ?? "P").charAt(0).toUpperCase()}
            </span>
            <span className="max-w-[9rem] truncate text-xs font-semibold max-md:hidden">{usuario?.nome ?? "PORTIBRAS"}</span>
          </button>
          {perfilAberto && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setPerfilAberto(false)} />
              <div className="absolute right-0 top-9 z-50 w-48 rounded-2xl border border-black/5 p-1.5 text-gray-800 shadow-2xl" style={{ background: "var(--pd-solid, #fff)" }}>
                <p className="truncate px-3 pb-1 pt-1.5 text-xs font-bold md:hidden">{usuario?.nome}</p>
                <Link to="/painel/perfil" onClick={() => setPerfilAberto(false)} className="sb-item w-full !py-2 text-xs"><User className="h-4 w-4" />Meu painel</Link>
                <button type="button" onClick={() => { setPerfilAberto(false); fotoInput.current?.click(); }} className="sb-item w-full !py-2 text-xs"><Camera className="h-4 w-4" />{foto ? "Trocar foto" : "Adicionar foto"}</button>
                {foto && <button type="button" onClick={() => { setPerfilAberto(false); void removerFoto(); }} className="sb-item w-full !py-2 text-xs hover:!text-red-500"><X className="h-4 w-4" />Remover foto</button>}
              </div>
            </>
          )}
        </div>

        {permitido && (
          <button type="button" onClick={() => setAberto((v) => !v)} aria-label={n ? `${n} clientes aguardando` : "Avisos de clientes"} aria-expanded={aberto}
            className="relative flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-white transition hover:bg-white/15">
            <Bell className={cn("h-[18px] w-[18px]", n > 0 && "text-amber-200")} />
            {n > 0 && <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">{n > 9 ? "9+" : n}</span>}
          </button>
        )}
      </div>
      {fotoMsg && <p className="absolute right-3 top-11 z-50 max-w-xs rounded-xl bg-black/80 px-3 py-1.5 text-[11px] leading-snug text-white shadow-lg">{fotoMsg}</p>}

      {permitido && aberto && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setAberto(false)} />
          <div className="absolute right-2 top-11 z-50 w-[min(24rem,calc(100vw-1rem))] overflow-hidden rounded-2xl border border-white/10 bg-[#101612]/95 text-white shadow-2xl backdrop-blur-xl">
            <p className="px-4 pb-2 pt-3 text-sm font-bold">Clientes falando conosco</p>
            <div className="max-h-[22rem] overflow-y-auto border-t border-white/10">
              {n === 0 ? (
                <p className="px-5 py-8 text-center text-sm text-white/60">Nenhum cliente aguardando. Tudo em dia.</p>
              ) : lista.map((c) => (
                <button key={c.id} type="button" onClick={abrirConversas} className="flex w-full items-start gap-3 border-b border-white/5 px-4 py-3 text-left hover:bg-white/5">
                  <span className="mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-amber-400/20 text-amber-300"><MessageCircle className="h-4 w-4" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-sm font-semibold">{c.cliente_nome ?? c.cnpj}</span>
                      <span className="flex-shrink-0 text-[11px] text-white/40">{hora(c.atualizado_em)}</span>
                    </span>
                    {c.assunto && c.assunto !== "Conversa com a equipe" && <span className="block text-[11px] font-medium text-[#5eea8a]">{c.assunto}</span>}
                    <span className="mt-0.5 line-clamp-2 text-xs text-white/65">{c.ultimo_autor === "bot" ? "Bot: " : ""}{c.ultima_msg}</span>
                  </span>
                </button>
              ))}
            </div>
            <button type="button" onClick={abrirConversas} className="w-full border-t border-white/10 px-4 py-2.5 text-center text-xs font-semibold text-[#5eea8a] hover:bg-white/5">Abrir Conversas do portal</button>
          </div>
        </>
      )}
    </div>
  );
}
