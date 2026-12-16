import { SeletorSom } from "@/components/SeletorSom";
import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { Building2, Check, ChevronRight, Mail, MapPin, Pencil, Phone, Send, UserRound, Volume2 } from "lucide-react";
import { Janela } from "@/components/portal/Janela";
import { SONS, somEscolhido } from "@/lib/somAlerta";
import { cn } from "@/lib/utils";
import { Pagina, Cartao, Selo, Vazio, botaoPrimario } from "@/components/portal/ui";
import { usePortalDados } from "@/portal/dadosReais";
import { portal } from "@/lib/portalClient";
import { avisarEquipe } from "@/portal/alerta";

export const Route = createFileRoute("/portal/dados")({
  component: MeusDados,
});

type Tipo = "email" | "telefone" | "sindico";
type Pedido = { id: string; tipo: Tipo; valor: string; detalhe: string | null; status: "pendente" | "aprovado" | "recusado"; criado_em: string; decidido_em: string | null };

const ROTULO: Record<Tipo, string> = { email: "Adicionar e-mail", telefone: "Adicionar telefone", sindico: "Trocar síndico" };
const TOM = { pendente: "amarelo", aprovado: "verde", recusado: "vermelho" } as const;
const TEXTO_STATUS = { pendente: "Em análise", aprovado: "Atualizado", recusado: "Não aceito" } as const;

type Cadastro = { endereco?: string; bairro?: string; cidade?: string; uf?: string; cep?: string; sindico?: string; emails?: string[]; telefones?: string[] };
const CAD_DEMO: Cadastro = { endereco: "Rua Exemplo, 100", bairro: "Centro", cidade: "Rio de Janeiro", uf: "RJ", cep: "20000-000", sindico: "Maria Souza", emails: ["sindico@exemplo.com.br"], telefones: ["(21) 99999-0000"] };
const dataCurta = (d: string) => new Date(d).toLocaleDateString("pt-BR");

