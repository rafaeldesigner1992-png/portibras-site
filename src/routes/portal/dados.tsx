import { SeletorSom } from "@/components/SeletorSom";
import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { Check, Send } from "lucide-react";
import { Pagina, Cartao, Selo, Vazio, botaoPrimario } from "@/components/portal/ui";
import { usePortalDados } from "@/portal/dadosReais";
import { portal } from "@/lib/portalClient";
import { avisarEquipe } from "@/portal/alerta";

export const Route = createFileRoute("/portal/dados")({
  component: MeusDados,
});

type Tipo = "email" | "telefone" | "sindico";
type Pedido = { id: string; tipo: Tipo; valor: string; detalhe: string | null; status: "pendente" | "aprovado" | "recusado"; criado_em: string };

const ROTULO: Record<Tipo, string> = { email: "Adicionar e-mail", telefone: "Adicionar telefone", sindico: "Trocar síndico" };
const TOM = { pendente: "amarelo", aprovado: "verde", recusado: "vermelho" } as const;
const TEXTO_STATUS = { pendente: "Em análise", aprovado: "Atualizado", recusado: "Não aceito" } as const;

const fmtTel = (d: string) => {
  const n = d.replace(/^55(?=\d{10,11}$)/, "");
  return n.length === 11 ? `(${n.slice(0, 2)}) ${n.slice(2, 7)}-${n.slice(7)}` : n.length === 10 ? `(${n.slice(0, 2)}) ${n.slice(2, 6)}-${n.slice(6)}` : d;
};

function MeusDados() {
  const dados = usePortalDados();
  const [tipo, setTipo] = useState<Tipo>("email");
  const [valor, setValor] = useState("");
  const [detalhe, setDetalhe] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [pedidos, setPedidos] = useState<Pedido[]>([]);

  const carregar = useCallback(async () => {
    if (!portal || !dados.cnpj) return;
    const { data } = await portal.from("solicitacoes_dados").select("id,tipo,valor,detalhe,status,criado_em")
      .eq("cnpj", dados.cnpj).order("criado_em", { ascending: false }).limit(30);
    setPedidos((data as Pedido[]) ?? []);
  }, [dados.cnpj]);
  useEffect(() => { void carregar(); }, [carregar]);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    if (dados.demo || !portal || !dados.cnpj) { setMsg({ ok: false, texto: "Disponível apenas com o seu CNPJ vinculado." }); return; }
    setEnviando(true);
    const { data, error } = await portal.rpc("solicitar_alteracao", {
      p_cnpj: dados.cnpj, p_tipo: tipo, p_valor: valor, p_detalhe: tipo === "sindico" ? detalhe || null : null,
    });
    setEnviando(false);
    if (error) {
      setMsg({ ok: false, texto: String(error.message).includes("muitas") ? "Muitos pedidos seguidos. Tente de novo em 1 hora." : "Não foi possível enviar agora. Tente novamente em instantes." });
      return;
    }
    const r = String(data);
    if (r === "ok") { avisarEquipe(); setMsg({ ok: true, texto: "Pedido enviado. Nossa equipe confere e atualiza o seu cadastro." }); setValor(""); setDetalhe(""); await carregar(); }
    else if (r === "ja_pendente") setMsg({ ok: false, texto: "Você já enviou esse pedido e ele está em análise." });
    else if (r === "fila_cheia") setMsg({ ok: false, texto: "Há muitos pedidos em análise. Aguarde a resposta da equipe." });
    else setMsg({ ok: false, texto: tipo === "email" ? "E-mail inválido. Confira o endereço." : tipo === "telefone" ? "Telefone inválido. Use DDD + número." : "Confira o nome informado." });
  }

  return (
    <Pagina titulo="Meus dados" subtitulo="Mantenha o contato do seu condomínio em dia. A equipe da Portibras confere cada alteração antes de atualizar o cadastro.">
      <Cartao>
        <form onSubmit={enviar} className="space-y-3">
          <div>
            <label className="label-field">O que você quer alterar?</label>
            <select value={tipo} onChange={(e) => { setTipo(e.target.value as Tipo); setValor(""); setDetalhe(""); setMsg(null); }} className="input-field">
              {(Object.keys(ROTULO) as Tipo[]).map((t) => <option key={t} value={t}>{ROTULO[t]}</option>)}
            </select>
          </div>
          <div>
            <label className="label-field">{tipo === "email" ? "Novo e-mail" : tipo === "telefone" ? "Telefone com DDD" : "Nome do novo síndico"}</label>
            <input required value={valor} onChange={(e) => setValor(e.target.value)} className="input-field"
              type={tipo === "email" ? "email" : "text"} inputMode={tipo === "telefone" ? "tel" : undefined} maxLength={tipo === "sindico" ? 120 : 200}
              placeholder={tipo === "email" ? "nome@exemplo.com.br" : tipo === "telefone" ? "(21) 99999-9999" : "Nome completo"} />
          </div>
          {tipo === "sindico" && (
            <div>
              <label className="label-field">Telefone ou e-mail do novo síndico (opcional)</label>
              <input value={detalhe} onChange={(e) => setDetalhe(e.target.value)} className="input-field" maxLength={120} />
            </div>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <button disabled={enviando} className={botaoPrimario}><Send className="h-4 w-4" /> {enviando ? "Enviando..." : "Enviar para a Portibras"}</button>
            {msg && <span className={`flex items-center gap-1 text-sm ${msg.ok ? "text-[#1a6b2f] dark:text-[#5eea8a]" : "text-red-500"}`}>{msg.ok && <Check className="h-4 w-4" />}{msg.texto}</span>}
          </div>
        </form>
      </Cartao>

      <Cartao>
        <h2 className="text-sm font-semibold text-gray-900">Som das mensagens</h2>
        <p className="mb-3 mt-0.5 text-xs text-gray-500">Toca quando a equipe da Portibras responde. Vale para este aparelho; toque no play para ouvir.</p>
        <SeletorSom alvo="portal" />
      </Cartao>

      <div>
        <h2 className="mb-2 text-sm font-semibold text-gray-900">Seus pedidos</h2>
        {pedidos.length === 0 && <Vazio texto="Você ainda não pediu nenhuma alteração." />}
        <div className="space-y-3">
          {pedidos.map((p) => (
            <Cartao key={p.id}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-gray-900">{ROTULO[p.tipo]}: {p.tipo === "telefone" ? fmtTel(p.valor) : p.valor}</p>
                  {p.detalhe && <p className="text-xs text-gray-500">{p.detalhe}</p>}
                  <p className="mt-0.5 text-xs text-gray-500">Enviado em {new Date(p.criado_em).toLocaleDateString("pt-BR")}</p>
                </div>
                <Selo tom={TOM[p.status]}>{TEXTO_STATUS[p.status]}</Selo>
              </div>
            </Cartao>
          ))}
        </div>
      </div>
    </Pagina>
  );
}
