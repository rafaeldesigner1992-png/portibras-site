import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Camera, Check, Send } from "lucide-react";
import { Pagina, Cartao, Selo, Vazio, botaoPrimario } from "@/components/portal/ui";
import { usePortalDados } from "@/portal/dadosReais";
import { portal } from "@/lib/portalClient";
import { ChatCliente } from "@/components/portal/ChatCliente";
import { avisarEquipe } from "@/portal/alerta";

export const Route = createFileRoute("/portal/chamados")({
  component: Chamados,
});

const TOM = { "Aberto": "amarelo", "Em atendimento": "azul", "Resolvido": "verde" } as const;

function Chamados() {
  const dados = usePortalDados();
  const [local, setLocal] = useState<typeof dados.chamados>([]);
  const lista = dados.demo ? [...local, ...dados.chamados] : dados.chamados;
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [assunto, setAssunto] = useState("");
  const [arquivo, setArquivo] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [aberto, setAberto] = useState<string | null>(null);

  async function abrir(e: React.FormEvent) {
    e.preventDefault();
    if (!assunto.trim()) return;
    setErro(null);
    if (dados.demo) {
      const hoje = new Date().toLocaleDateString("pt-BR");
      setLocal(l => [{ id: `n${l.length}`, abertoEm: hoje, assunto: assunto.trim(), status: "Aberto" }, ...l]);
    } else {
      if (!portal || !dados.cnpj) return;
      setEnviando(true);
      const { data: novoId, error } = await portal.rpc("abrir_conversa", { p_cnpj: dados.cnpj, p_texto: assunto.trim() });
      setEnviando(false);
      if (error) { setErro("Não foi possível abrir o chamado agora. Tente novamente em instantes."); return; }
      avisarEquipe();
      await dados.recarregar();
      if (typeof novoId === "string") setAberto(novoId);
    }
    setAssunto(""); setArquivo(null); setOk(true);
    setTimeout(() => setOk(false), 4000);
  }

  const atual = aberto ? lista.find(c => c.id === aberto) : null;
  if (aberto && !dados.demo) {
    return (
      <Pagina titulo="Chamados" subtitulo="Converse com a equipe da Portibras. Tudo fica registrado aqui.">
        <ChatCliente id={aberto} titulo={atual?.assunto ?? "Chamado"} onVoltar={() => setAberto(null)} onMudou={() => void dados.recarregar()} />
      </Pagina>
    );
  }

  return (
    <Pagina titulo="Chamados" subtitulo="Relate um problema com a porta e acompanhe o atendimento. Você pode anexar foto ou vídeo.">
      <Cartao>
        <form onSubmit={abrir} className="space-y-3">
          <div>
            <label className="label-field">O que está acontecendo?</label>
            <textarea rows={3} required value={assunto} onChange={e => setAssunto(e.target.value)} className="input-field" placeholder="Ex.: a porta do 5º andar não fecha sozinha." />
          </div>
          {dados.demo && <div>
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-gray-200 px-3 py-3 text-sm text-gray-600 hover:bg-gray-100">
              <Camera className="h-4 w-4 text-[#1a6b2f] dark:text-[#5eea8a]" />
              {arquivo ?? "Anexar foto ou vídeo (opcional)"}
              <input type="file" accept="image/*,video/*" className="hidden" onChange={e => setArquivo(e.target.files?.[0]?.name ?? null)} />
            </label>
          </div>}
          <div className="flex items-center gap-3">
            <button disabled={enviando} className={botaoPrimario}><Send className="h-4 w-4" /> {enviando ? "Enviando..." : "Abrir chamado"}</button>
            {ok && <span className="flex items-center gap-1 text-sm text-[#1a6b2f] dark:text-[#5eea8a]"><Check className="h-4 w-4" /> Chamado registrado{dados.demo ? " (demonstração)" : ". Nossa equipe foi avisada"}.</span>}
            {erro && <span className="text-sm text-red-500">{erro}</span>}
          </div>
        </form>
      </Cartao>

      {lista.length === 0 && <Vazio texto="Você ainda não abriu nenhum chamado." />}
      <div className="space-y-3">
        {lista.map(c => (
          <Cartao key={c.id} className={dados.demo ? "" : "cursor-pointer transition hover:border-[#1a6b2f]/50"}>
            <div className="flex flex-wrap items-start justify-between gap-2" onClick={() => { if (!dados.demo) setAberto(c.id); }}>
              <p className="text-sm font-medium text-gray-900">{c.assunto}</p>
              <Selo tom={TOM[c.status]}>{c.status}</Selo>
            </div>
            <p className="mt-1 text-xs text-gray-500">Aberto em {c.abertoEm}{!dados.demo && " · toque para conversar"}</p>
          </Cartao>
        ))}
      </div>
    </Pagina>
  );
}
