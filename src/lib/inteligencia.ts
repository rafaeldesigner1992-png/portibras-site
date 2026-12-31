// Máquina de Clientes: junta Comercial, Logística e Financeiro por região e monta o "cliente ideal".
// Tudo é calculado no navegador a partir de poucas consultas (cache de 5 min) e de agregações simples.
import { supabase } from "@/lib/supabase";
import { carregarRankingLtv, normNome, soDigitos, type LinhaLtv } from "@/lib/ltv";
import { bairroRotulo, localizar, municipioRotulo, norm, type Zona } from "@/lib/zonas";

export type Perfil = {
  ano_construcao: number | null; qtd_unidades: number | null; administradora: string | null;
  decisor_nome: string | null; decisor_cargo: string | null; decisor_genero: string | null;
  aprovador: string | null; dias_aprovacao: number | null; fonte: string | null;
};
export type Contrato = { valor: number; periodicidade: string | null };

export type ClienteInt = {
  id: string; nome: string; status: string; zona: Zona; cidade: string; bairro: string;
  tipo: string; andares: number | null; portas: number | null;
  receita: number; nServicos: number; ticket: number; classe: string;
  primeira: string | null; ultima: string | null; intervaloMeses: number | null; tiposServico: string[];
  contrato: Contrato | null; perfil: Perfil | null;
  propostasFechadas: number; propostasAbertas: number;
  cep: string | null; endereco: string | null; uf: string; cidadeOrig: string;
  lat: number | null; lng: number | null; geoFonte: string | null; geoVersao: number | null; geoEndereco: string | null; geoBairro: string | null; cnpj: string | null;
};

export type Dados = { clientes: ClienteInt[]; semBairro: string[]; perfilOk: boolean; geoOk: boolean; geoV2: boolean; carregadoEm: number };
export const invalidarCache = () => { cache = null; };

let cache: { t: number; d: Dados } | null = null;

async function paginar<T>(f: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let de = 0; de < 20000; de += 1000) {
    const { data, error } = await f(de, de + 999);
    if (error || !data) break;
    out.push(...data);
    if (data.length < 1000) break;
  }
  return out;
}

const mesesEntre = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 2629800000;

