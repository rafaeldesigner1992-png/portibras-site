// Ranking de enquadramento: quanto cada candidato se parece com o cliente ideal (calculado dos seus clientes) e quão quente está a oportunidade.
import { bairroRotulo, localizar, municipioRotulo, norm } from "@/lib/zonas";
import type { Ideal } from "@/lib/inteligencia";

export type Contato = { valor: string; tipo: "telefone" | "email"; fonte: string };
export type Noticia = { titulo: string; url: string; data: string | null; fonte: string; sinais: string[] };
export type Prospecto = {
  id: string; nome: string; tipo: string | null; categoria: string | null; endereco: string | null; numero: string | null; bairro: string | null; cidade: string | null; uf: string | null; cep: string | null;
  lat: number | null; lng: number | null; andares: number | null; area_m2: number | null; porta_cf: "sim" | "talvez" | "nao" | "desconhecido" | null; porta_cf_motivo: string | null; ano_construcao: number | null; maps_url: string | null; website: string | null; rating: number | null; reviews: number | null; fontes: string[] | null;
  cnpj: string | null; razao_social: string | null; situacao: string | null; data_abertura: string | null; cnae: string | null; porte: string | null; cnpj_confianca: number | null;
  contatos: Contato[] | null; noticias: Noticia[] | null; sinais: string[] | null;
  cbmerj_status: string | null; cbmerj_valor: number | null; cbmerj_obs: string | null; cbmerj_em: string | null;
  etapas: Record<string, { ok: boolean; erro?: string; n?: number; em?: string }> | null; enriquecido_em: string | null;
  status: "novo" | "contatado" | "descartado" | "convertido"; motivo: string | null; crm_lead_id: string | null; criado_em: string;
};
export type Pontuacao = { score: number; ajuste: number; urgencia: number; alcance: number; motivos: { txt: string; pts: number }[]; zona: string; idade: number | null; idadeEstimada: boolean };

const anoAtual = new Date().getFullYear();
const faixa = (v: number | null, cortes: [number, string][], resto: string) => { if (v == null) return null; for (const [l, n] of cortes) if (v <= l) return n; return resto; };

export function idadeDe(p: Prospecto): { idade: number | null; estimada: boolean } {
  if (p.ano_construcao) return { idade: anoAtual - p.ano_construcao, estimada: false };
  if (p.data_abertura) { const a = parseInt(p.data_abertura.slice(0, 4)); if (a > 1900) return { idade: anoAtual - a, estimada: true }; } // idade do CNPJ: aproxima a do prédio
  return { idade: null, estimada: false };
}

// Atributos do candidato, com os mesmos rótulos que o quadro de cliente ideal usa.
function atributosDe(p: Prospecto): Record<string, string | null> {
  const { idade } = idadeDe(p);
  const zona = localizar({ bairro: p.bairro, cidade: p.cidade, uf: p.uf, endereco: p.endereco }).zona;
  return {
    "Zona": zona === "Sem localização" ? null : zona,
    "Município": municipioRotulo(p.cidade, p.uf),
    "Bairro": bairroRotulo(p.bairro, p.cidade, p.uf),
    "Tipo de prédio": p.tipo === "condominio" ? "Residencial" : p.tipo === "comercial" ? "Comercial" : null,
    "Andares": faixa(p.andares, [[5, "até 5 andares"], [12, "6 a 12 andares"], [20, "13 a 20 andares"]], "mais de 20 andares"),
    "Idade do prédio": faixa(idade, [[10, "até 10 anos"], [25, "10 a 25 anos"], [40, "25 a 40 anos"]], "mais de 40 anos"),
  };
}

