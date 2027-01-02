// Cria (ou retoma) o serviço de campo a partir de um atendimento da agenda ou de uma vistoria.
import { clientesLocais, salvarServicoLocal, servicoDoVinculo, uid, type AtendimentoCache, type Servico, type VistoriaCache } from "@/lib/campoOffline";
import { checklistPadrao } from "@/lib/campoChecklist";

const agoraHM = () => new Date().toTimeString().slice(0, 5);
export const hojeISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

export const ehVistoria = (a: AtendimentoCache) => /vistoria/i.test(a.classificacao ?? "");

export async function iniciarAtendimento(a: AtendimentoCache, tecnico: string | null): Promise<string> {
  const ex = await servicoDoVinculo("atendimento_id", a.id);
  if (ex) {
    // Serviço ainda aberto: acompanha mudanças do campo Atividade feitas no painel
    const nova = a.atividade || a.titulo;
    if (ex.status === "em_andamento" && nova && ex.descricao !== nova) await salvarServicoLocal({ ...ex, descricao: nova });
    return ex.id;
  }
  const vist = ehVistoria(a);
  let nome = a.cliente_nome || "";
  if (!nome && a.cliente_id) nome = (await clientesLocais()).find(c => c.id === a.cliente_id)?.nome ?? "";
  const s: Servico = {
    id: uid(), tipo: vist ? "vistoria" : "servico", atendimento_id: a.id, vistoria_id: null, checklist: checklistPadrao(vist ? "vistoria" : "servico"),
    cliente_id: a.cliente_id, cliente_nome: nome || a.titulo, endereco: a.endereco, data_servico: hojeISO(), hora_inicio: agoraHM(), hora_termino: null,
    acompanhado: false, nome_acompanhante: null, descricao: a.atividade || a.titulo, tecnico_nome: tecnico, status: "em_andamento", resumo: null, observacoes: a.descricao,
  };
  await salvarServicoLocal(s);
  return s.id;
}

export async function iniciarVistoria(v: VistoriaCache, tecnico: string | null): Promise<string> {
  const ex = await servicoDoVinculo("vistoria_id", v.id);
  if (ex) return ex.id;
  const cli = (await clientesLocais()).find(c => c.nome.trim().toLowerCase() === v.cliente_nome.trim().toLowerCase());
  const s: Servico = {
    id: uid(), tipo: "vistoria", atendimento_id: null, vistoria_id: v.id, checklist: checklistPadrao("vistoria"),
    cliente_id: cli?.id ?? null, cliente_nome: v.cliente_nome, endereco: v.cliente_endereco, data_servico: hojeISO(), hora_inicio: agoraHM(), hora_termino: null,
    acompanhado: false, nome_acompanhante: null, descricao: "Vistoria técnica (NBR 11.742)", tecnico_nome: tecnico ?? v.tecnico_nome, status: "em_andamento", resumo: null, observacoes: v.observacoes,
  };
  await salvarServicoLocal(s);
  return s.id;
}
