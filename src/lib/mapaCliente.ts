import { MANUT_K, nomeMaterial, type Item, type Servico } from "@/lib/campoOffline";

// ── Mapa do cliente: tudo é calculado a partir do que o Serviço de Campo (vistorias e serviços) já registrou ──
export type Situacao = "Conforme" | "Com ressalva" | "Não conforme" | "";
export interface Evento { data: string; servicoId: string; origem: "servico" | "vistoria"; material: string; chave: string; qtd: number }
export interface Porta {
  chave: string; bloco: string; andar: string; tipo: string; folhas: string; qtd: number;
  largura: number | null; altura: number | null; cor: string | null;
  visitas: number; ultimaVisita: string; situacao: Situacao;
  trocas: Evento[]; condenacoes: Evento[]; motivos: string[];
}
export interface Bloco { nome: string; portas: Porta[]; nPortas: number; ocorrencias: number }
export interface Ranking { rotulo: string; n: number; extra?: string }
export interface Reincidencia { local: string; material: string; datas: string[]; intervaloMeses: number | null }
export interface MapaCliente {
  blocos: Bloco[]; nBlocos: number; nPortas: number; nVisitas: number; ultimaVisita: string | null;
  medidaPadrao: { texto: string; qtd: number; total: number } | null;
  corPadrao: { texto: string; qtd: number } | null;
  materiais: Ranking[]; locais: Ranking[]; andares: Ranking[]; motivos: Ranking[]; reincidencias: Reincidencia[];
  trocasPorVisita: { data: string; servicoId: string; origem: "servico" | "vistoria"; eventos: (Evento & { local: string })[] }[];
  totalTrocado: number; totalCondenado: number;
}

const norm = (t: string | null | undefined) => (t ?? "").trim();
const chaveTxt = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const fmtM = (n: number) => n.toFixed(2).replace(".", ",");
const mesesEntre = (a: string, b: string) => Math.round((new Date(b).getTime() - new Date(a).getTime()) / (30.44 * 86400000) * 10) / 10;