// Pontos de encaixe (0 a 1) com um quadro de cliente ideal.
function encaixe(a: Record<string, string | null>, ideal: Ideal | null, motivos: { txt: string; pts: number }[], rotulo: string): number {
  if (!ideal || !ideal.tracos.length) return 0.35;
  const melhor = new Map<string, number>();
  ideal.tracos.forEach((t) => { const v = Math.log(Math.max(t.lift, 1)); if (v > (melhor.get(t.dim) ?? 0)) melhor.set(t.dim, v); });
  const teto = [...melhor.entries()].filter(([d]) => a[d] !== undefined).reduce((s, [, v]) => s + v, 0) || 1;
  let s = 0;
  for (const [dim, val] of Object.entries(a)) {
    if (!val) continue;
    const t = ideal.tracos.find((x) => x.dim === dim && norm(x.rotulo) === norm(val));
    if (!t) continue;
    const v = Math.log(t.lift); s += v;
    if (v > 0.12) motivos.push({ txt: `${dim}: ${val} (${t.lift.toFixed(1)}× ${rotulo})`, pts: v });
  }
  return Math.max(0, Math.min(1, s / teto));
}

export function pontuar(p: Prospecto, pedido: Ideal | null, contrato: Ideal | null): Pontuacao {
  const a = atributosDe(p); const { idade, estimada } = idadeDe(p);
  const mp: { txt: string; pts: number }[] = [], mc: { txt: string; pts: number }[] = [];
  const ep = encaixe(a, pedido, mp, "p/ pedido"), ec = encaixe(a, contrato, mc, "p/ contrato");
  const ajuste = Math.round(60 * (0.55 * ep + 0.45 * ec));
  const motivos: { txt: string; pts: number }[] = [];
  const vistos = new Set<string>();
  [...mp, ...mc].sort((x, y) => y.pts - x.pts).forEach((m) => { const k = m.txt.split(":")[0]; if (!vistos.has(k)) { vistos.add(k); motivos.push({ txt: m.txt, pts: m.pts }); } });

  let urg = 0; const add = (pts: number, txt: string) => { urg += pts; motivos.push({ txt, pts }); };
  if (p.cbmerj_status === "com_autos") add(20, `Auto de infração não pago na CBMERJ${p.cbmerj_valor ? ` (R$ ${Math.round(p.cbmerj_valor).toLocaleString("pt-BR")})` : ""}`);
  const sig = new Set(p.sinais ?? []);
  if (sig.has("interdicao")) add(8, "Notícia de interdição");
  if (sig.has("bombeiros")) add(7, "Notícia ligada aos bombeiros / notificação");
  if (sig.has("incendio")) add(6, "Notícia de incêndio");
  if (sig.has("obra")) add(4, "Notícia de obra/reforma");
  if (sig.has("elevador")) add(2, "Notícia sobre elevador/manutenção");
  if (idade != null && idade >= 25) add(6, `Prédio com ${idade} anos${estimada ? " (pela idade do CNPJ)" : ""}`);
  else if (idade != null && idade >= 15) add(3, `Prédio com ${idade} anos${estimada ? " (pela idade do CNPJ)" : ""}`);
  if (p.tipo === "administradora") add(8, "Administradora: uma venda pode abrir vários prédios");
  urg = Math.min(30, urg);

  let alc = 0;
  const tel = (p.contatos ?? []).some((c) => c.tipo === "telefone"), em = (p.contatos ?? []).some((c) => c.tipo === "email");
  if (tel) alc += 4; if (em) alc += 3; if (p.cnpj && (p.cnpj_confianca ?? 0) >= 4) alc += 2; if (p.website) alc += 1;
  return { score: Math.min(100, ajuste + urg + alc), ajuste, urgencia: urg, alcance: alc, motivos: motivos.sort((x, y) => y.pts - x.pts), zona: a["Zona"] ?? "Sem localização", idade, idadeEstimada: estimada };
}

export const fmtCnpj = (c: string | null) => (c && c.length === 14 ? `${c.slice(0, 2)}.${c.slice(2, 5)}.${c.slice(5, 8)}/${c.slice(8, 12)}-${c.slice(12)}` : c ?? "");
export const soDig = (s: string) => s.replace(/\D/g, "");