export async function carregarDados(forcar = false): Promise<Dados> {
  if (!forcar && cache && Date.now() - cache.t < 300000) return cache.d;
  const base = "id,nome,cnpj,bairro,cidade,uf,endereco,cep,status,tipo_edificio,qtd_andares,qtd_portas_cf,ca_cliente_id";
  let geoOk = true, geoV2 = true;
  let cli = await paginar<Record<string, unknown>>((de, ate) => supabase.from("clientes").select(base + ",lat,lng,geo_fonte,geo_versao,geo_endereco,geo_bairro").range(de, ate) as never);
  if (!cli.length) { geoV2 = false; cli = await paginar<Record<string, unknown>>((de, ate) => supabase.from("clientes").select(base + ",lat,lng,geo_fonte").range(de, ate) as never); }
  if (!cli.length) { // colunas de mapa ainda não criadas: carrega sem elas
    geoOk = false;
    cli = await paginar<Record<string, unknown>>((de, ate) => supabase.from("clientes").select(base).range(de, ate) as never);
  }
  const lista = cli as unknown as { id: string; nome: string; cnpj: string | null; bairro: string | null; cidade: string | null; uf: string | null; endereco: string | null; cep?: string | null; lat?: number | null; lng?: number | null; geo_fonte?: string | null; geo_versao?: number | null; geo_endereco?: string | null; geo_bairro?: string | null; status: string | null; tipo_edificio: string | null; qtd_andares: number | null; qtd_portas_cf: number | null; ca_cliente_id?: string | null }[];

  const [ltv, ca, ct, op, pr, pf] = await Promise.all([
    carregarRankingLtv(lista as never),
    supabase.from("ca_contratos").select("id,cliente_nome,cliente_documento,valor,periodicidade,status").limit(3000),
    supabase.from("contratos").select("id,cliente_id,status").limit(3000),
    supabase.from("logistica_contratos").select("ref,em_atividade"),
    paginar<Record<string, unknown>>((de, ate) => supabase.from("crm_propostas").select("cliente_id,status").not("cliente_id", "is", null).range(de, ate) as never),
    supabase.from("cliente_perfil_decisao").select("*"),
  ]);

  const linhas = new Map<string, LinhaLtv>(ltv.linhas.map((l) => [l.cliente_id, l]));
  const desativado = new Set((op.data ?? []).filter((o: { em_atividade: boolean }) => o.em_atividade === false).map((o: { ref: string }) => o.ref));
  const encerrado = (st: string) => /cancel|encerr|inativ|rescind|finaliz|expir/i.test(st || "");
  const porDoc = new Map<string, string>(), porNome = new Map<string, string>();
  lista.forEach((c) => {
    const d = soDigitos(c.cnpj); if (d.length >= 11 && !porDoc.has(d)) porDoc.set(d, c.id);
    const n = normNome(c.nome); if (n && !porNome.has(n)) porNome.set(n, c.id);
  });
  const contratos = new Map<string, Contrato>();
  const somar = (id: string | undefined, valor: number, per: string | null) => {
    if (!id) return;
    const a = contratos.get(id);
    contratos.set(id, { valor: (a?.valor ?? 0) + valor, periodicidade: a?.periodicidade ?? per });
  };
  (ca.data ?? []).forEach((c: { id: string; cliente_nome: string; cliente_documento: string | null; valor: number; periodicidade: string | null; status: string }) => {
    if (encerrado(c.status) || desativado.has(`ca:${c.id}`)) return;
    somar(porDoc.get(soDigitos(c.cliente_documento)) ?? porNome.get(normNome(c.cliente_nome)), Number(c.valor) || 0, c.periodicidade);
  });
  (ct.data ?? []).forEach((c: { id: string; cliente_id: string | null; status: string }) => {
    if (c.cliente_id && c.status === "ativo" && !desativado.has(`ct:${c.id}`) && !contratos.has(c.cliente_id)) somar(c.cliente_id, 0, null);
  });
  const prop = new Map<string, { f: number; a: number }>();
  pr.forEach((p) => {
    const id = String(p.cliente_id); const a = prop.get(id) ?? { f: 0, a: 0 };
    if (p.status === "fechado") a.f++; else if (p.status === "enviado" || p.status === "criado") a.a++;
    prop.set(id, a);
  });
  const perfis = new Map<string, Perfil>();
  const perfilOk = !pf.error;
  (pf.data ?? []).forEach((p: Perfil & { cliente_id: string }) => perfis.set(p.cliente_id, p));

  const semBairro: string[] = [];
  const clientes: ClienteInt[] = lista.map((c) => {
    const l = linhas.get(c.id);
    const loc = localizar(c);
    if (!loc.reconhecido && c.bairro) semBairro.push(c.bairro);
    const datas = [...(l?.datas ?? [])].sort();
    let intervalo: number | null = null;
    if (datas.length >= 2) intervalo = mesesEntre(datas[0], datas[datas.length - 1]) / (datas.length - 1);
    const pp = prop.get(c.id);
    return {
      id: c.id, nome: c.nome, status: c.status ?? "", zona: loc.zona, cidade: loc.cidade, bairro: loc.bairro,
      tipo: c.tipo_edificio ?? "", andares: c.qtd_andares, portas: c.qtd_portas_cf,
      receita: l?.receita ?? 0, nServicos: l?.nServicos ?? 0, ticket: l?.ticket ?? 0, classe: l?.classe ?? "-",
      primeira: l?.primeira ?? null, ultima: l?.ultima ?? null, intervaloMeses: intervalo,
      tiposServico: Array.from(new Set(l?.tipos ?? [])), contrato: contratos.get(c.id) ?? null, perfil: perfis.get(c.id) ?? null,
      propostasFechadas: pp?.f ?? 0, propostasAbertas: pp?.a ?? 0,
      cep: c.cep ?? null, endereco: c.endereco, uf: c.uf ?? "RJ", cidadeOrig: c.cidade ?? "",
      lat: c.lat ?? null, lng: c.lng ?? null, geoFonte: c.geo_fonte ?? null, geoVersao: c.geo_versao ?? null, geoEndereco: c.geo_endereco ?? null, geoBairro: c.geo_bairro ?? null, cnpj: c.cnpj,
    };
  });
  const d = { clientes, semBairro: Array.from(new Set(semBairro)).slice(0, 12), perfilOk, geoOk, geoV2, carregadoEm: Date.now() };
  cache = { t: Date.now(), d };
  return d;
}

// ── Regiões ──────────────────────────────────────────────────────────────────
export type Regiao = {
  nome: string; clientes: number; ativos: number; contratos: number; valorContratos: number;
  receita: number; servicos: number; ticket: number; ultima: string | null;
  bairros: { nome: string; receita: number; servicos: number; clientes: number; contratos: number }[];
};

