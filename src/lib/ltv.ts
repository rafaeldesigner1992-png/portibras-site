// LTV (valor do cliente ao longo do tempo) por cliente: Conta Azul + serviços anteriores lançados à mão,
// menos custos (deslocamento rateado + custo informado nos serviços manuais).
import { supabase } from "@/lib/supabase";

export type ServicoAnterior = {
  id: string;
  cliente_id: string;
  data_servico: string;
  tipo: string | null;
  descricao: string | null;
  valor: number;
  custo: number;
  observacoes: string | null;
  criado_por: string | null;
};

export type ClienteBase = {
  id: string;
  nome: string;
  cnpj: string | null;
  status?: string | null;
  tipo_edificio?: string | null;
  ca_cliente_id?: string | null;
};

export type VendaLtv = { id: string; valor: number; data: string | null; status: string | null };

export type LinhaLtv = {
  cliente_id: string;
  nome: string;
  status: string;
  tipo_edificio: string;
  receitaCA: number;
  receitaManual: number;
  receita: number;
  custoDeslocamento: number;
  custoManual: number;
  custo: number;
  margem: number;
  margemPct: number | null;
  nServicos: number;
  nCA: number;
  nManual: number;
  ticket: number;
  primeira: string | null;
  ultima: string | null;
  porAno: Record<string, number>;
  datas: string[];
  tipos: string[];
  classe: "A" | "B" | "C" | "-";
};

export const TIPOS_SERVICO = [
  "Manutenção preventiva", "Manutenção corretiva", "Instalação de porta", "Troca / reforma de porta",
  "Vistoria / laudo", "Peças e ferragens", "Outro",
];

const EXCLUI = /ORCAMENTO|ORÇAMENTO|CANCEL|PREVIST|REJEIT|RECUS|PERDID|EXPIRAD/;

// Mesma regra do "Realizado" do CRM: conta faturadas, aprovadas e parcelas; ignora orçamento, cancelada etc.
export function vendaConta(status: string | null): boolean {
  if (!status) return false;
  let nome = "", desc = "";
  try {
    const o = JSON.parse(status);
    nome = String(o?.nome ?? o?.NOME ?? "").toUpperCase();
    desc = String(o?.descricao ?? o?.DESCRICAO ?? "").toUpperCase();
  } catch { nome = String(status).toUpperCase(); }
  if (!nome) return false;
  return !EXCLUI.test(`${nome} ${desc}`);
}

