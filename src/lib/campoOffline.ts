// Serviço de Campo — armazenamento offline (IndexedDB) + sincronização com o Supabase.
// Tudo é gravado primeiro no aparelho; quando há internet, a fila é enviada.
import { supabase } from "@/lib/supabase";
import { DEFEITOS } from "@/lib/campoCatalogo";

export const MATERIAIS = [
  { k: "dobradica_com_mola", l: "Dobradiça com mola" },
  { k: "dobradica_helicoidal_esquerda", l: "Dobradiça helicoidal esq." },
  { k: "dobradica_helicoidal_direita", l: "Dobradiça helicoidal dir." },
  { k: "fechadura_sobrepor_sem_chave", l: "Fechadura sobrepor s/ chave" },
  { k: "fechadura_sobrepor_com_chave", l: "Fechadura sobrepor c/ chave" },
  { k: "fechadura_sobrepor_com_chave_invertida", l: "Fechadura sobrepor c/ chave invertida" },
  { k: "fechadura_embutir_sem_chave", l: "Fechadura embutir s/ chave" },
  { k: "fechadura_embutir_com_chave", l: "Fechadura embutir c/ chave" },
  { k: "barra_antipanico_simples", l: "Barra antipânico simples" },
  { k: "barra_antipanico_dupla", l: "Barra antipânico dupla" },
  { k: "mola_aerea", l: "Mola aérea" },
  { k: "selecionador_de_folha", l: "Selecionador de folha" },
  { k: "porta_corta_fogo", l: "Porta corta-fogo" },
  { k: "contramarco", l: "Contramarco" },
  { k: "pintura_de_porta", l: "Pintura de porta" },
  { k: "placa_pcf", l: "Placa fotoluminescente PCF" },
  { k: "placa_pavimento", l: "Placa fotoluminescente pavimento" },
  { k: "placa_saida", l: "Placa fotoluminescente saída" },
] as const;

// Resumo de condenações: total de cada material e em quais portas (nº da porta na lista)
export function resumoCondenacoes(itens: Pick<Item, "condenados" | "bloco_ala" | "andar_coluna" | "tipo_referencia">[]): { k: string; l: string; total: number; portas: string[] }[] {
  const m = new Map<string, { total: number; portas: string[] }>();
  itens.forEach((it, n) => {
    for (const [k, q] of Object.entries(it.condenados ?? {})) {
      if (!(q > 0) || k === MANUT_K) continue;
      const x = m.get(k) ?? { total: 0, portas: [] };
      const loc = [it.bloco_ala, it.andar_coluna, it.tipo_referencia].map(v => (v ?? "").trim()).filter(Boolean).join(", ");
      x.total += q; x.portas.push(`[${loc || `Porta ${n + 1}`}]`); m.set(k, x);
    }
  });
  const ordem = MATERIAIS.map(x => x.k as string);
  return [...m.entries()].map(([k, v]) => ({ k, l: nomeMaterial(k), ...v })).sort((a, b) => (ordem.indexOf(a.k) + 1 || 99) - (ordem.indexOf(b.k) + 1 || 99));
}

// "manutencao" guardada em condenados (vistoria) = a porta, conforme ou não, deve receber manutenção preventiva; não é peça condenada
export const MANUT_K = "manutencao";
export const nomeMaterial = (k: string) => (k === MANUT_K ? "Manutenção preventiva" : MATERIAIS.find(m => m.k === k)?.l ?? k);