export function agruparRegioes(cs: ClienteInt[], chave: (c: ClienteInt) => string): Regiao[] {
  const m = new Map<string, Regiao>();
  cs.forEach((c) => {
    const k = chave(c);
    const r = m.get(k) ?? { nome: k, clientes: 0, ativos: 0, contratos: 0, valorContratos: 0, receita: 0, servicos: 0, ticket: 0, ultima: null, bairros: [] };
    r.clientes++; if (c.status === "ativo") r.ativos++;
    if (c.contrato) { r.contratos++; r.valorContratos += c.contrato.valor; }
    r.receita += c.receita; r.servicos += c.nServicos;
    if (c.ultima && (!r.ultima || c.ultima > r.ultima)) r.ultima = c.ultima;
    m.set(k, r);
  });
  const bairros = new Map<string, Map<string, Regiao["bairros"][number]>>();
  cs.forEach((c) => {
    const k = chave(c); const b = (c.bairro || c.cidade || "—").trim();
    const mm = bairros.get(k) ?? new Map(); const x = mm.get(b) ?? { nome: b, receita: 0, servicos: 0, clientes: 0, contratos: 0 };
    x.receita += c.receita; x.servicos += c.nServicos; x.clientes++; if (c.contrato) x.contratos++;
    mm.set(b, x); bairros.set(k, mm);
  });
  return Array.from(m.values()).map((r) => ({
    ...r, ticket: r.servicos ? r.receita / r.servicos : 0,
    bairros: Array.from(bairros.get(r.nome)?.values() ?? []).sort((a, b) => b.receita - a.receita).slice(0, 8),
  }));
}

// ── Cliente ideal ────────────────────────────────────────────────────────────
export type Traco = { dim: string; rotulo: string; n: number; pos: number; taxa: number; lift: number };
export type Ideal = {
  modo: string; positivos: number; base: number; taxaGeral: number; tracos: Traco[]; persona: string[];
  parecidos: { c: ClienteInt; score: number; motivos: string[] }[]; cobertura: Record<string, number>;
};

const faixa = (v: number | null, cortes: [number, string][], resto: string) => {
  if (v == null) return null;
  for (const [lim, nome] of cortes) if (v <= lim) return nome;
  return resto;
};
const anoAtual = new Date().getFullYear();

export function atributos(c: ClienteInt): Record<string, string | null> {
  const p = c.perfil;
  return {
    "Zona": c.zona === "Sem localização" ? null : c.zona,
    "Município": municipioRotulo(c.cidadeOrig, c.uf),
    "Bairro": bairroRotulo(c.bairro, c.cidadeOrig, c.uf),
    "Tipo de prédio": c.tipo || null,
    "Portas corta-fogo": faixa(c.portas, [[10, "até 10 portas"], [30, "11 a 30 portas"], [60, "31 a 60 portas"]], "mais de 60 portas"),
    "Andares": faixa(c.andares, [[5, "até 5 andares"], [12, "6 a 12 andares"], [20, "13 a 20 andares"]], "mais de 20 andares"),
    "Idade do prédio": p?.ano_construcao ? faixa(anoAtual - p.ano_construcao, [[10, "até 10 anos"], [25, "10 a 25 anos"], [40, "25 a 40 anos"]], "mais de 40 anos") : null,
    "Serviços feitos": c.nServicos ? (c.nServicos >= 4 ? "4 ou mais serviços" : `${c.nServicos} serviço${c.nServicos > 1 ? "s" : ""}`) : null,
    "Tempo entre serviços": c.intervaloMeses == null ? null : faixa(c.intervaloMeses, [[6.5, "até 6 meses"], [12.5, "7 a 12 meses"], [24.5, "13 a 24 meses"]], "mais de 24 meses"),
    "Quem decide": p?.decisor_cargo ? ({ sindico: "Síndico(a)", subsindico: "Subsíndico(a)", administrador: "Administradora", gerente: "Gerente predial", zelador: "Zelador", conselho: "Conselho", outro: "Outro" } as Record<string, string>)[p.decisor_cargo] ?? null : null,
    "Gênero de quem decide": p?.decisor_genero === "F" ? "Mulher" : p?.decisor_genero === "M" ? "Homem" : null,
    "Quem aprova": p?.aprovador ? ({ sindico: "Síndico sozinho", conselho: "Conselho", assembleia: "Assembleia", administradora: "Administradora" } as Record<string, string>)[p.aprovador] ?? null : null,
    "Rapidez da aprovação": p?.dias_aprovacao == null ? null : faixa(p.dias_aprovacao, [[7, "até 7 dias"], [30, "8 a 30 dias"]], "mais de 30 dias"),
  };
}

