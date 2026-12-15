import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { CalendarPlus, Loader2, MessageCircle, Plus, Receipt, UserCog, Wrench, X } from "lucide-react";
import { SalaConversa, type Sala } from "@/components/portal/SalaConversa";
import { horaLista, useConversas } from "@/portal/conversas";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/portal/conversas")({
  validateSearch: (s: Record<string, unknown>): { c?: string } => ({ c: typeof s.c === "string" ? s.c : undefined }),
  component: Conversas,
});

type Filtro = "todas" | "nao_lidas" | "chamados";

const NOVAS = [
  { assunto: "Conversa com a equipe", rotulo: "Falar com a equipe", icone: MessageCircle },
  { assunto: "Pedido de visita", rotulo: "Pedir uma visita", icone: CalendarPlus },
  { assunto: "Problema em porta", rotulo: "Problema em porta", icone: Wrench },
  { assunto: "Financeiro", rotulo: "Financeiro", icone: Receipt },
  { assunto: "Atualização de dados", rotulo: "Atualizar dados", icone: UserCog },
] as const;

function Conversas() {
  const { c } = Route.useSearch();
  const { lista, carregando } = useConversas();
  const nav = useNavigate();
  const [sala, setSala] = useState<Sala | null>(null);
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const [menu, setMenu] = useState(false);
  const contador = useRef(0);

  function abrirNova(assunto: string) {
    contador.current += 1;
    setSala({ chave: `n${contador.current}`, id: null, assunto });
    setMenu(false);
    nav({ to: "/portal/conversas", search: { c: "nova" }, replace: true });
  }

  // A URL decide qual sala está aberta: ?c=<id>, ?c=falar (retoma a conversa aberta ou começa uma) ou ?c=nova
  useEffect(() => {
    if (!c) { setSala((s) => (s ? null : s)); return; }
    if (c === "falar") {
      if (carregando) return;
      const aberta = lista.find((x) => x.status !== "encerrada" && !x.evolucao);
      if (aberta) nav({ to: "/portal/conversas", search: { c: aberta.id }, replace: true });
      else abrirNova("Conversa com a equipe");
      return;
    }
    if (c === "nova") { setSala((s) => s ?? { chave: "n0", id: null, assunto: "Conversa com a equipe" }); return; }
    setSala((s) => (s?.id === c ? s : { chave: c, id: c, assunto: "Conversa com a equipe" }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c, carregando]);

  const visiveis = lista.filter((x) => (filtro === "nao_lidas" ? x.nao_lidas > 0 : filtro === "chamados" ? !!x.evolucao : true));
  const naoLidas = lista.filter((x) => x.nao_lidas > 0).length;
  const resumo = sala?.id ? lista.find((x) => x.id === sala.id) : undefined;

  const pills: [Filtro, string][] = [["todas", "Todas"], ["nao_lidas", naoLidas ? `Não lidas ${naoLidas}` : "Não lidas"], ["chamados", "Chamados"]];

  return (
    <div className="md:p-6">
      <div className="relative md:grid md:h-[calc(100dvh-9rem)] md:min-h-[480px] md:grid-cols-[22rem_minmax(0,1fr)] md:overflow-hidden md:rounded-2xl md:border md:border-gray-200 md:bg-white md:shadow-sm">
        {/* Lista de conversas */}
        <section className="flex min-h-0 flex-col md:border-r md:border-gray-200">
          <div className="px-4 pb-3 pt-4 md:px-5">
            <h1 className="text-xl font-bold text-gray-900">Conversas</h1>
            <p className="mt-0.5 text-xs text-gray-500">Seu canal direto com a equipe Portibras.</p>
            <div className="mt-3 flex gap-2">
              {pills.map(([k, rot]) => (
                <button key={k} type="button" onClick={() => setFiltro(k)}
                  className={cn("rounded-full px-3.5 py-1.5 text-xs font-semibold transition",
                    filtro === k ? "bg-[#1a6b2f] text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200")}>
                  {rot}
                </button>
              ))}
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto pb-28 md:pb-20">
            {carregando && <p className="flex items-center justify-center gap-2 py-8 text-xs text-gray-500"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Carregando…</p>}

            {!carregando && lista.length === 0 && (
              <div className="mx-4 mt-6 rounded-3xl border border-dashed border-gray-300 p-8 text-center">
                <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#1a6b2f]/15"><MessageCircle className="h-6 w-6 text-[#1a6b2f] dark:text-[#5eea8a]" /></span>
                <p className="mt-4 text-sm font-bold text-gray-900">Nenhuma conversa ainda</p>
                <p className="mt-1 text-xs text-gray-500">Escreva para a equipe quando precisar. Quando virar um chamado ou uma solicitação, ela ganha um protocolo.</p>
                <button type="button" onClick={() => abrirNova("Conversa com a equipe")} className="mt-5 rounded-full bg-[#1a6b2f] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#218a3a]">Começar uma conversa</button>
              </div>
            )}

            {!carregando && lista.length > 0 && visiveis.length === 0 && (
              <p className="px-6 py-10 text-center text-sm text-gray-500">{filtro === "nao_lidas" ? "Nenhuma mensagem nova. Tudo em dia." : "Nenhum chamado ou solicitação ainda."}</p>
            )}

            {visiveis.map((x) => (
              <button key={x.id} type="button" onClick={() => nav({ to: "/portal/conversas", search: { c: x.id } })}
                className={cn("flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-gray-50 md:px-5", sala?.id === x.id && "bg-[#1a6b2f]/10")}>
                <img src="/icons/portal-icon-192.png" alt="" className="h-12 w-12 flex-shrink-0 rounded-full" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className={cn("truncate text-sm text-gray-900", x.nao_lidas > 0 ? "font-bold" : "font-semibold")}>{x.assunto}</span>
                    <span className={cn("flex-shrink-0 text-[11px]", x.nao_lidas > 0 ? "font-semibold text-[#1a6b2f] dark:text-[#5eea8a]" : "text-gray-400")}>{horaLista(x.ultimo_em)}</span>
                  </span>
                  <span className="mt-0.5 flex items-center gap-2">
                    <span className={cn("min-w-0 flex-1 truncate text-xs", x.nao_lidas > 0 ? "font-medium text-gray-800" : "text-gray-500")}>
                      {x.ultimo_autor === "cliente" ? "Você: " : x.ultimo_autor === "bot" ? "Assistente: " : ""}{x.ultimo_texto}
                    </span>
                    {x.nao_lidas > 0 && <span className="flex h-5 min-w-5 flex-shrink-0 items-center justify-center rounded-full bg-[#1a6b2f] px-1.5 text-[11px] font-bold text-white">{x.nao_lidas}</span>}
                  </span>
                  {(x.protocolo || x.status === "encerrada") && (
                    <span className="mt-1 flex items-center gap-1.5">
                      {x.protocolo && <span className="rounded-full bg-purple-500/15 px-2 py-0.5 text-[10px] font-bold text-purple-700 dark:text-purple-300">{x.protocolo}</span>}
                      {x.status === "encerrada" && <span className="rounded-full bg-gray-200 px-2 py-0.5 text-[10px] font-semibold text-gray-600">Concluído</span>}
                    </span>
                  )}
                </span>
              </button>
            ))}
          </div>

          {/* Botão + (vidro escuro) */}
          <div className="fixed bottom-24 right-4 z-30 md:absolute md:bottom-5 md:right-5">
            {menu && (
              <>
                <div className="fixed inset-0" onClick={() => setMenu(false)} />
                <div className="pt-pop absolute bottom-full right-0 mb-3 w-64 overflow-hidden rounded-3xl border border-white/10 bg-[#101612]/90 p-2 text-white shadow-2xl backdrop-blur-xl">
                  {NOVAS.map(({ assunto, rotulo, icone: Icone }) => (
                    <button key={assunto} type="button" onClick={() => abrirNova(assunto)}
                      className="flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left text-sm font-medium transition hover:bg-white/10">
                      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10"><Icone className="h-4 w-4 text-[#5eea8a]" /></span>
                      {rotulo}
                    </button>
                  ))}
                </div>
              </>
            )}
            <button type="button" onClick={() => setMenu((v) => !v)} aria-label={menu ? "Fechar menu" : "Nova conversa"} aria-expanded={menu}
              className="relative flex h-14 w-14 items-center justify-center rounded-full border border-white/15 bg-[#101612]/90 text-white shadow-xl backdrop-blur-xl transition active:scale-95">
              {menu ? <X className="h-6 w-6" /> : <Plus className="h-6 w-6" />}
            </button>
          </div>
        </section>

        {/* Sala aberta */}
        {sala ? (
          <div className="fixed inset-0 z-50 flex flex-col bg-[#f6f8f6] dark:bg-[#0a110c] md:static md:z-auto md:min-h-0 md:bg-transparent md:dark:bg-transparent">
            <SalaConversa
              key={sala.chave}
              sala={sala}
              resumo={resumo}
              onVoltar={() => nav({ to: "/portal/conversas", search: { c: undefined } })}
              onCriada={(id) => { setSala((s) => (s ? { ...s, id } : s)); nav({ to: "/portal/conversas", search: { c: id }, replace: true }); }}
            />
          </div>
        ) : (
          <div className="hidden flex-col items-center justify-center bg-[#eef3ee] p-8 text-center dark:bg-black/25 md:flex">
            <img src="/icons/portal-icon-192.png" alt="" className="h-20 w-20 rounded-3xl shadow-lg" />
            <p className="mt-5 text-lg font-bold text-gray-900">Portibras Conversas</p>
            <p className="mt-1 max-w-xs text-sm text-gray-500">Selecione uma conversa ou comece uma nova. Tudo fica registrado e você é avisado pelo sino quando respondermos.</p>
            <button type="button" onClick={() => abrirNova("Conversa com a equipe")} className="mt-6 rounded-full bg-[#1a6b2f] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#218a3a]">Nova conversa</button>
          </div>
        )}
      </div>
    </div>
  );
}