export type Qtds = Record<string, number>;
// "antes" = foto da porta; "depois" = 1ª foto do defeito (vistoria); "d2".."d6" = fotos extras do defeito
export type TipoFoto = "antes" | "depois" | "inviabilidade" | "d2" | "d3" | "d4" | "d5" | "d6" | "cor";   // "cor" = foto da cor da porta (pintura)
export const FOTOS_EXTRAS: TipoFoto[] = ["d2", "d3", "d4", "d5", "d6"];
export const TODOS_TIPOS_FOTO: TipoFoto[] = ["antes", "depois", "inviabilidade", ...FOTOS_EXTRAS, "cor"];
// Itens obrigatórios por porta (NBR 11.742): true = tem, false = falta, ausente = não conferido
export interface ItensNorma { dobradicas?: boolean; fechadura?: boolean; placa?: boolean; selo?: boolean; pintura_recusada?: boolean }
export const ITENS_NORMA: { k: keyof ItensNorma; l: string }[] = [
  { k: "dobradicas", l: "3 dobradiças do mesmo tipo, no mínimo" }, { k: "fechadura", l: "1 fechadura ou barra antipânico" },
  { k: "placa", l: "1 placa fotoluminescente" }, { k: "selo", l: "Selo normativo" },
];
// Regras da vistoria a partir do que foi condenado: medidas, pintura (cor + foto da cor)
export const exigenciasVistoria = (it: Pick<Item, "condenados">) => {
  const c = it.condenados ?? {};
  const condPorta = (c.porta_corta_fogo ?? 0) > 0, condMarco = (c.contramarco ?? 0) > 0, pintura = (c.pintura_de_porta ?? 0) > 0;
  return { condPorta, condMarco, pintura, medidas: condPorta ? "lae" as const : condMarco ? "la" as const : null };
};
// Lista de "problema encontrado / solução": editável em Configurações (tabela campo_defeitos); guardada no aparelho para uso offline
export function listaDefeitos(tipo: "vistoria" | "servico"): { problema: string; solucao: string }[] {
  try {
    const l = JSON.parse(localStorage.getItem(`campo_defeitos_${tipo}`) ?? "null");
    if (Array.isArray(l) && l.length) return l;
  } catch { /* usa o padrão */ }
  return DEFEITOS;
}
export const faltamNorma = (n: ItensNorma | null | undefined) => ITENS_NORMA.filter(x => n?.[x.k] === false).map(x => x.l);
export const normaIncompleta = (n: ItensNorma | null | undefined) => ITENS_NORMA.some(x => n?.[x.k] === undefined);

// tipo "chegada": valor = nome de quem recebeu. tipo "acomp": valor = "sim" | "nao", por = quem acompanha (obrigatório se sim).
export interface CheckItem { id: string; grupo: string; texto: string; obrigatorio: boolean; feito: boolean; tipo?: "chegada" | "acomp" | "padrao"; valor?: string; por?: string; }

export interface Servico {
  id: string;
  tipo: "servico" | "vistoria";
  atendimento_id: string | null;
  vistoria_id: string | null;
  checklist: CheckItem[];
  cliente_id: string | null;
  cliente_nome: string;
  endereco: string | null;
  data_servico: string;
  hora_inicio: string | null;
  hora_termino: string | null;
  acompanhado: boolean;
  nome_acompanhante: string | null;
  descricao: string | null;
  tecnico_nome: string | null;
  status: "em_andamento" | "finalizado";
  resumo: Resumo | null;
  observacoes: string | null;
  _dirty?: boolean;
  _rev?: string;
}

export interface Item {
  id: string;
  servico_id: string;
  ordem: number;
  bloco_ala: string | null;
  andar_coluna: string | null;
  tipo_referencia: string | null;
  itens_norma?: ItensNorma | null;
  fotos_extra?: Record<string, string> | null;   // caminhos das fotos extras do defeito (d2..d6)
  informativo_porta?: string | null;   // Interno, Externo, Única, Extra, Acesso (pode ter mais de um, separados por vírgula)
  execucao_possivel: boolean;
  motivo_inviabilidade: string | null;
  tipo_servico: "manutencao" | "instalacao" | null;
  teste_funcionamento: string | null;
  confirmacao_tecnica: boolean;
  qtd_manutencao: number | null;
  materiais: Qtds;
  condenados: Qtds;
  motivo_falha: string | null;
  solucao_proposta: string | null;
  medida_largura: number | null;
  medida_altura: number | null;
  medida_espessura: number | null;
  cor: string | null;
  foto_antes: string | null;
  foto_depois: string | null;
  foto_inviabilidade: string | null;
  ts_antes: string | null;
  ts_depois: string | null;
  _dirty?: boolean;
  _rev?: string;
}

export interface Resumo {
  portas: number;
  manutencao: number;
  execucoes: number;
  inviabilidades: number;
  condenacoes: number;
  materiais: Qtds;
  condenados: Qtds;
}