type Alvo = "contrato" | "pedido";

export function montarIdeal(cs: ClienteInt[], alvo: Alvo): Ideal {
  let modo: string; let pos: (c: ClienteInt) => boolean; let universo: ClienteInt[];
  if (alvo === "contrato") {
    universo = cs.filter((c) => c.receita > 0 || c.contrato);
    pos = (c) => !!c.contrato;
    modo = "Clientes com contrato ativo, comparados a todos os clientes que já compraram";
  } else {
    const fecharam = (c: ClienteInt) => c.receita > 0 || c.propostasFechadas > 0;
    const naoFecharam = (c: ClienteInt) => !fecharam(c) && (c.propostasAbertas > 0 || c.status === "prospect");
    universo = cs.filter((c) => fecharam(c) || naoFecharam(c));
    if (universo.filter(naoFecharam).length >= 15) {
      pos = fecharam; modo = "Quem fechou pedido, comparado a quem recebeu proposta e não fechou";
    } else {
      universo = cs.filter((c) => c.receita > 0);
      pos = (c) => c.classe === "A" || c.classe === "B";
      modo = "Ainda há poucas propostas perdidas registradas; comparei os clientes de maior valor (curva A e B) com os demais";
    }
  }
  const taxaGeral = universo.length ? universo.filter(pos).length / universo.length : 0;
  const acum = new Map<string, { dim: string; rotulo: string; n: number; pos: number }>();
  const cobertura: Record<string, number> = {};
  universo.forEach((c) => {
    const a = atributos(c); const p = pos(c);
    Object.entries(a).forEach(([dim, rot]) => {
      if (!rot) return;
      cobertura[dim] = (cobertura[dim] ?? 0) + 1;
      const k = `${dim}|${rot}`; const x = acum.get(k) ?? { dim, rotulo: rot, n: 0, pos: 0 };
      x.n++; if (p) x.pos++; acum.set(k, x);
    });
  });
  const minN = Math.max(4, Math.round(universo.length * 0.02));
  const tracos: Traco[] = Array.from(acum.values()).filter((x) => x.n >= minN && x.dim !== "Bairro" || (x.dim === "Bairro" && x.n >= Math.max(5, minN)))
    .map((x) => { const taxa = (x.pos + 1) / (x.n + 2); return { ...x, taxa, lift: taxaGeral > 0 ? taxa / ((taxaGeral * universo.length + 1) / (universo.length + 2)) : 1 }; })
    .sort((a, b) => b.lift - a.lift);
  Object.keys(cobertura).forEach((k) => { cobertura[k] = universo.length ? cobertura[k] / universo.length : 0; });

  const melhores = new Map<string, Traco>();
  tracos.forEach((t) => { if (t.lift > 1.1 && !melhores.has(t.dim)) melhores.set(t.dim, t); });
  const persona = Array.from(melhores.values()).slice(0, 7).map((t) => `${t.dim}: ${t.rotulo}`);

  const liftPor = new Map(tracos.map((t) => [`${t.dim}|${t.rotulo}`, t]));
  const candidatos = cs.filter((c) => c.status !== "inativo" || c.receita > 0).filter((c) => (alvo === "contrato" ? !c.contrato && c.receita > 0 : c.receita === 0 || c.status === "prospect"));
  const parecidos = candidatos.map((c) => {
    let s = 0; const motivos: { t: Traco; v: number }[] = [];
    Object.entries(atributos(c)).forEach(([dim, rot]) => {
      if (!rot || dim === "Bairro") return;
      const t = liftPor.get(`${dim}|${rot}`); if (!t) return;
      const v = Math.log(t.lift); s += v; if (v > 0.1) motivos.push({ t, v });
    });
    return { c, score: s, motivos: motivos.sort((a, b) => b.v - a.v).slice(0, 3).map((m) => `${m.t.dim}: ${m.t.rotulo}`) };
  }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 20);
  const max = parecidos[0]?.score || 1;
  parecidos.forEach((p) => { p.score = Math.round((p.score / max) * 100); });

  return { modo, positivos: universo.filter(pos).length, base: universo.length, taxaGeral, tracos: tracos.slice(0, 40), persona, parecidos, cobertura };
}

export { norm };
