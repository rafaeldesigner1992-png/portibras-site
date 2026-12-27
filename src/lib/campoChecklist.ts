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
  ["Antes de começar", "Avisar síndico/zelador da chegada", false],
  ["Antes de começar", "Conferir a lista de portas e andares a vistoriar", false],
  ["Antes de começar", "EPIs em uso (luvas, óculos, calçado)", true],
  ["Em cada porta (NBR 11.742)", "Folha sem empeno, furos ou corrosão", false],
  ["Em cada porta (NBR 11.742)", "Contramarco íntegro e bem fixado", false],
  ["Em cada porta (NBR 11.742)", "Dobradiças: 3 por folha, com mola ou helicoidais corretas", false],
  ["Em cada porta (NBR 11.742)", "Fechadura / barra antipânico funcionando", false],
  ["Em cada porta (NBR 11.742)", "Mola aérea ou selecionador de folha (porta dupla)", false],
  ["Em cada porta (NBR 11.742)", "Fechamento completo, sem arrastar e sem barulho", false],
  ["Registro", "Todas as portas do escopo vistoriadas e lançadas", true],
  ["Registro", "Foto de cada porta", true],
  ["Registro", "Condenações e soluções propostas lançadas", true],
  ["Registro", "Resultado apresentado ao acompanhante", false],
];

export function checklistPadrao(tipo: "servico" | "vistoria"): CheckItem[] {
  return (tipo === "vistoria" ? VISTORIA : SERVICO).map(([grupo, texto, obrigatorio]) => ({ id: uid(), grupo, texto, obrigatorio, feito: false }));
}