export interface AtendimentoCache {
  id: string; cliente_id: string | null; titulo: string; classificacao: string; status: string; data_agendada: string | null;
  hora_inicio: string | null; hora_fim: string | null; responsaveis: string[] | null; endereco: string | null; atividade: string | null;
  descricao: string | null; cliente_nome: string | null; qtd_portas?: number | null;
}
export interface VistoriaCache {
  id: string; cliente_nome: string; cliente_endereco: string | null; cliente_telefone: string | null; status: string;
  data_agendada: string | null; tecnico_nome: string | null; observacoes: string | null;
}

export interface ClienteCache { id: string; nome: string; endereco: string | null; bairro: string | null; cidade: string | null; uf: string | null; cep: string | null; }

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);

// ── IndexedDB ────────────────────────────────────────────────────────────────
let _db: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  if (_db) return _db;
  _db = new Promise((resolve, reject) => {
    const req = indexedDB.open("portibras-campo", 3);
    req.onupgradeneeded = () => {
      const d = req.result;
      if (!d.objectStoreNames.contains("servicos")) d.createObjectStore("servicos", { keyPath: "id" });
      if (!d.objectStoreNames.contains("itens")) d.createObjectStore("itens", { keyPath: "id" }).createIndex("servico_id", "servico_id");
      if (!d.objectStoreNames.contains("fotos")) d.createObjectStore("fotos", { keyPath: "key" }); // key = itemId:tipo
      if (!d.objectStoreNames.contains("clientes")) d.createObjectStore("clientes", { keyPath: "id" });
      if (!d.objectStoreNames.contains("agenda")) d.createObjectStore("agenda", { keyPath: "id" });
      if (!d.objectStoreNames.contains("vistorias")) d.createObjectStore("vistorias", { keyPath: "id" });
      if (!d.objectStoreNames.contains("exclusoes")) d.createObjectStore("exclusoes", { keyPath: "id" }); // portas apagadas no aparelho, a apagar no servidor
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return _db;
}
async function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((resolve, reject) => {
    const r = fn(d.transaction(store, mode).objectStore(store));
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export const listarServicosLocais = async () =>
  ((await tx<Servico[]>("servicos", "readonly", s => s.getAll())) ?? []).sort((a, b) => (b.data_servico + b.id).localeCompare(a.data_servico + a.id));
export const salvarServicoLocal = (s: Servico) => tx("servicos", "readwrite", st => st.put({ ...s, _dirty: true, _rev: uid() }));
export const lerServicoLocal = (id: string) => tx<Servico | undefined>("servicos", "readonly", s => s.get(id));
export const listarItensLocais = async (servicoId: string) =>
  ((await tx<Item[]>("itens", "readonly", s => s.index("servico_id").getAll(servicoId))) ?? []).sort((a, b) => a.ordem - b.ordem);
export const salvarItemLocal = (i: Item) => tx("itens", "readwrite", st => st.put({ ...i, _dirty: true, _rev: uid() }));
// Apagar a porta: some do aparelho, entra na fila de exclusão do servidor e leva as fotos junto
export async function removerItemLocal(id: string) {
  await tx("itens", "readwrite", st => st.delete(id));
  for (const t of TODOS_TIPOS_FOTO) await tx("fotos", "readwrite", st => st.delete(`${id}:${t}`));
  await tx("exclusoes", "readwrite", st => st.put({ id }));
}
export const temFoto = async (itemId: string, tipo: TipoFoto) => !!(await lerFotoLocal(itemId, tipo));

export async function guardarFoto(itemId: string, tipo: TipoFoto, blob: Blob) {
  await tx("fotos", "readwrite", s => s.put({ key: `${itemId}:${tipo}`, blob, enviada: false, ts: `${Date.now()}-${Math.random()}` }));
}
export async function lerFotoLocal(itemId: string, tipo: TipoFoto): Promise<Blob | null> {
  const r = await tx<{ blob: Blob } | undefined>("fotos", "readonly", s => s.get(`${itemId}:${tipo}`));
  return r?.blob ?? null;
}

export async function cachearClientes(lista: ClienteCache[]) {
  const d = await db();
  await new Promise<void>((res, rej) => {
    const t = d.transaction("clientes", "readwrite");
    const s = t.objectStore("clientes");
    s.clear();
    lista.forEach(c => s.put(c));
    t.oncomplete = () => res();
    t.onerror = () => rej(t.error);
  });
}
export const clientesLocais = () => tx<ClienteCache[]>("clientes", "readonly", s => s.getAll());

// ── Foto: reduz para ~1600px / JPEG 0.72 (economiza espaço e dados) ─────────
export async function comprimirFoto(arquivo: File, maxLado = 1600, qualidade = 0.72): Promise<Blob> {
  const bmp = await createImageBitmap(arquivo);
  const esc = Math.min(1, maxLado / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * esc);
  c.height = Math.round(bmp.height * esc);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error("falha ao comprimir"))), "image/jpeg", qualidade));
}

