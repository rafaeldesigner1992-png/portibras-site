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

const VISTORIA: Modelo = [
  ["Por porta (NBR 11.742)", "Folha sem empeno, furos ou corrosão", true],
  ["Por porta (NBR 11.742)", "Contramarco íntegro e bem fixado", true],
  ["Por porta (NBR 11.742)", "Dobradiças: 3 por folha, com mola ou helicoidais corretas", true],
  ["Por porta (NBR 11.742)", "Fechadura / barra antipânico funcionando", true],
  ["Por porta (NBR 11.742)", "Mola aérea ou selecionador de folha (porta dupla)", false],
  ["Por porta (NBR 11.742)", "Fechamento completo, sem arrastar e sem barulho", true],
  ["Por porta (NBR 11.742)", "Sinalização de emergência visível", false],
  ["Registro", "Foto de cada porta", true],
  ["Registro", "Medidas lançadas (folha e contramarco)", false],
  ["Registro", "Condenações e soluções propostas lançadas", true],
];

export function checklistPadrao(tipo: "servico" | "vistoria"): CheckItem[] {
  return (tipo === "vistoria" ? VISTORIA : SERVICO).map(([grupo, texto, obrigatorio]) => ({ id: uid(), grupo, texto, obrigatorio, feito: false }));
}
