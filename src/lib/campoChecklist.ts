// Checklists padrão do app de campo. "obrigatorio" bloqueia a finalização até estar marcado.
import { uid, type CheckItem } from "@/lib/campoOffline";

type Modelo = [grupo: string, texto: string, obrigatorio: boolean][];

const SERVICO: Modelo = [
  ["Antes de começar", "Avisar síndico/zelador da chegada", false],
  ["Antes de começar", "Conferir o escopo e a quantidade de portas do pedido", true],
  ["Antes de começar", "Separar materiais e ferramentas", false],
  ["Antes de começar", "EPIs em uso (luvas, óculos, calçado)", true],
  ["Antes de começar", "Sinalizar a área de trabalho", false],
  ["Durante a execução", "Foto ANTES de cada porta", true],
  ["Durante a execução", "Lançar os materiais aplicados em cada porta", true],
  ["Durante a execução", "Materiais condenados registrados com foto", false],
  ["Ao terminar", "Foto DEPOIS de cada porta", true],
  ["Ao terminar", "Teste de funcionamento: a porta fecha e trava sozinha", true],
  ["Ao terminar", "Limpeza e retirada de resíduos", false],
  ["Ao terminar", "Resumo apresentado ao acompanhante", false],
];

// Na vistoria o que é conferido porta a porta fica no formulário da porta; o checklist guarda só a chegada e o acompanhamento.
const VISTORIA: CheckItem[] = [
  { id: "", grupo: "Padrão", texto: "Cor padrão das portas", obrigatorio: false, feito: false, tipo: "padrao", valor: "" },
  { id: "", grupo: "Antes de começar", texto: "Comunicar chegada — quem recebeu", obrigatorio: true, feito: false, tipo: "chegada", valor: "" },
  { id: "", grupo: "Antes de começar", texto: "Acompanhamento", obrigatorio: true, feito: false, tipo: "acomp", valor: "", por: "" },
];

export function checklistPadrao(tipo: "servico" | "vistoria"): CheckItem[] {
  if (tipo === "vistoria") return VISTORIA.map(c => ({ ...c, id: uid() }));
  return SERVICO.map(([grupo, texto, obrigatorio]) => ({ id: uid(), grupo, texto, obrigatorio, feito: false }));
}