// ── Resumo (totais por serviço) ─────────────────────────────────────────────
export function calcularResumo(itens: Item[]): Resumo {
  const r: Resumo = { portas: itens.length, manutencao: 0, execucoes: 0, inviabilidades: 0, condenacoes: 0, materiais: {}, condenados: {} };
  for (const i of itens) {
    if (!i.execucao_possivel) r.inviabilidades++;
    else if (i.tipo_servico === "instalacao") r.execucoes++;
    else if (i.tipo_servico === "manutencao") r.manutencao += i.qtd_manutencao ?? 1;
    for (const [k, v] of Object.entries(i.materiais ?? {})) if (v > 0) r.materiais[k] = (r.materiais[k] ?? 0) + v;
    if ((i.condenados?.[MANUT_K] ?? 0) > 0) r.manutencao++;
    for (const [k, v] of Object.entries(i.condenados ?? {})) if (v > 0 && k !== MANUT_K) { r.condenados[k] = (r.condenados[k] ?? 0) + v; r.condenacoes += v; }
  }
  return r;
}

// ── Sincronização ────────────────────────────────────────────────────────────
export async function pendentes(): Promise<number> {
  const [s, i] = await Promise.all([
    tx<Servico[]>("servicos", "readonly", st => st.getAll()),
    tx<Item[]>("itens", "readonly", st => st.getAll()),
  ]);
  const f = await tx<{ key: string; enviada: boolean }[]>("fotos", "readonly", st => st.getAll());
  const ex = await tx<{ id: string }[]>("exclusoes", "readonly", st => st.getAll());
  // foto de porta que nunca foi salva (formulário fechado) não conta como pendência
  const ids = new Set(i.map(x => x.id));
  return s.filter(x => x._dirty).length + i.filter(x => x._dirty).length + f.filter(x => !x.enviada && ids.has(x.key.split(":")[0])).length + ex.length;
}

const ROTULO_FOTO: Record<string, string> = { antes: "foto da porta", depois: "foto do defeito 1", inviabilidade: "foto da inviabilidade", d2: "foto do defeito 2", d3: "foto do defeito 3", d4: "foto do defeito 4", d5: "foto do defeito 5", d6: "foto do defeito 6", cor: "foto da cor" };
// Lista, em português, tudo o que ainda não foi enviado (para o técnico conferir)
export async function listarPendencias(): Promise<string[]> {
  const [ss, ii, ff, ex] = await Promise.all([
    tx<Servico[]>("servicos", "readonly", st => st.getAll()),
    tx<Item[]>("itens", "readonly", st => st.getAll()),
    tx<{ key: string; enviada: boolean }[]>("fotos", "readonly", st => st.getAll()),
    tx<{ id: string }[]>("exclusoes", "readonly", st => st.getAll()),
  ]);
  const serv = new Map(ss.map(x => [x.id, x]));
  const nomeServ = (id: string) => { const x = serv.get(id); return x ? `${x.cliente_nome} (${x.data_servico.split("-").reverse().join("/")})` : "serviço que não está neste aparelho"; };
  const numero = (it: Item) => { const l = ii.filter(z => z.servico_id === it.servico_id).sort((a, b) => a.ordem - b.ordem); return l.findIndex(z => z.id === it.id) + 1; };
  const r: string[] = [];
  for (const x of ss) if (x._dirty) r.push(`Serviço alterado: ${nomeServ(x.id)}`);
  for (const it of ii) if (it._dirty) r.push(`Porta ${numero(it)} alterada: ${nomeServ(it.servico_id)}`);
  const porId = new Map(ii.map(i => [i.id, i]));
  for (const f of ff) {
    if (f.enviada) continue;
    const [id, tipo] = f.key.split(":");
    const it = porId.get(id);
    if (it) r.push(`Foto não enviada (${ROTULO_FOTO[tipo] ?? tipo}) da porta ${numero(it)}: ${nomeServ(it.servico_id)}`);
  }
  for (let n = 0; n < ex.length; n++) r.push("Porta apagada aguardando envio");
  return r;
}