export const normNome = (s: string | null | undefined) =>
  (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export const soDigitos = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");

const dia = (d: string | null) => (d ? String(d).slice(0, 10) : null);

export function montarLinha(
  c: ClienteBase,
  vendas: VendaLtv[],
  custoDeslocamento: number,
  manuais: ServicoAnterior[],
): LinhaLtv {
  const ca = vendas.filter((v) => vendaConta(v.status));
  const receitaCA = ca.reduce((t, v) => t + v.valor, 0);
  const receitaManual = manuais.reduce((t, m) => t + m.valor, 0);
  const custoManual = manuais.reduce((t, m) => t + m.custo, 0);
  const receita = receitaCA + receitaManual;
  const custo = custoDeslocamento + custoManual;
  const margem = receita - custo;
  const datas = [...ca.map((v) => dia(v.data)), ...manuais.map((m) => dia(m.data_servico))].filter(Boolean) as string[];
  datas.sort();
  const porAno: Record<string, number> = {};
  ca.forEach((v) => { const a = dia(v.data)?.slice(0, 4); if (a) porAno[a] = (porAno[a] ?? 0) + v.valor; });
  manuais.forEach((m) => { const a = dia(m.data_servico)?.slice(0, 4); if (a) porAno[a] = (porAno[a] ?? 0) + m.valor; });
  const n = ca.length + manuais.length;
  return {
    cliente_id: c.id, nome: c.nome, status: c.status ?? "", tipo_edificio: c.tipo_edificio ?? "",
    receitaCA, receitaManual, receita, custoDeslocamento, custoManual, custo, margem,
    margemPct: receita > 0 ? (margem / receita) * 100 : null,
    nServicos: n, nCA: ca.length, nManual: manuais.length, ticket: n ? receita / n : 0,
    primeira: datas[0] ?? null, ultima: datas[datas.length - 1] ?? null, porAno, datas,
    tipos: manuais.map((m) => m.tipo ?? "").filter(Boolean), classe: "-",
  };
}

// Curva ABC: A = clientes que somam até 80% da receita, B = até 95%, C = o resto
export function classificarABC(linhas: LinhaLtv[]) {
  const total = linhas.reduce((t, l) => t + Math.max(0, l.receita), 0);
  let acum = 0;
  [...linhas].filter((l) => l.receita > 0).sort((a, b) => b.receita - a.receita).forEach((l) => {
    l.classe = total > 0 && acum / total < 0.8 ? "A" : total > 0 && acum / total < 0.95 ? "B" : "C";
    acum += l.receita;
  });
}

async function paginar<T>(consulta: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[] | null> {
  const todas: T[] = [];
  for (let de = 0; de < 50000; de += 1000) {
    const { data, error } = await consulta(de, de + 999);
    if (error) return null;
    todas.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return todas;
}

export async function carregarServicosAnteriores(clienteId?: string): Promise<{ lista: ServicoAnterior[]; tabelaOk: boolean }> {
  const r = await paginar<Record<string, unknown>>((de, ate) => {
    let q = supabase.from("cliente_servicos_anteriores").select("*").order("data_servico", { ascending: false }).range(de, ate);
    if (clienteId) q = q.eq("cliente_id", clienteId);
    return q as never;
  });
  if (!r) return { lista: [], tabelaOk: false };
  return {
    tabelaOk: true,
    lista: r.map((x) => ({
      id: String(x.id), cliente_id: String(x.cliente_id), data_servico: String(x.data_servico).slice(0, 10),
      tipo: (x.tipo as string) ?? null, descricao: (x.descricao as string) ?? null,
      valor: Number(x.valor) || 0, custo: Number(x.custo) || 0,
      observacoes: (x.observacoes as string) ?? null, criado_por: (x.criado_por as string) ?? null,
    })),
  };
}

// Ranking completo: todos os clientes com o LTV de cada um
export async function carregarRankingLtv(clientes: ClienteBase[]): Promise<{ linhas: LinhaLtv[]; tabelaManualOk: boolean }> {
  let vendas = await paginar<Record<string, unknown>>((de, ate) =>
    supabase.from("ca_vendas").select("id,valor_total,status,data_emissao,cliente_nome,cliente_documento,ca_cliente_id").range(de, ate) as never);
  if (!vendas) {
    vendas = (await paginar<Record<string, unknown>>((de, ate) =>
      supabase.from("ca_vendas").select("id,valor_total,status,data_emissao,cliente_nome,cliente_documento").range(de, ate) as never)) ?? [];
  }
  const custos = (await paginar<Record<string, unknown>>((de, ate) =>
    supabase.from("custo_atendimento_dia").select("cliente_id,valor").range(de, ate) as never)) ?? [];
  const { lista: manuais, tabelaOk } = await carregarServicosAnteriores();

  const porCA = new Map<string, string>(), porDoc = new Map<string, string>(), porNome = new Map<string, string>();
  clientes.forEach((c) => {
    if (c.ca_cliente_id) porCA.set(String(c.ca_cliente_id), c.id);
    const d = soDigitos(c.cnpj); if (d.length >= 11 && !porDoc.has(d)) porDoc.set(d, c.id);
    const n = normNome(c.nome); if (n && !porNome.has(n)) porNome.set(n, c.id);
  });
  const vendasPor = new Map<string, VendaLtv[]>();
  vendas.forEach((v) => {
    const id: string | undefined = (v.ca_cliente_id ? porCA.get(String(v.ca_cliente_id)) : undefined)
      || porDoc.get(soDigitos(v.cliente_documento as string))
      || porNome.get(normNome(v.cliente_nome as string));
    if (!id) return;
    const arr = vendasPor.get(id) ?? [];
    arr.push({ id: String(v.id), valor: Number(v.valor_total) || 0, data: (v.data_emissao as string) ?? null, status: (v.status as string) ?? null });
    vendasPor.set(id, arr);
  });
  const custoPor = new Map<string, number>();
  custos.forEach((c) => { const id = String(c.cliente_id ?? ""); if (id) custoPor.set(id, (custoPor.get(id) ?? 0) + (Number(c.valor) || 0)); });
  const manuaisPor = new Map<string, ServicoAnterior[]>();
  manuais.forEach((m) => { const a = manuaisPor.get(m.cliente_id) ?? []; a.push(m); manuaisPor.set(m.cliente_id, a); });

  const linhas = clientes.map((c) => montarLinha(c, vendasPor.get(c.id) ?? [], custoPor.get(c.id) ?? 0, manuaisPor.get(c.id) ?? []));
  classificarABC(linhas);
  return { linhas, tabelaManualOk: tabelaOk };
}
