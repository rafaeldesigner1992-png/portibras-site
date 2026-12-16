import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { portal } from "@/lib/portalClient";
import { useAuthPortal } from "@/portal/auth";
import {
  AGENDAMENTOS_DEMO, CHAMADOS_DEMO, CLIENTE_DEMO, COBRANCAS_DEMO, DOCUMENTOS_DEMO, SERVICOS_DEMO, VISTORIAS_DEMO,
  type Agendamento, type Chamado, type Cobranca, type Documento, type ServicoDTE, type VistoriaDTS,
} from "@/portal/dados";

// Dados do portal: reais (banco do portal, filtrados pelas regras de acesso do CNPJ aprovado)
// ou, só quando o banco não está configurado, os de demonstração.
export type DadosPortal = {
  demo: boolean;
  carregando: boolean;
  cliente: { nome: string; cnpj: string };
  cnpj: string | null;
  servicos: ServicoDTE[];
  vistorias: VistoriaDTS[];
  agendamentos: Agendamento[];
  chamados: Chamado[];
  documentos: Documento[];
  cobrancas: Cobranca[];
  andamentos: { id: string; titulo: string; etapa: string; percentual: number }[];
  recarregar: () => Promise<void>;
};

const DEMO: DadosPortal = {
  demo: true, carregando: false, cliente: { nome: CLIENTE_DEMO.nome, cnpj: CLIENTE_DEMO.cnpj }, cnpj: null,
  servicos: SERVICOS_DEMO, vistorias: VISTORIAS_DEMO, agendamentos: AGENDAMENTOS_DEMO, chamados: CHAMADOS_DEMO,
  documentos: DOCUMENTOS_DEMO, cobrancas: COBRANCAS_DEMO, andamentos: [{ id: "demo", titulo: "Troca de molas e fechaduras", etapa: "Em execução", percentual: 67 }], recarregar: async () => {},
};

const Ctx = createContext<DadosPortal>(DEMO);
export const usePortalDados = () => useContext(Ctx);

const fmtCnpj = (c: string) => c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
const dataBR = (d: string | null | undefined) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "");

/* eslint-disable @typescript-eslint/no-explicit-any */
export function DadosProvider({ children }: { children: React.ReactNode }) {
  const { configurado, session, aprovados } = useAuthPortal();
  const cnpj = aprovados[0]?.cnpj ?? null;
  const [estado, setEstado] = useState<DadosPortal>({ ...DEMO, demo: false, carregando: true, servicos: [], vistorias: [], agendamentos: [], chamados: [], documentos: [], cobrancas: [], andamentos: [], cliente: { nome: "", cnpj: "" } });

  const carregar = useCallback(async () => {
    if (!portal || !cnpj) return;
    const pt = portal;
    const buscar = () => Promise.all([
      pt.from("clientes_portal").select("nome,cnpj").eq("cnpj", cnpj).limit(1),
      pt.from("servicos_portal").select("*").eq("cnpj", cnpj).order("data_servico", { ascending: false }),
      pt.from("vistorias_portal").select("*").eq("cnpj", cnpj).eq("aprovado", true).order("data_vistoria", { ascending: false }),
      pt.from("documentos_portal").select("*").eq("cnpj", cnpj).order("data_doc", { ascending: false }),
      pt.from("cobrancas_portal").select("*").eq("cnpj", cnpj).order("vencimento", { ascending: false }),
      pt.from("conversas").select("id,status,criado_em,evolucao,protocolo,assunto").eq("cnpj", cnpj).not("evolucao", "is", null).order("criado_em", { ascending: false }),
      pt.from("andamento_portal").select("pedido_id,titulo,etapa,percentual").eq("cnpj", cnpj).eq("ativo", true).order("atualizado_em", { ascending: false }),
    ]);
    // Nome guardado no aparelho: aparece na hora e nunca some se uma consulta falhar.
    const chaveNome = `pt-nome-${cnpj}`;
    let guardado = "";
    try { guardado = localStorage.getItem(chaveNome) ?? ""; } catch { /* sem armazenamento */ }
    if (guardado) setEstado((s) => (s.cliente.nome ? s : { ...s, cliente: { nome: guardado, cnpj: fmtCnpj(cnpj) } }));
    let [cli, srv, vis, doc, cob, cv, and] = await buscar();
    // sessão pode ter expirado ou a rede oscilou: renova e tenta de novo (até 3 vezes)
    for (let i = 0; i < 3 && (cli.error || !(cli.data as any[])?.length); i++) {
      try { await portal.auth.getSession(); } catch { /* segue */ }
      await new Promise((r) => setTimeout(r, 700 * (i + 1)));
      [cli, srv, vis, doc, cob, cv, and] = await buscar();
    }
    const nomeNovo: string = (cli.data as any)?.[0]?.nome ?? "";
    if (nomeNovo) { try { localStorage.setItem(chaveNome, nomeNovo); } catch { /* ok */ } }
    setEstado((s) => ({
      ...s, demo: false, carregando: false, cnpj,
      cliente: { nome: nomeNovo || s.cliente.nome || guardado || "Seu condomínio", cnpj: fmtCnpj(cnpj) },
      servicos: ((srv.data as any[]) ?? []).map((r) => ({
        id: r.origem_id, data: dataBR(r.data_servico), descricao: r.descricao ?? "", tecnico: r.tecnico ?? "",
        portas: r.portas ?? 0, condenacoes: r.condenacoes ?? 0, inviabilidades: 0,
        garantiaAte: dataBR(r.garantia_ate), videoAte: r.video_ate ? dataBR(r.video_ate) : null,
        portasDetalhe: Array.isArray(r.detalhe) ? r.detalhe : [],
      })),
      vistorias: ((vis.data as any[]) ?? []).map((r) => ({
        id: r.id, data: dataBR(r.data_vistoria), laudo: r.laudo ?? "Laudo", status: "Aprovado" as const,
        conformes: r.conformes ?? 0, naoConformes: r.nao_conformes ?? 0,
      })),
      agendamentos: [],
      chamados: ((cv.data as any[]) ?? []).map((r) => ({
        id: r.id, abertoEm: dataBR(r.criado_em), assunto: `${r.protocolo ?? ""} ${r.assunto ?? "Chamado"}`.trim(),
        status: r.status === "encerrada" ? "Resolvido" as const : r.status === "em_atendimento" ? "Em atendimento" as const : "Aberto" as const,
      })),
      andamentos: ((and.data as any[]) ?? []).map((r) => ({ id: r.pedido_id, titulo: r.titulo, etapa: r.etapa, percentual: r.percentual })),
      documentos: ((doc.data as any[]) ?? []).map((r) => ({ id: r.id, nome: r.nome, categoria: r.categoria, data: dataBR(r.data_doc) })),
      cobrancas: ((cob.data as any[]) ?? []).map((r) => ({
        id: r.id, tipo: r.tipo, ref: r.ref ?? "", valor: Number(r.valor ?? 0), venc: dataBR(r.vencimento), status: r.status,
      })),
    }));
  }, [cnpj]);

  useEffect(() => { void carregar(); }, [carregar, session?.user.id]);
  useEffect(() => {
    const vis = () => { if (document.visibilityState === "visible") void carregar(); };
    document.addEventListener("visibilitychange", vis);
    return () => document.removeEventListener("visibilitychange", vis);
  }, [carregar]);

  if (!configurado) return <Ctx.Provider value={DEMO}>{children}</Ctx.Provider>;
  return <Ctx.Provider value={{ ...estado, recarregar: carregar }}>{children}</Ctx.Provider>;
}