const COL_FOTO: Partial<Record<TipoFoto, "foto_antes" | "foto_depois" | "foto_inviabilidade">> = { antes: "foto_antes", depois: "foto_depois", inviabilidade: "foto_inviabilidade" };

export async function sincronizar(): Promise<{ ok: boolean; erro?: string; aviso?: string }> {
  if (!navigator.onLine) return { ok: false, erro: "Sem internet" };
  let primeiroErro: string | undefined;
  let semColunas = false;
  try {
    // 0) portas apagadas no aparelho
    const exc = await tx<{ id: string }[]>("exclusoes", "readonly", st => st.getAll());
    for (const e of exc) {
      const { error } = await supabase.from("servicos_campo_itens").delete().eq("id", e.id);
      if (error) { primeiroErro ??= `excluir porta: ${error.message}`; continue; }
      await tx("exclusoes", "readwrite", st => st.delete(e.id));
    }
    // serviços a enviar: os alterados + os que têm porta alterada ou foto pendente (mesmo com o serviço marcado "em dia")
    const todosServ = await tx<Servico[]>("servicos", "readonly", s => s.getAll());
    const todosItens = await tx<Item[]>("itens", "readonly", st => st.getAll());
    const fotosPend = (await tx<{ key: string; enviada: boolean }[]>("fotos", "readonly", st => st.getAll())).filter(f => !f.enviada);
    const itemPorId = new Map(todosItens.map(i => [i.id, i]));
    const precisam = new Set<string>(todosServ.filter(x => x._dirty).map(x => x.id));
    for (const i of todosItens) if (i._dirty) precisam.add(i.servico_id);
    for (const f of fotosPend) { const it = itemPorId.get(f.key.split(":")[0]); if (it) precisam.add(it.servico_id); }
    const idsServ = new Set(todosServ.map(x => x.id));
    for (const id of precisam) if (!idsServ.has(id)) primeiroErro ??= `porta pendente de um serviço que não está neste aparelho (${id.slice(0, 8)})`;
    const servicos = todosServ.filter(x => precisam.has(x.id));
    for (const s of servicos) {
      try {
        const itens = await listarItensLocais(s.id);
        // 1) fotos pendentes deste serviço
        for (const it of itens) {
          for (const tipo of TODOS_TIPOS_FOTO) {
            const reg = await tx<{ key: string; blob: Blob; enviada: boolean; ts?: string } | undefined>("fotos", "readonly", st => st.get(`${it.id}:${tipo}`));
            if (!reg || reg.enviada) continue;
            const path = `${s.id}/${it.id}-${tipo}.jpg`;
            const { error } = await supabase.storage.from("servico-fotos").upload(path, reg.blob, { contentType: "image/jpeg", upsert: true });
            if (error) throw new Error(`foto: ${error.message}`);
            // só marca como enviada se não foi trocada durante o envio
            const atual = await tx<{ key: string; blob: Blob; enviada: boolean; ts?: string } | undefined>("fotos", "readonly", st => st.get(`${it.id}:${tipo}`));
            if (atual && atual.ts === reg.ts)  // (o Blob lido do IndexedDB é sempre um objeto novo: compara pelo carimbo, não pelo objeto)
               await tx("fotos", "readwrite", st => st.put({ ...atual, enviada: true }));
            const cur = await tx<Item | undefined>("itens", "readonly", st => st.get(it.id));
            const col = COL_FOTO[tipo];
            if (col) {
              it[col] = path;
              if (cur) await tx("itens", "readwrite", st => st.put({ ...cur, [col]: path, _dirty: true }));
            } else {
              it.fotos_extra = { ...(it.fotos_extra ?? {}), [tipo]: path };
              if (cur) await tx("itens", "readwrite", st => st.put({ ...cur, fotos_extra: { ...(cur.fotos_extra ?? {}), [tipo]: path }, _dirty: true }));
            }
          }
        }
        // 2) linhas
        const resumo = calcularResumo(itens);
        const { _dirty: _a, _rev: _r, ...sBanco } = s;
        const { error: e1 } = await supabase.from("servicos_campo").upsert({ ...sBanco, resumo, atualizado_em: new Date().toISOString() });
        if (e1) throw new Error(e1.message);
        if (itens.length) {
          const linhas = itens.map(({ _dirty: _b, _rev: _c, ...i }) => ({ ...i, atualizado_em: new Date().toISOString() }));
          let { error: e2 } = await supabase.from("servicos_campo_itens").upsert(linhas);
          // banco ainda sem a coluna informativo_porta (migração 20270108 não rodada): envia sem ela para não travar a sincronização
          if (e2 && /informativo_porta|itens_norma|fotos_extra/.test(e2.message)) {
            semColunas = true;
            ({ error: e2 } = await supabase.from("servicos_campo_itens").upsert(linhas.map(({ informativo_porta: _ip, itens_norma: _in, fotos_extra: _fe, ...r }) => r)));
          }
          if (e2) throw new Error(e2.message);
        }
        // 3) devolve o andamento para a agenda / vistorias da Logística
        const concluido = s.status === "finalizado";
        if (s.atendimento_id) {
          const upd: Record<string, unknown> = { status: concluido ? "Concluído" : "Em andamento" };
          if (concluido) upd.relatorio_campo = `Serviço de campo ${s.data_servico}: ${resumo.portas} porta(s), ${resumo.manutencao} manutenção(ões), ${resumo.execucoes} instalação(ões), ${resumo.inviabilidades} inviável(is), ${resumo.condenacoes} condenado(s).`;
          await supabase.from("atendimentos").update(upd).eq("id", s.atendimento_id);
        }
        if (s.vistoria_id) {
          await supabase.from("vistorias").update(concluido ? { status: "concluida", concluida_em: new Date().toISOString() } : { status: "em_andamento" }).eq("id", s.vistoria_id);
        }
        // 4) marca como em dia SÓ o que não mudou durante o envio (evita perder edição feita no meio da sincronização)
        const sAtual = await tx<Servico | undefined>("servicos", "readonly", st => st.get(s.id));
        if (sAtual && sAtual._rev === s._rev) await tx("servicos", "readwrite", st => st.put({ ...sAtual, resumo, _dirty: false }));
        for (const it of itens) {
          const cur = await tx<Item | undefined>("itens", "readonly", st => st.get(it.id));
          if (cur && cur._rev === it._rev) await tx("itens", "readwrite", st => st.put({ ...cur, _dirty: false }));
        }
      } catch (e) {
        primeiroErro ??= `${s.cliente_nome}: ${e instanceof Error ? e.message : String(e)}`;   // um serviço com problema não trava os outros
      }
    }
    if (primeiroErro) return { ok: false, erro: primeiroErro };
    return semColunas ? { ok: true, aviso: "O banco de dados ainda não tem as colunas do Tipo da porta, itens da NBR e fotos extras. Peça ao administrador para rodar os arquivos 20270108 e 20270110 no Supabase. Enquanto isso, esses campos ficam só neste aparelho." } : { ok: true };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : String(e) };
  }
}

