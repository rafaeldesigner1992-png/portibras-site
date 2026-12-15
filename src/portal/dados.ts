// DADOS DE DEMONSTRAÇÃO — cliente fictício. Serão substituídos pelos dados reais (Supabase) por CNPJ.

export const CLIENTE_DEMO = {
  nome: "Condomínio Edifício Exemplo",
  cnpj: "00.000.000/0001-00",
  endereco: "Rua Exemplo, 100 — Tijuca, Rio de Janeiro - RJ",
  sindico: "Síndico(a) de demonstração",
};

export const WHATSAPP_PORTIBRAS = "5522991048162";

export type ServicoDTE = {
  id: string;
  data: string;
  descricao: string;
  tecnico: string;
  portas: number;
  condenacoes: number;
  inviabilidades: number;
  garantiaAte: string;
  videoAte: string | null;
  portasDetalhe: { local: string; tipo: string; servico: string; teste: "OK" | "Falha" }[];
};

export const SERVICOS_DEMO: ServicoDTE[] = [
  {
    id: "a1b2c3d4",
    data: "10/11/2026",
    descricao: "Troca de dobradiças com mola e fechadura sobrepor sem chave.",
    tecnico: "Rafael Nunes",
    portas: 4,
    condenacoes: 0,
    inviabilidades: 0,
    garantiaAte: "10/05/2027",
    videoAte: "10/05/2027",
    portasDetalhe: [
      { local: "Andar 3 · Externa", tipo: "Dobradiça com mola", servico: "Instalação", teste: "OK" },
      { local: "Andar 4 · Externa", tipo: "Dobradiça com mola", servico: "Instalação", teste: "OK" },
      { local: "Térreo · Interna", tipo: "Fechadura sobrepor", servico: "Instalação", teste: "OK" },
      { local: "Play · Externa", tipo: "Dobradiça com mola", servico: "Instalação", teste: "OK" },
    ],
  },
  {
    id: "e5f6a7b8",
    data: "02/06/2026",
    descricao: "Manutenção preventiva de portas corta-fogo.",
    tecnico: "Rafael Nunes",
    portas: 8,
    condenacoes: 1,
    inviabilidades: 0,
    garantiaAte: "02/12/2026",
    videoAte: null,
    portasDetalhe: [
      { local: "Andar 1 · Interna", tipo: "Regulagem de fechamento", servico: "Manutenção", teste: "OK" },
      { local: "Andar 2 · Interna", tipo: "Borracha de vedação", servico: "Manutenção", teste: "OK" },
    ],
  },
];

export type VistoriaDTS = {
  id: string;
  data: string;
  laudo: string;
  status: "Aprovado" | "Em revisão";
  conformes: number;
  naoConformes: number;
};

// Regra definida: o cliente só vê a vistoria depois da aprovação interna.
export const VISTORIAS_DEMO: VistoriaDTS[] = [
  { id: "v1", data: "15/03/2026", laudo: "DTS-0012", status: "Aprovado", conformes: 14, naoConformes: 3 },
];

export type Agendamento = {
  id: string;
  data: string;
  hora: string;
  tipo: "Serviço" | "Vistoria" | "Retorno";
  status: "Confirmado" | "Solicitado";
  obs: string;
};

export const AGENDAMENTOS_DEMO: Agendamento[] = [
  { id: "g1", data: "18/12/2026", hora: "08:00", tipo: "Serviço", status: "Confirmado", obs: "Troca de molas no bloco B." },
  { id: "g2", data: "20/01/2027", hora: "09:00", tipo: "Vistoria", status: "Solicitado", obs: "Aguardando confirmação da Portibras." },
];

export type Chamado = {
  id: string;
  abertoEm: string;
  assunto: string;
  status: "Aberto" | "Em atendimento" | "Resolvido";
};

export const CHAMADOS_DEMO: Chamado[] = [
  { id: "c1", abertoEm: "05/12/2026", assunto: "Porta do 5º andar não está fechando.", status: "Em atendimento" },
  { id: "c2", abertoEm: "12/09/2026", assunto: "Dúvida sobre a garantia do serviço.", status: "Resolvido" },
];

export type Documento = { id: string; nome: string; categoria: "Garantia" | "Contrato" | "Certificado" | "Laudo"; data: string };

export const DOCUMENTOS_DEMO: Documento[] = [
  { id: "d1", nome: "Certificado de garantia — serviço 10/11/2026", categoria: "Garantia", data: "10/11/2026" },
  { id: "d2", nome: "Contrato de manutenção parcelada 12x", categoria: "Contrato", data: "02/06/2026" },
  { id: "d3", nome: "Laudo técnico DTS-0012", categoria: "Laudo", data: "15/03/2026" },
];

export type Cobranca = { id: string; tipo: "Nota fiscal" | "Boleto"; ref: string; valor: number; venc: string; status: "Pago" | "Em aberto" | "Vencido" };

export const COBRANCAS_DEMO: Cobranca[] = [
  { id: "f1", tipo: "Boleto", ref: "Parcela 6/12 — manutenção", valor: 300, venc: "20/12/2026", status: "Em aberto" },
  { id: "f2", tipo: "Nota fiscal", ref: "NF 1234 — serviço 10/11/2026", valor: 1850, venc: "10/11/2026", status: "Pago" },
  { id: "f3", tipo: "Boleto", ref: "Parcela 5/12 — manutenção", valor: 300, venc: "20/11/2026", status: "Pago" },
];

export const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