export function montarMapa(servicos: Pick<Servico, "id" | "data_servico" | "tipo">[], itens: Item[]): MapaCliente {
  const srv = new Map(servicos.map(s => [s.id, s]));
  const portas = new Map<string, Porta>();
  const contagemPorServico = new Map<string, Map<string, number>>();   // chave → (serviço → quantas vezes aparece)
  const ordenados = [...itens].filter(i => srv.has(i.servico_id)).sort((a, b) => (srv.get(a.servico_id)!.data_servico).localeCompare(srv.get(b.servico_id)!.data_servico) || a.ordem - b.ordem);

  for (const it of ordenados) {
    const s = srv.get(it.servico_id)!;
    const bloco = norm(it.bloco_ala) || "Sem bloco informado", andar = norm(it.andar_coluna) || "—";
    const tipo = norm(it.informativo_porta) || "—", folhas = norm(it.tipo_referencia) || "—";
    const semLocal = bloco === "Sem bloco informado" && andar === "—";
    const chave = semLocal ? `sem-local|${tipo}|${folhas}|${it.ordem}` : chaveTxt(`${bloco}|${andar}|${tipo}|${folhas}`);
    let p = portas.get(chave);
    if (!p) { p = { chave, bloco, andar, tipo, folhas, qtd: 1, largura: null, altura: null, cor: null, visitas: 0, ultimaVisita: "", situacao: "", trocas: [], condenacoes: [], motivos: [] }; portas.set(chave, p); }
    const porServ = contagemPorServico.get(chave) ?? new Map<string, number>();
    porServ.set(s.id, (porServ.get(s.id) ?? 0) + 1); contagemPorServico.set(chave, porServ);
    if (porServ.get(s.id) === 1) p.visitas++;
    p.ultimaVisita = s.data_servico;
    if ((it.teste_funcionamento ?? "") && s.tipo === "vistoria") p.situacao = it.teste_funcionamento as Situacao;
    if (it.medida_largura && it.medida_altura) { p.largura = it.medida_largura; p.altura = it.medida_altura; }
    if (it.cor) p.cor = it.cor;
    if (it.motivo_falha) p.motivos.push(it.motivo_falha);
    for (const [k, q] of Object.entries(it.materiais ?? {})) if (q > 0 && k !== MANUT_K) p.trocas.push({ data: s.data_servico, servicoId: s.id, origem: s.tipo, material: nomeMaterial(k), chave: k, qtd: q });
    for (const [k, q] of Object.entries(it.condenados ?? {})) if (q > 0 && k !== MANUT_K) p.condenacoes.push({ data: s.data_servico, servicoId: s.id, origem: s.tipo, material: nomeMaterial(k), chave: k, qtd: q });
  }
  for (const [chave, p] of portas) p.qtd = Math.max(...Array.from(contagemPorServico.get(chave)!.values()));

  // blocos
  const porBloco = new Map<string, Porta[]>();
  for (const p of portas.values()) porBloco.set(p.bloco, [...(porBloco.get(p.bloco) ?? []), p]);
  const blocos: Bloco[] = Array.from(porBloco, ([nome, ps]) => ({
    nome, portas: ps.sort((a, b) => a.andar.localeCompare(b.andar, "pt-BR", { numeric: true })), nPortas: ps.reduce((t, p) => t + p.qtd, 0),
    ocorrencias: ps.reduce((t, p) => t + p.trocas.reduce((x, e) => x + e.qtd, 0) + p.condenacoes.reduce((x, e) => x + e.qtd, 0), 0),
  })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { numeric: true }));

  // padrões: medida e cor mais comuns
  const moda = (valores: string[]) => { const m = new Map<string, number>(); valores.forEach(v => m.set(v, (m.get(v) ?? 0) + 1)); return Array.from(m).sort((a, b) => b[1] - a[1])[0] ?? null; };
  const medidas = Array.from(portas.values()).filter(p => p.largura && p.altura).map(p => `${fmtM(p.largura!)} × ${fmtM(p.altura!)} m`);
  const mm = moda(medidas), cc = moda(Array.from(portas.values()).map(p => p.cor).filter(Boolean) as string[]);

  // rankings (onde e o que mais dá problema)
  const rank = (m: Map<string, number>, topo = 8): Ranking[] => Array.from(m, ([rotulo, n]) => ({ rotulo, n })).sort((a, b) => b.n - a.n).slice(0, topo);
  const mat = new Map<string, number>(), loc = new Map<string, number>(), and = new Map<string, number>(), mot = new Map<string, number>();
  for (const p of portas.values()) {
    const eventos = [...p.trocas, ...p.condenacoes];
    const soma = eventos.reduce((t, e) => t + e.qtd, 0);
    eventos.forEach(e => mat.set(e.material, (mat.get(e.material) ?? 0) + e.qtd));
    if (soma > 0) {
      loc.set(`${p.bloco} · ${p.andar}`, (loc.get(`${p.bloco} · ${p.andar}`) ?? 0) + soma);
      and.set(p.andar, (and.get(p.andar) ?? 0) + soma);
    }
    p.motivos.forEach(t => mot.set(t, (mot.get(t) ?? 0) + 1));
  }

  // reincidência: mesma peça trocada mais de uma vez na mesma porta
  const reincidencias: Reincidencia[] = [];
  for (const p of portas.values()) {
    const porMat = new Map<string, string[]>();
    p.trocas.forEach(e => porMat.set(e.material, [...(porMat.get(e.material) ?? []), e.data]));
    for (const [material, datas] of porMat) {
      const u = Array.from(new Set(datas)).sort();
      if (u.length > 1) reincidencias.push({ local: `${p.bloco} · ${p.andar}${p.tipo !== "—" ? ` · ${p.tipo}` : ""}`, material, datas: u, intervaloMeses: mesesEntre(u[0], u[u.length - 1]) / (u.length - 1) });
    }
  }
  reincidencias.sort((a, b) => b.datas.length - a.datas.length);

  // linha do tempo por visita
  const porVisita = new Map<string, MapaCliente["trocasPorVisita"][number]>();
  for (const p of portas.values()) for (const e of [...p.trocas, ...p.condenacoes]) {
    const k = `${e.servicoId}`;
    const v = porVisita.get(k) ?? { data: e.data, servicoId: e.servicoId, origem: e.origem, eventos: [] };
    v.eventos.push({ ...e, local: `${p.bloco} · ${p.andar}${p.tipo !== "—" ? ` · ${p.tipo}` : ""}` }); porVisita.set(k, v);
  }
  const datas = servicos.map(s => s.data_servico).sort();
  return {
    blocos, nBlocos: blocos.filter(b => b.nome !== "Sem bloco informado").length || (blocos.length ? 1 : 0),
    nPortas: blocos.reduce((t, b) => t + b.nPortas, 0), nVisitas: servicos.length, ultimaVisita: datas[datas.length - 1] ?? null,
    medidaPadrao: mm ? { texto: mm[0], qtd: mm[1], total: medidas.length } : null, corPadrao: cc ? { texto: cc[0], qtd: cc[1] } : null,
    materiais: rank(mat), locais: rank(loc), andares: rank(and), motivos: rank(mot, 6), reincidencias: reincidencias.slice(0, 10),
    trocasPorVisita: Array.from(porVisita.values()).sort((a, b) => b.data.localeCompare(a.data)),
    totalTrocado: Array.from(portas.values()).reduce((t, p) => t + p.trocas.reduce((x, e) => x + e.qtd, 0), 0),
    totalCondenado: Array.from(portas.values()).reduce((t, p) => t + p.condenacoes.reduce((x, e) => x + e.qtd, 0), 0),
  };
}