// Baixa serviços já sincronizados (para ver/baixar PDF em outro aparelho)
export async function baixarDoServidor(): Promise<void> {
  const { data: ss } = await supabase.from("servicos_campo").select("*").order("data_servico", { ascending: false }).limit(60);
  for (const s of (ss ?? []) as Servico[]) {
    const local = await lerServicoLocal(s.id);
    if (local?._dirty) continue;
    await tx("servicos", "readwrite", st => st.put({ ...s, _dirty: false }));
    const { data: its } = await supabase.from("servicos_campo_itens").select("*").eq("servico_id", s.id);
    for (const i of (its ?? []) as Item[]) {
      // se o banco não tem a coluna (a linha volta sem a chave), mantém o valor que está neste aparelho em vez de apagá-lo
      const loc = await tx<Item | undefined>("itens", "readonly", st => st.get(i.id));
      const merged: Item = { ...i, _dirty: false };
      for (const k of ["informativo_porta", "itens_norma", "fotos_extra"] as const) {
        if (!(k in i) && loc && loc[k] != null) (merged as unknown as Record<string, unknown>)[k] = loc[k];
      }
      await tx("itens", "readwrite", st => st.put(merged));
    }
  }
}

export async function urlFoto(path: string | null): Promise<string | null> {
  if (!path) return null;
  const { data } = await supabase.storage.from("servico-fotos").createSignedUrl(path, 3600);
  return data?.signedUrl ?? null;
}