function Linha({ icone: Icone, rotulo, children }: { icone: typeof Mail; rotulo: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 py-3">
      <span className="mt-0.5 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-[#1a6b2f]/10 text-[#1a6b2f] dark:text-[#5eea8a]"><Icone className="h-4 w-4" /></span>
      <div className="min-w-0 flex-1">
        <p className="text-xs text-gray-500">{rotulo}</p>
        <div className="break-words text-sm font-medium text-gray-900">{children}</div>
      </div>
    </div>
  );
}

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
  const [aba, setAba] = useState<"cadastro" | "alterar" | "historico">("cadastro");
  const [somAberto, setSomAberto] = useState(false);
  const [nomeSom, setNomeSom] = useState("");
  const [cad, setCad] = useState<Cadastro | "erro" | null>(null);

  useEffect(() => {
    const id = somEscolhido("portal");
    setNomeSom(id === "desligado" ? "Sem som" : SONS.find((x) => x.id === id)?.nome ?? "");
  }, [somAberto]);

  const carregarCadastro = useCallback(async () => {
    if (dados.demo || !portal || !dados.cnpj) { setCad(CAD_DEMO); return; }
    const { data } = await portal.from("clientes_portal").select("cadastro").eq("cnpj", dados.cnpj).limit(1);
    const linha = (data as { cadastro: Cadastro }[] | null)?.[0];
    setCad(linha ? linha.cadastro ?? {} : "erro");
  }, [dados.cnpj, dados.demo]);
  useEffect(() => { void carregarCadastro(); }, [carregarCadastro, pedidos]);

  const carregar = useCallback(async () => {
    if (!portal || !dados.cnpj) return;
    const { data } = await portal.from("solicitacoes_dados").select("id,tipo,valor,detalhe,status,criado_em,decidido_em")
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

  const pend = pedidos.filter((p) => p.status === "pendente").length;
  const abas: [typeof aba, string, number?][] = [["cadastro", "Cadastro"], ["alterar", "Alterar"], ["historico", "Histórico", pend]];
  const cd = typeof cad === "object" && cad ? cad : null;
  const endereco = [cd?.endereco, cd?.bairro].filter(Boolean).join(" · ");
  const cidade = [[cd?.cidade, cd?.uf].filter(Boolean).join(" - "), cd?.cep].filter(Boolean).join(" · ");

  return (
    <Pagina titulo="Meus dados" subtitulo="Confira o cadastro do seu condomínio. Para mudar algo, envie um pedido: a equipe da Portibras confere antes de atualizar.">
      <div role="tablist" className="flex gap-1 rounded-full border border-gray-200 bg-white/60 p-1 backdrop-blur dark:border-white/10 dark:bg-white/5">
        {abas.map(([k, rot, n]) => (
          <button key={k} type="button" role="tab" aria-selected={aba === k} onClick={() => setAba(k)}
            className={cn("flex-1 rounded-full px-3 py-2 text-sm font-semibold transition", aba === k ? "bg-[#1a6b2f] text-white shadow" : "text-gray-600 hover:text-gray-900")}>
            {rot}{!!n && <span className="ml-1.5 rounded-full bg-amber-400 px-1.5 text-[10px] font-bold text-black">{n}</span>}
          </button>
        ))}
      </div>

      {aba === "cadastro" && (
        <Cartao>
          {!cad ? <p className="py-6 text-center text-sm text-gray-500">Carregando...</p> : cad === "erro" ? (
            <div className="py-6 text-center">
              <p className="text-sm text-gray-500">Não foi possível carregar o cadastro agora.</p>
              <button type="button" onClick={() => void carregarCadastro()} className="mt-3 rounded-full border border-[#1a6b2f]/40 px-4 py-2 text-sm font-semibold text-[#1a6b2f] dark:text-[#5eea8a]">Tentar de novo</button>
            </div>
          ) : (
            <div className="divide-y divide-gray-200/70 dark:divide-white/10">
              <Linha icone={Building2} rotulo="Condomínio">
                <p>{dados.cliente.nome}</p>
                <p className="text-xs font-normal text-gray-500">CNPJ {dados.cliente.cnpj}</p>
              </Linha>
              <Linha icone={MapPin} rotulo="Endereço">
                {endereco || cidade ? <>{endereco && <p>{endereco}</p>}{cidade && <p className="text-xs font-normal text-gray-500">{cidade}</p>}</> : <span className="font-normal text-gray-400">Não informado</span>}
              </Linha>
              <Linha icone={UserRound} rotulo="Síndico">{cd?.sindico || <span className="font-normal text-gray-400">Não informado</span>}</Linha>
              <Linha icone={Mail} rotulo="E-mails">
                {cd?.emails?.length ? cd.emails.map((e) => <p key={e}>{e}</p>) : <span className="font-normal text-gray-400">Nenhum cadastrado</span>}
              </Linha>
              <Linha icone={Phone} rotulo="Telefones">
                {cd?.telefones?.length ? cd.telefones.map((t) => <p key={t}>{/^[\d\s+]+$/.test(t) ? fmtTel(t.replace(/\D/g, "")) : t}</p>) : <span className="font-normal text-gray-400">Nenhum cadastrado</span>}
              </Linha>
            </div>
          )}
          <button type="button" onClick={() => setAba("alterar")} className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl border border-[#1a6b2f]/40 py-2.5 text-sm font-semibold text-[#1a6b2f] dark:text-[#5eea8a]">
            <Pencil className="h-4 w-4" /> Pedir alteração
          </button>
        </Cartao>
      )}

      {aba === "alterar" && (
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
      )}

      {aba === "historico" && (
        <div className="space-y-3">
          {pedidos.length === 0 && <Vazio texto="Você ainda não pediu nenhuma alteração." />}
          {pedidos.map((p) => (
            <Cartao key={p.id}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-gray-900">{ROTULO[p.tipo]}: {p.tipo === "telefone" ? fmtTel(p.valor) : p.valor}</p>
                  {p.detalhe && <p className="text-xs text-gray-500">{p.detalhe}</p>}
                  <p className="mt-0.5 text-xs text-gray-500">Enviado em {dataCurta(p.criado_em)}{p.decidido_em && ` · respondido em ${dataCurta(p.decidido_em)}`}</p>
                </div>
                <Selo tom={TOM[p.status]}>{TEXTO_STATUS[p.status]}</Selo>
              </div>
            </Cartao>
          ))}
        </div>
      )}

      <Cartao>
        <button type="button" onClick={() => setSomAberto(true)} className="flex w-full items-center gap-3 text-left">
          <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-[#1a6b2f]/10 text-[#1a6b2f] dark:text-[#5eea8a]"><Volume2 className="h-4 w-4" /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-gray-900">Som das mensagens</span>
            <span className="block text-xs text-gray-500">{nomeSom || "Cristal"} · neste aparelho</span>
          </span>
          <ChevronRight className="h-4 w-4 text-gray-400" />
        </button>
      </Cartao>

      <Janela aberta={somAberto} titulo="Som das mensagens" onFechar={() => setSomAberto(false)}>
        <p className="mb-3 text-xs text-gray-500">Toca quando a equipe da Portibras responde. Toque no play para ouvir.</p>
        <SeletorSom alvo="portal" />
      </Janela>
    </Pagina>
  );
}
