// Catálogo do Serviço de Campo (vem das tabelas DEFEITOS_SOLUCOES e MEDIDAS do AppSheet)
export const DEFEITOS: { problema: string; solucao: string }[] = [
  { problema: "Manutenção realizada, porém a porta fica aberta.", solucao: "Será necessário trocar o conjunto de dobradiças." },
  { problema: "Manutenção realizada, porém a fechadura não retornou ao seu funcionamento normal.", solucao: "Será necessário trocar a fechadura." },
  { problema: "Manutenção realizada, porém a barra antipânico não retornou ao seu funcionamento normal.", solucao: "Será necessário trocar a barra antipânico." },
  { problema: "Manutenção realizada, porém a mola aérea não retornou ao seu funcionamento normal.", solucao: "Será necessário trocar a mola aérea." },
  { problema: "Folha da porta condenada devido a existência de furos, rasgos, corrosão ou empeno.", solucao: "Será necessário trocar a porta corta-fogo." },
  { problema: "Contramarco condenado devido a existência de corrosão, rasgos, empeno ou soltando da parede.", solucao: "Será necessário trocar o contramarco." },
  { problema: "Porta dupla não tem ordem de fechamento, deixando rota de fuga aberta.", solucao: "Será necessário instalar um selecionador de folha." },
  { problema: "Porta ao fechar faz muito barulho.", solucao: "Será necessário instalar a mola aérea." },
  { problema: "Manutenção realizada, porém porta tem apenas 2 dobradiças.", solucao: "Será necessário realizar a adequação com a instalação de 01 (uma) unidade de dobradiça." },
  { problema: "Manutenção realizada, porém porta tem puxador ou está sem mecanismo de travamento.", solucao: "Será necessário realizar a adequação com a instalação de 01 (uma) unidade de fechadura." },
  { problema: "Material quebrado.", solucao: "A peça será enviada para a fábrica para cumprimento da garantia." },
  { problema: "Vento forte (dobradiça com mola).", solucao: "Reforçar com +01 dobradiça com mola e instalar 01 mola aérea para controle de fechamento." },
  { problema: "Vento forte (dobradiça helicoidal).", solucao: "Trocar conjunto de dobradiças helicoidais por dobradiças com mola." },
  { problema: "Folha encosta no contramarco (interno).", solucao: "Utilizar recortes de dobradiças helicoidais para afastar a dobradiça do contramarco." },
  { problema: "Folha empenada.", solucao: "Troca da folha da porta." },
  { problema: "Folha arrasta/trava (helicoidal).", solucao: "Trocar conjunto helicoidal por dobradiças com mola (eixo horizontal sem desvio)." },
  { problema: "Folha arrasta/trava (mesmo com mola).", solucao: "Piso desnivelado. Recomendada troca da unidade PCF para medida funcional ou correção do piso." },
  { problema: "Contramarco torto/empenado/fora de prumo.", solucao: "Refazer instalação do contramarco conforme norma NBR 11.742/18." },
];

export const MOTIVOS_INVIABILIDADE = [
  "Condenação total da estrutura (sem condições de reparo)",
  "Porta inacessível ou bloqueada",
  "Porta em uso / sem liberação do condomínio",
  "Falta de material no momento",
  "Outro motivo",
];

export const INFORMATIVO_PORTA = ["Interno", "Externo", "Única", "Extra", "Acesso"];
export const TIPOS_REFERENCIA = ["Única", "Dupla", "Folha direita", "Folha esquerda"];
export const TESTES = ["OK", "Com ressalva", "Não passou"];
export const SITUACOES_VISTORIA = ["Conforme", "Com ressalva", "Não conforme"];