// ── Agenda e OS (cópia local do que a Logística tem) ────────────────────────
async function trocarTudo(store: string, linhas: { id: string }[]) {
  const d = await db();
  await new Promise<void>((res, rej) => {
    const t = d.transaction(store, "readwrite");
    const st = t.objectStore(store);
    st.clear(); linhas.forEach(l => st.put(l));
    t.oncomplete = () => res(); t.onerror = () => rej(t.error);
  });
}
export const agendaLocal = () => tx<AtendimentoCache[]>("agenda", "readonly", s => s.getAll());
export const vistoriasLocais = () => tx<VistoriaCache[]>("vistorias", "readonly", s => s.getAll());

export async function baixarAgenda(): Promise<void> {
  if (!navigator.onLine) return;
  const ini = new Date(Date.now() - 21 * 86400000).toISOString().slice(0, 10);
  const colunas = "id, cliente_id, titulo, classificacao, status, data_agendada, hora_inicio, hora_fim, responsaveis, endereco, atividade, descricao, cliente_nome";
  const buscar = (cols: string) => Promise.all([
    supabase.from("atendimentos").select(cols).gte("data_agendada", ini).neq("status", "Cancelado"),
    supabase.from("atendimentos").select(cols).in("status", ["Programado", "Em andamento"]),
  ]);
  // com qtd_portas (migração 20270109); se o banco ainda não tem a coluna, busca sem ela
  let [recentes, abertos] = await buscar(colunas + ", qtd_portas");
  if (recentes.error || abertos.error) [recentes, abertos] = await buscar(colunas);
  const [vist] = await Promise.all([
    supabase.from("vistorias").select("id, cliente_nome, cliente_endereco, cliente_telefone, status, data_agendada, tecnico_nome, observacoes").in("status", ["pendente", "agendada", "em_andamento"]),
  ]);
  if (!recentes.error && !abertos.error) {
    const mapa = new Map<string, AtendimentoCache>();
    [...(recentes.data ?? []), ...(abertos.data ?? [])].forEach(a => mapa.set((a as unknown as AtendimentoCache).id, a as unknown as AtendimentoCache));
    await trocarTudo("agenda", [...mapa.values()]);
  }
  // faixas de medida da porta configuradas pelo administrador
  const med = await supabase.from("campo_config").select("valor").eq("chave", "medidas").maybeSingle();
  if (!med.error && med.data) { try { localStorage.setItem("campo_medidas", JSON.stringify(med.data.valor)); } catch { /* ignora */ } }
  // lista de problemas/soluções configurada pelo administrador
  const def = await supabase.from("campo_defeitos").select("problema, solucao, tipo").eq("ativo", true).order("ordem");
  if (!def.error && def.data?.length) {
    try {
      for (const t of ["vistoria", "servico"] as const) {
        const l = def.data.filter(d => d.tipo === t).map(d => ({ problema: d.problema, solucao: d.solucao }));
        if (l.length) localStorage.setItem(`campo_defeitos_${t}`, JSON.stringify(l)); else localStorage.removeItem(`campo_defeitos_${t}`);
      }
    } catch { /* ignora */ }
  }
  if (!vist.error) await trocarTudo("vistorias", (vist.data ?? []) as VistoriaCache[]);
}

export async function servicoDoVinculo(campo: "atendimento_id" | "vistoria_id", id: string): Promise<Servico | undefined> {
  return (await listarServicosLocais()).find(s => s[campo] === id);
}
