/**
 * radar-robo — Edge Function (robô de novos clientes, versão SEM CUSTO)
 *
 * Funciona sempre da mesma forma e SÓ USA FONTES GRATUITAS (nenhum crédito é gasto):
 *   • Quem escolhe os candidatos é o banco (função SQL radar_promover, 1x por dia): os melhores da base da Receita Federal,
 *     por encaixe com o cliente ideal. Eles já chegam com CNPJ, endereço e contatos da Receita.
 *   • Este robô (a cada 10 min, via pg_cron) ENRIQUECE os candidatos que ainda não foram tratados, cada fonte independente
 *     (uma falha não derruba as outras): localização e andares/ano no OpenStreetMap, notícias (Google News RSS),
 *     busca de contatos na web (DuckDuckGo, melhor esforço) e situação na CBMERJ (exige reCAPTCHA: fica "pendente" para o vendedor).
 *   • Modo pago OPCIONAL (Apify / Google Maps): só liga se existir o segredo RADAR_PAGO=1 e o APIFY_TOKEN. Sem isso, nunca gasta.
 *
 * POST /functions/v1/radar-robo
 * Body: { modo: "ciclo" | "descobrir" | "enriquecer" | "semear", bairro?, cidade?, termo?, ids?: string[] }
 * Segredos (todos opcionais): RADAR_LIMITE_DIA (padrão 400 prédios/dia, só para ser gentil com as fontes gratuitas),
 *   RADAR_PAGO=1 + APIFY_TOKEN + RADAR_LIMITE_PAGO_DIA (20) + RADAR_BUSCAS_DIA (3) para o modo pago.
 */
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
// ===== PROTEÇÃO DE ACESSO (segurança) =====
// nivel: "logado" = qualquer usuário do sistema; "gestao" = qualquer um, menos técnico de campo; "admin" = só administradores.
// cron: true = também aceita o segredo das rotinas automáticas (cabeçalho x-cron-secret = CRON_SECRET).
async function _exigir(req: Request, nivel: "logado" | "gestao" | "admin", cron = false): Promise<Response | null> {
  if (req.method === "OPTIONS") return null;
  const _neg = (s: number, m: string) => new Response(JSON.stringify({ error: m }), {
    status: s,
    headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" },
  });
  const _url = Deno.env.get("SUPABASE_URL")!;
  const _srv = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const _token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (cron) {
    const seg = Deno.env.get("CRON_SECRET");
    const h = req.headers.get("x-cron-secret");
    if (seg && h && h === seg) return null;
    if (_token && _token === _srv) return null;
    // Transição: enquanto CRON_SECRET não existir, as rotinas antigas (chave pública) continuam funcionando.
    if (!seg && _token && _token === Deno.env.get("SUPABASE_ANON_KEY")) return null;
  }
  if (!_token) return _neg(401, "Faça login para usar esta função.");
  try {
    const r = await fetch(`${_url}/auth/v1/user`, { headers: { apikey: _srv, Authorization: `Bearer ${_token}` } });
    if (!r.ok) return _neg(401, "Sessão inválida ou expirada. Entre novamente.");
    const u = await r.json();
    const H = { apikey: _srv, Authorization: `Bearer ${_srv}` };
    const ur = await fetch(`${_url}/rest/v1/usuarios?id=eq.${u.id}&select=perfil,ativo,cargo_acesso_id`, { headers: H });
    const lin = (await ur.json())?.[0];
    if (!lin || lin.ativo === false) return _neg(403, "Usuário sem acesso.");
    if (lin.perfil === "admin") return null;
    if (nivel === "admin") return _neg(403, "Apenas administradores.");
    if (nivel === "gestao") {
      let perfil = lin.perfil as string;
      if (lin.cargo_acesso_id) {
        const cr = await fetch(`${_url}/rest/v1/cargos_acesso?id=eq.${lin.cargo_acesso_id}&select=perfil_base,ativo`, { headers: H });
        const c = (await cr.json())?.[0];
        if (c?.ativo) perfil = c.perfil_base;
      }
      if (perfil === "tecnico") return _neg(403, "Seu cargo não tem acesso a esta função.");
    }
    return null;
  } catch {
    return _neg(500, "Não foi possível verificar o acesso.");
  }
}
// ===== FIM DA PROTEÇÃO =====

const SB = Deno.env.get("SUPABASE_URL")!;
const SRV = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
// ── custo zero por padrão ────────────────────────────────────────────────────
// O Apify (pago) só entra se RADAR_PAGO=1. Sem isso, APIFY fica vazio e nenhuma chamada paga é feita.
const PAGO = Deno.env.get("RADAR_PAGO") === "1";
const APIFY_TOKEN = PAGO ? (Deno.env.get("APIFY_TOKEN") ?? "") : "";
let APIFY = APIFY_TOKEN;                                   // o ciclo desliga quando o teto diário do modo pago acaba
const LIMITE_DIA = Number(Deno.env.get("RADAR_LIMITE_DIA") ?? 400);
const LIMITE_PAGO_DIA = Number(Deno.env.get("RADAR_LIMITE_PAGO_DIA") ?? 20);
const BUSCAS_DIA = Number(Deno.env.get("RADAR_BUSCAS_DIA") ?? 3);
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const UA_APP = `PORTIBRAS-Radar/1.0 (${Deno.env.get("RADAR_CONTATO") ?? "vendas@portibras.com.br"})`; // o OpenStreetMap pede um contato no User-Agent

type Row = Record<string, any>;
type Fontes = Record<string, { ok: boolean; n?: number; erro?: string }>;

// ── utilidades ───────────────────────────────────────────────────────────────
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const norm = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const msg = (e: unknown) => String((e as Error)?.message ?? e).slice(0, 160);

async function db(path: string, method = "GET", body?: unknown, prefer = "return=representation"): Promise<any> {
  const r = await fetch(`${SB}/rest/v1/${path}`, {
    method, headers: { apikey: SRV, Authorization: `Bearer ${SRV}`, "Content-Type": "application/json", Prefer: prefer },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const t = await r.text();
  if (!r.ok) throw new Error(`db ${method} ${path.split("?")[0]} ${r.status}: ${t.slice(0, 200)}`);
  return t ? JSON.parse(t) : null;
}
async function contar(path: string): Promise<number> {
  const r = await fetch(`${SB}/rest/v1/${path}`, { method: "HEAD", headers: { apikey: SRV, Authorization: `Bearer ${SRV}`, Prefer: "count=exact" } });
  const c = r.headers.get("content-range") ?? "";
  return Number(c.split("/")[1]) || 0;
}

async function baixar(url: string, ms = 15000, init: RequestInit = {}): Promise<Response> {
  return await fetch(url, { ...init, headers: { "User-Agent": UA, "Accept-Language": "pt-BR,pt;q=0.9", ...(init.headers ?? {}) }, signal: AbortSignal.timeout(ms), redirect: "follow" });
}

// Apify: roda um actor e devolve os itens (modo síncrono)
async function apify(actor: string, input: unknown, secs = 100): Promise<any[]> {
  if (!APIFY) throw new Error("modo pago desligado (sem custo)");
  const r = await fetch(`https://api.apify.com/v2/acts/${actor}/run-sync-get-dataset-items?token=${APIFY}&timeout=${secs}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input), signal: AbortSignal.timeout((secs + 20) * 1000),
  });
  if (!r.ok) throw new Error(`Apify ${actor.split("~")[1]} HTTP ${r.status}`);
  const j = await r.json();
  return Array.isArray(j) ? j : [];
}

// ── CNPJ ─────────────────────────────────────────────────────────────────────
export function cnpjValido(c: string): boolean {
  const d = c.replace(/\D/g, "");
  if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false;
  const dv = (n: number) => { let s = 0, p = n - 7; for (let i = 0; i < n; i++) { s += +d[i] * p--; if (p < 2) p = 9; } const r = s % 11; return r < 2 ? 0 : 11 - r; };
  return dv(12) === +d[12] && dv(13) === +d[13];
}
export function achaCnpjs(texto: string): string[] {
  const out = new Set<string>();
  for (const m of texto.matchAll(/\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g)) { const d = m[0].replace(/\D/g, ""); if (cnpjValido(d)) out.add(d); }
  return [...out];
}
type Receita = { cnpj: string; razao: string; fantasia: string; situacao: string; abertura: string | null; cnae: string; cnaeDesc: string; porte: string; capital: number | null; logradouro: string; numero: string; bairro: string; cep: string; municipio: string; uf: string; telefones: string[]; email: string };

async function receita(cnpj: string): Promise<Receita | null> {
  try {
    const r = await baixar(`https://brasilapi.com.br/api/cnpj/v1/${cnpj}`, 12000);
    if (r.ok) {
      const j = await r.json();
      const tel = [j.ddd_telefone_1, j.ddd_telefone_2].filter(Boolean).map((t: string) => String(t).replace(/\D/g, "")).filter((t: string) => t.length >= 10);
      return { cnpj, razao: j.razao_social ?? "", fantasia: j.nome_fantasia ?? "", situacao: j.descricao_situacao_cadastral ?? "", abertura: j.data_inicio_atividade ?? null, cnae: String(j.cnae_fiscal ?? ""), cnaeDesc: j.cnae_fiscal_descricao ?? "", porte: j.porte ?? "", capital: j.capital_social ?? null,
        logradouro: `${j.descricao_tipo_de_logradouro ?? ""} ${j.logradouro ?? ""}`.trim(), numero: String(j.numero ?? ""), bairro: j.bairro ?? "", cep: String(j.cep ?? "").replace(/\D/g, ""), municipio: j.municipio ?? "", uf: j.uf ?? "", telefones: tel, email: (j.email ?? "").toLowerCase() };
    }
  } catch { /* tenta a segunda fonte */ }
  try {
    const r = await baixar(`https://publica.cnpj.ws/cnpj/${cnpj}`, 12000);
    if (!r.ok) return null;
    const j = await r.json(); const e = j.estabelecimento ?? {};
    const tel = [`${e.ddd1 ?? ""}${e.telefone1 ?? ""}`, `${e.ddd2 ?? ""}${e.telefone2 ?? ""}`].filter((t) => t.replace(/\D/g, "").length >= 10);
    return { cnpj, razao: j.razao_social ?? "", fantasia: e.nome_fantasia ?? "", situacao: e.situacao_cadastral ?? "", abertura: e.data_inicio_atividade ?? null, cnae: String(e.atividade_principal?.subclasse ?? "").replace(/\D/g, ""), cnaeDesc: e.atividade_principal?.descricao ?? "", porte: j.porte?.descricao ?? "", capital: j.capital_social ? Number(j.capital_social) : null,
      logradouro: `${e.tipo_logradouro ?? ""} ${e.logradouro ?? ""}`.trim(), numero: String(e.numero ?? ""), bairro: e.bairro ?? "", cep: String(e.cep ?? "").replace(/\D/g, ""), municipio: e.cidade?.nome ?? "", uf: e.estado?.sigla ?? "", telefones: tel, email: (e.email ?? "").toLowerCase() };
  } catch { return null; }
}

const STOP = new Set(["de", "da", "do", "das", "dos", "e", "a", "o", "rua", "av", "avenida", "estrada", "travessa", "praca", "condominio", "edificio", "ed", "residencial", "empresarial", "predio", "bloco", "conjunto", "centro", "comercial", "administradora", "ltda", "me", "epp", "sa", "do", "rio", "janeiro"]);
const tokens = (s: string) => norm(s).split(" ").filter((t) => t.length > 1 && !STOP.has(t));
const sobreposicao = (a: string, b: string) => { const A = tokens(a), B = new Set(tokens(b)); return A.length ? A.filter((t) => B.has(t)).length / A.length : 0; };

// Quanto o endereço da Receita bate com o do candidato (0-12). Evita pegar o CNPJ de um homônimo.
export function conferir(p: Row, r: Receita): number {
  let pts = 0;
  const cepP = String(p.cep ?? "").replace(/\D/g, "");
  if (cepP && cepP === r.cep) pts += 4;
  const ruaP = String(p.endereco ?? ""), numP = String(p.numero ?? "").replace(/\D/g, "");
  const ruaOk = ruaP ? sobreposicao(ruaP, r.logradouro) >= 0.6 : false;
  if (ruaOk) pts += 2;
  if (ruaOk && numP && numP === r.numero.replace(/\D/g, "")) pts += 3;
  if (p.bairro && norm(p.bairro) === norm(r.bairro)) pts += 1;
  if (Math.max(sobreposicao(p.nome, r.razao), sobreposicao(p.nome, r.fantasia)) >= 0.5) pts += 2;
  if (/^8112|^6821|^6822|^7490|^8211/.test(r.cnae)) pts += 0; // CNAE de condomínio/administradora não conta ponto, só serve para classificar
  return pts;
}

// ── buscas na web ────────────────────────────────────────────────────────────
type Achado = { titulo: string; url: string; texto: string; consulta: string };
async function buscaWeb(consultas: string[]): Promise<Achado[]> {
  const out: Achado[] = [];
  if (APIFY) {
    const itens = await apify("apify~google-search-scraper", { queries: consultas.join("\n"), maxPagesPerQuery: 1, resultsPerPage: 10, languageCode: "pt", countryCode: "br", mobileResults: false }, 80);
    for (const it of itens) for (const o of (it.organicResults ?? [])) out.push({ titulo: o.title ?? "", url: o.url ?? "", texto: `${o.description ?? ""} ${(o.emphasizedKeywords ?? []).join(" ")}`, consulta: it.searchQuery?.term ?? "" });
    if (out.length) return out;
  }
  // plano B sem Apify: DuckDuckGo (versão simples)
  for (const q of consultas) {
    try {
      const r = await baixar(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`, 12000);
      const h = await r.text();
      for (const m of h.matchAll(/<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?class="result__snippet"[^>]*>([\s\S]*?)<\/a>/g)) {
        const u = decodeURIComponent((m[1].match(/uddg=([^&]+)/)?.[1]) ?? m[1]);
        out.push({ titulo: m[2].replace(/<[^>]+>/g, ""), url: u, texto: m[3].replace(/<[^>]+>/g, ""), consulta: q });
      }
      await sleep(1200);
    } catch { /* segue */ }
  }
  return out;
}

// ── contatos ─────────────────────────────────────────────────────────────────
const MAU_EMAIL = /(\.(png|jpe?g|gif|svg|webp|css|js)$)|sentry|wixpress|example\.|schema\.org|w3\.org|yourdomain|domain\.com|email@|seuemail|@2x/i;
export function achaEmails(t: string): string[] {
  const s = new Set<string>();
  for (const m of t.matchAll(/[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/gi)) { const e = m[0].toLowerCase().replace(/^[._-]+/, ""); if (!MAU_EMAIL.test(e) && e.length < 60) s.add(e); }
  return [...s];
}
export function achaTelefones(t: string): string[] {
  const limpo = t.replace(/\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g, " ").replace(/\b\d{5}-?\d{3}\b/g, " "); // tira CNPJ e CEP
  const s = new Set<string>();
  for (const m of limpo.matchAll(/(?:\+?55[\s.-]?)?\(?0?(\d{2})\)?[\s.-]?(9?\d{4})[\s.-]?(\d{4})(?!\d)/g)) {
    const ddd = +m[1], a = m[2], b = m[3];
    if (ddd < 11 || ddd > 99) continue;
    if (a.length === 5 && a[0] !== "9") continue;
    s.add(`(${m[1]}) ${a}-${b}`);
  }
  return [...s];
}
async function contatosDoSite(site: string): Promise<{ emails: string[]; tels: string[] }> {
  const base = site.startsWith("http") ? site : `https://${site}`;
  let texto = "";
  for (const p of ["", "/contato", "/contact", "/fale-conosco"]) {
    try { const r = await baixar(base.replace(/\/$/, "") + p, 8000); if (r.ok) texto += " " + (await r.text()).slice(0, 250000).replace(/mailto:/gi, " "); } catch { /* ignora */ }
  }
  return { emails: achaEmails(texto), tels: achaTelefones(texto.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<[^>]+>/g, " ")) };
}

// ── notícias ─────────────────────────────────────────────────────────────────
const SINAIS: [string, RegExp][] = [
  ["incendio", /inc[eê]ndi/i], ["interdicao", /interdi/i], ["bombeiros", /bombeiro|cbmerj|autuad|notificad/i],
  ["obra", /\bobra|reforma|retrofit|fachada/i], ["elevador", /elevador/i], ["assembleia", /assembleia|s[ií]ndico/i],
];
export function sinaisDe(t: string): string[] { return SINAIS.filter(([, r]) => r.test(t)).map(([k]) => k); }
async function noticias(p: Row): Promise<{ titulo: string; url: string; data: string | null; fonte: string; sinais: string[] }[]> {
  const sig = tokens(p.nome);
  const consultas = [`"${p.nome}"`];
  if (p.endereco && p.numero) consultas.push(`"${p.endereco} ${p.numero}" ${p.bairro ?? ""} Rio de Janeiro`);
  const out: any[] = [];
  for (const q of consultas) {
    try {
      const r = await baixar(`https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=pt-BR&gl=BR&ceid=BR:pt-419`, 12000);
      if (!r.ok) continue;
      const xml = await r.text();
      for (const it of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
        const b = it[1];
        const tag = (n: string) => (b.match(new RegExp(`<${n}[^>]*>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${n}>`))?.[1] ?? "").trim();
        const titulo = tag("title").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
        const relevante = q.startsWith('"' + p.nome) ? (sig.length ? sig.filter((t) => norm(titulo).includes(t)).length >= Math.min(2, sig.length) : true) : norm(titulo).includes(norm(p.endereco ?? "").split(" ").slice(0, 2).join(" "));
        if (!relevante) continue;
        const d = tag("pubDate");
        out.push({ titulo, url: tag("link"), data: d ? new Date(d).toISOString().slice(0, 10) : null, fonte: tag("source"), sinais: sinaisDe(titulo) });
      }
    } catch { /* tenta a próxima consulta */ }
  }
  const vistos = new Set<string>();
  return out.filter((n) => (vistos.has(n.titulo) ? false : vistos.add(n.titulo))).sort((a, b) => (b.data ?? "").localeCompare(a.data ?? "")).slice(0, 8);
}

// ── localização, andares e ano no OpenStreetMap (grátis) ─────────────────────
// Fila única: o Nominatim e o Overpass pedem no máximo ~1 consulta por segundo, mesmo com vários prédios em paralelo.
let _filaGeo: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const r = _filaGeo.then(fn, fn);
  _filaGeo = r.then(() => sleep(1100), () => sleep(1100));
  return r;
}
export type Geo = { lat: number; lng: number; nivel: "numero" | "rua"; andares: number | null; ano: number | null; area: number | null };
export function lerPredioOsm(elementos: any[]): { andares: number | null; ano: number | null } {
  let andares: number | null = null, ano: number | null = null;
  for (const el of elementos) {
    const t = el.tags ?? {};
    const lv = parseInt(t["building:levels"] ?? ""); const a = parseInt(String(t.start_date ?? "").slice(0, 4));
    if (andares == null && Number.isFinite(lv) && lv > 0 && lv < 120) andares = lv;
    if (ano == null && a > 1800 && a <= new Date().getFullYear()) ano = a;
  }
  return { andares, ano };
}
// Área (m²) de um polígono do OpenStreetMap, em metros planos ao redor do próprio polígono
type Pt = { lat: number; lon: number };
export function areaPoligono(g: Pt[]): number {
  if (!g || g.length < 3) return 0;
  const lat0 = g.reduce((a, x) => a + x.lat, 0) / g.length, lon0 = g.reduce((a, x) => a + x.lon, 0) / g.length;
  const k = Math.cos((lat0 * Math.PI) / 180);
  const xy = g.map((x) => [(x.lon - lon0) * 111320 * k, (x.lat - lat0) * 110540]);
  let a = 0;
  for (let i = 0; i < xy.length; i++) { const [x1, y1] = xy[i], [x2, y2] = xy[(i + 1) % xy.length]; a += x1 * y2 - x2 * y1; }
  return Math.abs(a) / 2;
}
function dentro(pt: Pt, g: Pt[]): boolean {
  let d = false;
  for (let i = 0, j = g.length - 1; i < g.length; j = i++) {
    if ((g[i].lat > pt.lat) !== (g[j].lat > pt.lat) && pt.lon < ((g[j].lon - g[i].lon) * (pt.lat - g[i].lat)) / (g[j].lat - g[i].lat) + g[i].lon) d = !d;
  }
  return d;
}
function contornos(el: any): Pt[][] {
  if (Array.isArray(el.geometry)) return [el.geometry];
  return (el.members ?? []).filter((m: any) => m.role === "outer" && Array.isArray(m.geometry)).map((m: any) => m.geometry);
}
// Escolhe, entre as construções ao redor, a que contém o ponto (ou a mais próxima, até ~25 m) e lê andares, ano e área da base.
// Só usa as marcações dessa construção: o vizinho não empresta andares nem ano.
export function lerPredio(elementos: any[], pt: Pt): { andares: number | null; ano: number | null; area: number | null } {
  let melhor: { el: any; d: number; area: number } | null = null;
  for (const el of elementos) {
    const cs = contornos(el); if (!cs.length) continue;
    const area = cs.reduce((a, c) => a + areaPoligono(c), 0);
    let d = Infinity;
    if (cs.some((c) => dentro(pt, c))) d = 0;
    else for (const c of cs) for (const v of c) { const dm = Math.hypot((v.lat - pt.lat) * 110540, (v.lon - pt.lon) * 111320 * Math.cos((pt.lat * Math.PI) / 180)); if (dm < d) d = dm; }
    if (d <= 25 && (!melhor || d < melhor.d || (d === melhor.d && area > melhor.area))) melhor = { el, d, area };
  }
  if (!melhor) return { andares: null, ano: null, area: null };
  const t = melhor.el.tags ?? {};
  const lv = parseInt(t["building:levels"] ?? ""); const a = parseInt(String(t.start_date ?? "").slice(0, 4));
  return {
    andares: Number.isFinite(lv) && lv > 0 && lv < 120 ? lv : null,
    ano: a > 1800 && a <= new Date().getFullYear() ? a : null,
    area: melhor.area >= 20 ? Math.round(melhor.area) : null,
  };
}

// Este prédio provavelmente tem porta corta-fogo? Pela altura (andares) e, sem ela, pelo nome.
// Regra prática do painel: 4+ andares = provável; 3 = talvez; 1–2 = improvável. Não substitui o decreto vigente do CBMERJ (ainda não conferido).
export const NOME_SEM_PORTA = /\b(galerias?|shoppings?|vilas|villas|village|villages|casas|chac.ras?|loteamento|lotes|s[ií]tio|haras|fazenda|garagens?)\b/i;
export function portaCf(nome: string, razao: string | null, andares: number | null): { v: "sim" | "talvez" | "nao" | "desconhecido"; motivo: string } {
  if (andares != null) {
    if (andares >= 4) return { v: "sim", motivo: `${andares} andares` };
    if (andares === 3) return { v: "talvez", motivo: "3 andares" };
    return { v: "nao", motivo: `só ${andares} andar${andares > 1 ? "es" : ""}` };
  }
  const t = `${nome} ${razao ?? ""}`;
  const m = t.match(NOME_SEM_PORTA);
  if (m) return { v: "nao", motivo: `o nome indica "${m[1].toLowerCase()}"` };
  if (/\b(edif[ií]cio|ed\.|torre|bloco|empresarial)\b/i.test(t)) return { v: "talvez", motivo: "nome de edifício; andares ainda não encontrados" };
  return { v: "desconhecido", motivo: "andares ainda não encontrados" };
}
async function geoOsm(p: Row): Promise<Geo | null> {
  const rua = String(p.endereco ?? "").trim(), num = String(p.numero ?? "").trim();
  const loc = [p.bairro, p.cidade, p.uf, "Brasil"].filter(Boolean).join(", ");
  const tentativas: { q: string; nivel: "numero" | "rua" }[] = [];
  if (rua && num && !/^s\/?n/i.test(num)) tentativas.push({ q: `${rua}, ${num}, ${loc}`, nivel: "numero" });
  if (rua) tentativas.push({ q: `${rua}, ${loc}`, nivel: "rua" });
  let pt: { lat: number; lng: number; nivel: "numero" | "rua" } | null = null;
  for (const t of tentativas) {
    const r = await serial(() => baixar(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=br&q=${encodeURIComponent(t.q)}`, 12000, { headers: { "User-Agent": UA_APP } }));
    if (!r.ok) continue;
    const j = await r.json();
    if (j?.[0]) { pt = { lat: Number(j[0].lat), lng: Number(j[0].lon), nivel: t.nivel }; break; }
  }
  if (!pt || !Number.isFinite(pt.lat)) return null;
  let andares: number | null = null, ano: number | null = null, area: number | null = null;
  if (pt.nivel === "numero") { // só procura o prédio quando o ponto é do número exato
    try {
      const q = `[out:json][timeout:25];(way(around:30,${pt.lat},${pt.lng})["building"];relation(around:30,${pt.lat},${pt.lng})["building"];);out tags geom 8;`;
      const r = await serial(() => baixar("https://overpass-api.de/api/interpreter", 30000, { method: "POST", body: "data=" + encodeURIComponent(q), headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": UA_APP } }));
      if (r.ok) ({ andares, ano, area } = lerPredio((await r.json()).elements ?? [], { lat: pt.lat, lon: pt.lng }));
    } catch { /* sem altura/ano: segue só com a posição */ }
  }
  return { ...pt, andares, ano, area };
}

// ── classificação ────────────────────────────────────────────────────────────
export function tipoDe(nome: string, categoria: string, building?: string): string {
  const t = norm(`${nome} ${categoria}`);
  if (/administradora|gestora|gestao de condominio/.test(t)) return "administradora";
  if (building === "apartments" || building === "residential" || /condominio|residencial|apartamento|apart|edificio resid|conjunto resid/.test(t)) return "condominio";
  if (/empresarial|comercial|office|business|center|centro|torre|escritorio|coworking|salas/.test(t)) return "comercial";
  return "outro";
}
const CATEGORIA_OK = /condom|edif[ií]c|residen|apart|empresarial|pr[eé]dio|torre|administradora|business|office|centro comercial|coworking|escrit[oó]rio|complexo|conjunto/i;
const NOME_OK = /^(condom[ií]nio|edif[ií]cio|ed\.?|residencial|centro empresarial|torre)\b/i;

// ── descoberta ───────────────────────────────────────────────────────────────
async function mesclar(novos: Row[]): Promise<{ novos: number; atualizados: number }> {
  if (!novos.length) return { novos: 0, atualizados: 0 };
  const unicos = new Map<string, Row>(); novos.forEach((n) => { if (!unicos.has(n.chave)) unicos.set(n.chave, n); });
  const lista = [...unicos.values()];
  const existentes: Row[] = [];
  for (let i = 0; i < lista.length; i += 40) {
    const ch = lista.slice(i, i + 40).map((n) => `"${n.chave.replace(/"/g, "")}"`).join(",");
    existentes.push(...(await db(`hunter_prospectos?chave=in.(${encodeURIComponent(ch)})&select=*`)));
  }
  const mapa = new Map(existentes.map((e) => [e.chave, e]));
  const inserir: Row[] = []; let atualizados = 0;
  for (const n of lista) {
    const e = mapa.get(n.chave);
    if (!e) { inserir.push(n); continue; }
    const patch: Row = {};
    for (const [k, v] of Object.entries(n)) { if (k === "chave" || k === "fontes" || v == null || v === "") continue; if (e[k] == null || e[k] === "") patch[k] = v; }
    const fontes = Array.from(new Set([...(e.fontes ?? []), ...(n.fontes ?? [])]));
    if (fontes.length !== (e.fontes ?? []).length) patch.fontes = fontes;
    if (Object.keys(patch).length) { patch.atualizado_em = new Date().toISOString(); await db(`hunter_prospectos?id=eq.${e.id}`, "PATCH", patch, "return=minimal"); atualizados++; }
  }
  for (let i = 0; i < inserir.length; i += 100) await db("hunter_prospectos", "POST", inserir.slice(i, i + 100), "return=minimal");
  return { novos: inserir.length, atualizados };
}

async function descobrirOsm(bairro: string, cidade: string): Promise<Row[]> {
  const g = await baixar(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(`${bairro}, ${cidade}, Rio de Janeiro, Brasil`)}`, 12000);
  const gj = await g.json();
  const bb = gj?.[0]?.boundingbox; // [sul, norte, oeste, leste]
  if (!bb) throw new Error("bairro não localizado no OpenStreetMap");
  await sleep(1100);
  const q = `[out:json][timeout:45];(way["building"~"^(apartments|residential|office|commercial)$"]["name"](${bb[0]},${bb[2]},${bb[1]},${bb[3]});relation["building"~"^(apartments|residential|office|commercial)$"]["name"](${bb[0]},${bb[2]},${bb[1]},${bb[3]}););out center tags 300;`;
  const r = await baixar("https://overpass-api.de/api/interpreter", 60000, { method: "POST", body: "data=" + encodeURIComponent(q), headers: { "Content-Type": "application/x-www-form-urlencoded" } });
  if (!r.ok) throw new Error(`Overpass HTTP ${r.status}`);
  const j = await r.json();
  return (j.elements ?? []).map((el: any) => {
    const t = el.tags ?? {}; const c = el.center ?? el;
    const lv = parseInt(t["building:levels"] ?? ""); const ano = parseInt(String(t.start_date ?? "").slice(0, 4));
    return { chave: `${norm(t.name)}|${norm(bairro)}`, nome: String(t.name).trim(), tipo: tipoDe(t.name, "", t.building), categoria: `OSM ${t.building}`, endereco: t["addr:street"] ?? null, numero: t["addr:housenumber"] ?? null, bairro, cidade, cep: t["addr:postcode"] ?? null, lat: c.lat ?? null, lng: c.lon ?? null, andares: Number.isFinite(lv) ? lv : null, ano_construcao: ano > 1800 && ano < 2100 ? ano : null, fontes: ["osm"] };
  }).filter((x: Row) => x.nome.length > 3);
}

async function descobrirMaps(bairro: string, cidade: string, termo: string): Promise<Row[]> {
  const itens = await apify("compass~crawler-google-places", {
    searchStringsArray: [`${termo} em ${bairro}, ${cidade}, Brasil`], maxCrawledPlacesPerSearch: 40, language: "pt-BR", countryCode: "br",
    includeHistogram: false, includeOpeningHours: false, includePeopleAlsoSearch: false, maxImages: 0, exportPlaceUrls: false, additionalInfo: false, scrapeDirectories: false, deeperCityScrape: false,
  }, 100);
  return itens.filter((p: any) => (p.title || p.name) && (CATEGORIA_OK.test(p.categoryName ?? "") || NOME_OK.test(p.title ?? ""))).map((p: any) => {
    const nome = String(p.title || p.name).trim();
    const rua = String(p.street ?? "").replace(/,?\s*\d+.*$/, "").trim(); const num = String(p.street ?? "").match(/,?\s*(\d{1,5})\b/)?.[1] ?? null;
    return { chave: `${norm(nome)}|${norm(bairro)}`, nome, tipo: tipoDe(nome, p.categoryName ?? ""), categoria: p.categoryName ?? null, endereco: rua || null, numero: num, bairro, cidade, cep: String(p.postalCode ?? "").replace(/\D/g, "") || null, lat: p.location?.lat ?? null, lng: p.location?.lng ?? null,
      maps_url: p.url ?? null, website: p.website ?? null, rating: p.totalScore ?? null, reviews: p.reviewsCount ?? null, place_id: p.placeId ?? null,
      telefones: p.phoneUnformatted || p.phone ? [String(p.phone ?? p.phoneUnformatted)] : [], emails: p.emails?.length ? p.emails : [], fontes: ["maps"] };
  });
}

const BAIRROS_PADRAO = ["Barra da Tijuca", "Recreio dos Bandeirantes", "Jacarepaguá", "Freguesia (Jacarepaguá)", "Taquara", "Tijuca", "Vila Isabel", "Grajaú", "Maracanã", "Botafogo", "Copacabana", "Ipanema", "Leblon", "Flamengo", "Laranjeiras", "Catete", "Glória", "Humaitá", "Lagoa", "Jardim Botânico", "Gávea", "São Conrado", "Urca", "Leme", "Centro", "Santa Teresa", "Lapa", "São Cristóvão", "Méier", "Engenho Novo", "Todos os Santos", "Cachambi", "Madureira", "Penha", "Ilha do Governador", "Bonsucesso", "Campo Grande", "Bangu", "Santa Cruz", "Realengo", "Pechincha", "Anil", "Curicica", "Vargem Pequena", "Del Castilho", "Cidade Nova"];
const TERMOS = ["condomínio residencial", "edifício comercial", "administradora de condomínios"];

async function semear(): Promise<number> {
  let pesos = new Map<string, number>();
  try {
    const cs: Row[] = await db("clientes?select=bairro&bairro=not.is.null&limit=5000");
    cs.forEach((c) => { const k = norm(c.bairro); pesos.set(k, (pesos.get(k) ?? 0) + 1); });
  } catch { /* sem clientes: segue com a ordem padrão */ }
  const bairros = new Set(BAIRROS_PADRAO);
  const itens: Row[] = [];
  const lista = [...bairros];
  const clientesBairros: string[] = [];
  pesos.forEach((_, k) => { if (!lista.some((b) => norm(b) === k)) clientesBairros.push(k.replace(/\b\w/g, (m) => m.toUpperCase())); });
  for (const b of [...lista, ...clientesBairros]) {
    const peso = pesos.get(norm(b)) ?? 0;
    TERMOS.forEach((t, i) => itens.push({ bairro: b, cidade: "Rio de Janeiro", termo: t, prioridade: Math.max(0, 40 - Math.min(30, peso * 3)) + i * 5 }));
  }
  await db("hunter_radar_fila?on_conflict=bairro,cidade,termo", "POST", itens, "resolution=ignore-duplicates,return=minimal");
  return itens.length;
}

async function descobrir(item?: Row): Promise<{ item: string; novos: number; fontes: Fontes }> {
  let it = item;
  if (!it) {
    if ((await contar("hunter_radar_fila?select=id")) === 0) await semear();
    it = (await db(`hunter_radar_fila?proxima_em=lte.${encodeURIComponent(new Date().toISOString())}&order=prioridade.asc,proxima_em.asc&limit=1&select=*`))?.[0];
    if (!it) return { item: "(fila vazia)", novos: 0, fontes: {} };
    // "reserva" o item para que dois ciclos simultâneos não busquem o mesmo bairro
    const reserva = await db(`hunter_radar_fila?id=eq.${it.id}&proxima_em=eq.${encodeURIComponent(it.proxima_em)}`, "PATCH", { proxima_em: new Date(Date.now() + 30 * 60000).toISOString() });
    if (!reserva?.length) return { item: "(outro ciclo já pegou este bairro)", novos: 0, fontes: {} };
  }
  const fontes: Fontes = {}; const achados: Row[] = [];
  // O OpenStreetMap serve para os termos de prédio (traz andares e ano quando existem)
  if (!/administradora/i.test(it.termo)) {
    try { const o = await descobrirOsm(it.bairro, it.cidade); fontes.osm = { ok: true, n: o.length }; achados.push(...o); } catch (e) { fontes.osm = { ok: false, erro: msg(e) }; }
  }
  // O Google Maps (Apify) é pago: só roda no modo pago (RADAR_PAGO=1) e dentro do teto diário.
  if (APIFY) { try { const m = await descobrirMaps(it.bairro, it.cidade, it.termo); fontes.maps = { ok: true, n: m.length }; achados.push(...m); } catch (e) { fontes.maps = { ok: false, erro: msg(e) }; } }
  const r = await mesclar(achados);
  if (it.id) await db(`hunter_radar_fila?id=eq.${it.id}`, "PATCH", { ultima_em: new Date().toISOString(), ultimo_total: achados.length, proxima_em: new Date(Date.now() + 14 * 86400000).toISOString() }, "return=minimal");
  return { item: `${it.termo} · ${it.bairro}`, novos: r.novos, fontes };
}

// ── enriquecimento de um candidato ───────────────────────────────────────────
async function enriquecer(p: Row): Promise<{ patch: Row; fontes: Fontes }> {
  const fontes: Fontes = {}; const patch: Row = {}; const etapas: Row = { ...(p.etapas ?? {}) };
  // Candidato que veio da base da Receita já tem CNPJ, endereço e contatos oficiais: não precisa consultar de novo.
  const daReceita = (p.fontes ?? []).includes("receita") && !!p.cnpj;
  const cidadeTxt = p.cidade ?? "Rio de Janeiro";
  const qContato = `"${p.nome}" ${p.bairro ?? ""} ${cidadeTxt} telefone e-mail contato síndico`;
  const qTelelistas = `site:telelistas.net "${p.nome}"`;
  // Com CNPJ conhecido, uma busca basta (a do Telelistas só roda se ainda faltar telefone). Sem CNPJ, precisa das três.
  const consultas = p.cnpj ? [qContato] : [`"${p.nome}" ${p.bairro ?? ""} ${cidadeTxt} CNPJ`, qContato, qTelelistas];
  let web: Achado[] = [];
  const web$ = buscaWeb(consultas).then((r) => {
    web = r;
    fontes.web = r.length || APIFY ? { ok: true, n: r.length } : { ok: false, n: 0, erro: "sem resultados (a busca gratuita pode estar sendo bloqueada)" };
  }).catch((e) => { fontes.web = { ok: false, erro: msg(e) }; });
  const not$ = noticias(p).then((n) => { patch.noticias = n; patch.sinais = Array.from(new Set(n.flatMap((x) => x.sinais))); fontes.noticias = { ok: true, n: n.length }; }).catch((e) => { fontes.noticias = { ok: false, erro: msg(e) }; });
  const site$ = p.website ? contatosDoSite(p.website).then((c) => { (patch as any)._site = c; fontes.site = { ok: true, n: c.emails.length + c.tels.length }; }).catch((e) => { fontes.site = { ok: false, erro: msg(e) }; }) : Promise.resolve();
  // posição, andares e ano do prédio (OpenStreetMap, grátis); só preenche o que ainda não se sabe
  const geo$ = (p.lat == null || p.andares == null || p.ano_construcao == null || p.area_m2 == null) ? geoOsm(p).then((g) => {
    if (!g) { fontes.geo = { ok: false, erro: "endereço não localizado no OpenStreetMap" }; return; }
    if (p.lat == null) { patch.lat = g.lat; patch.lng = g.lng; }
    if (p.andares == null && g.andares != null) patch.andares = g.andares;
    if (p.ano_construcao == null && g.ano != null) patch.ano_construcao = g.ano;
    if (p.area_m2 == null && g.area != null) patch.area_m2 = g.area;
    patch.fontes = Array.from(new Set([...(p.fontes ?? []), "osm"]));
    fontes.geo = { ok: true, n: 1 + (g.andares != null ? 1 : 0) + (g.ano != null ? 1 : 0) + (g.area != null ? 1 : 0) };
  }).catch((e) => { fontes.geo = { ok: false, erro: msg(e) }; }) : Promise.resolve();
  await Promise.all([web$, not$, site$, geo$]);

  // porta corta-fogo provável? (altura do prédio, ou o nome quando a altura não existe no mapa)
  const pcf = portaCf(p.nome, p.razao_social, patch.andares ?? p.andares ?? null);
  patch.porta_cf = pcf.v; patch.porta_cf_motivo = pcf.motivo;
  if (pcf.v === "nao" && p.porta_cf !== "nao" && p.status === "novo") { patch.status = "descartado"; patch.motivo = `Sem porta corta-fogo provável: ${pcf.motivo}`; }

  // 1) CNPJ: candidatos achados na web, conferidos contra o endereço (não se aplica a quem veio da Receita)
  let rec: Receita | null = null; let conf = -1;
  if (daReceita) { conf = p.cnpj_confianca ?? 12; }
  else if (p.cnpj) { rec = await receita(p.cnpj); if (rec) conf = p.cnpj_confianca ?? conferir(p, rec); }
  else {
    const textos = web.filter((w) => !/telelistas/.test(w.consulta)).map((w) => `${w.titulo} ${w.texto} ${w.url}`).join(" ");
    const cands = achaCnpjs(textos).slice(0, 4);
    for (const c of cands) {
      const r = await receita(c); if (!r) continue;
      const pts = conferir(p, r);
      if (pts > conf) { conf = pts; rec = r; }
      await sleep(400);
    }
    fontes.cnpj = { ok: !!rec && conf >= 4, n: cands.length, erro: rec && conf < 4 ? `melhor candidato só com ${conf} pontos` : cands.length ? undefined : "nenhum CNPJ nos resultados" };
    if (!rec || conf < 4) rec = null;
  }
  if (rec) {
    Object.assign(patch, { cnpj: rec.cnpj, razao_social: rec.razao, situacao: rec.situacao, data_abertura: rec.abertura, cnae: `${rec.cnae} ${rec.cnaeDesc}`.trim(), porte: rec.porte, capital: rec.capital, cnpj_confianca: conf, cep: p.cep || rec.cep || null, endereco: p.endereco || rec.logradouro, numero: p.numero || rec.numero });
    if (/ativa/i.test(rec.situacao) === false && rec.situacao) patch.motivo = `Situação na Receita: ${rec.situacao}`;
    if (p.tipo === "outro" || !p.tipo) patch.tipo = tipoDe(rec.razao, rec.cnaeDesc);
  }

  // 2) contatos, cada um com sua origem
  const contatos: { valor: string; tipo: string; fonte: string }[] = [...(p.contatos ?? [])];
  const tem = (v: string) => contatos.some((c) => c.valor === v);
  const add = (valor: string, tipo: string, fonte: string) => { if (valor && !tem(valor)) contatos.push({ valor, tipo, fonte }); };
  (p.telefones ?? []).forEach((t: string) => add(t, "telefone", "Google Maps")); (p.emails ?? []).forEach((e: string) => add(e, "email", "Google Maps"));
  rec?.telefones.forEach((t) => add(achaTelefones(t)[0] ?? t, "telefone", "Receita Federal")); if (rec?.email) add(rec.email, "email", "Receita Federal");
  const site = (patch as any)._site; delete (patch as any)._site;
  site?.tels.slice(0, 4).forEach((t: string) => add(t, "telefone", "Site")); site?.emails.slice(0, 4).forEach((e: string) => add(e, "email", "Site"));
  const prop = tokens(p.nome);
  for (const w of web) {
    const rel = prop.length ? prop.filter((t) => norm(`${w.titulo} ${w.texto}`).includes(t)).length >= Math.min(2, prop.length) : true;
    if (!rel) continue;
    const fonte = /telelistas/.test(w.url) || /telelistas/.test(w.consulta) ? "Telelistas" : "Google";
    achaTelefones(`${w.titulo} ${w.texto}`).slice(0, 3).forEach((t) => add(t, "telefone", fonte));
    achaEmails(`${w.titulo} ${w.texto}`).slice(0, 2).forEach((e) => add(e, "email", fonte));
  }
  // Ainda sem telefone? Só então tenta o Telelistas (via busca na web). Antes disso, nenhuma busca extra.
  if (p.cnpj && !contatos.some((c) => c.tipo === "telefone")) {
    try {
      const w2 = await buscaWeb([qTelelistas]);
      for (const w of w2) {
        const rel = prop.length ? prop.filter((t) => norm(`${w.titulo} ${w.texto}`).includes(t)).length >= Math.min(2, prop.length) : true;
        if (rel) achaTelefones(`${w.titulo} ${w.texto}`).slice(0, 3).forEach((t) => add(t, "telefone", "Telelistas"));
      }
    } catch { /* melhor esforço */ }
  }
  patch.contatos = contatos;
  patch.telefones = contatos.filter((c) => c.tipo === "telefone").map((c) => c.valor);
  patch.emails = contatos.filter((c) => c.tipo === "email").map((c) => c.valor);
  fontes.contatos = { ok: contatos.length > 0, n: contatos.length, erro: contatos.length ? undefined : "nenhum contato encontrado" };

  // 3) CBMERJ: a consulta por CNPJ é protegida por reCAPTCHA; o robô não a contorna, deixa pronta para o vendedor
  const cnpjFinal = patch.cnpj ?? p.cnpj;
  if (!p.cbmerj_em) patch.cbmerj_status = cnpjFinal ? "pendente" : "sem_cnpj";
  fontes.cbmerj = { ok: !!cnpjFinal, erro: cnpjFinal ? undefined : "sem CNPJ para consultar" };

  Object.keys(fontes).forEach((k) => { etapas[k] = { ...fontes[k], em: new Date().toISOString() }; });
  patch.etapas = etapas; patch.enriquecido_em = new Date().toISOString(); patch.tentativas = (p.tentativas ?? 0) + 1; patch.atualizado_em = new Date().toISOString();
  return { patch, fontes };
}

async function enriquecerLote(ids: string[] | null, max: number): Promise<{ n: number; fontes: Fontes }> {
  const alvo: Row[] = ids?.length
    ? await db(`hunter_prospectos?id=in.(${ids.join(",")})&select=*`)
    : await db(`hunter_prospectos?enriquecido_em=is.null&tentativas=lt.3&status=eq.novo&order=criado_em.asc&limit=${max}&select=*`);
  const soma: Fontes = {};
  // reserva cada prédio (marca como "em andamento") para que dois ciclos simultâneos não repitam o trabalho
  if (!ids?.length) {
    const reservados: Row[] = [];
    for (const p of alvo) { const r = await db(`hunter_prospectos?id=eq.${p.id}&enriquecido_em=is.null`, "PATCH", { enriquecido_em: new Date().toISOString() }); if (r?.length) reservados.push(p); }
    alvo.length = 0; alvo.push(...reservados);
  }
  const res = await Promise.allSettled(alvo.map(async (p) => { const { patch, fontes } = await enriquecer(p); await db(`hunter_prospectos?id=eq.${p.id}`, "PATCH", patch, "return=minimal"); return fontes; }));
  for (const r of res) {
    const f: Fontes = r.status === "fulfilled" ? r.value : { geral: { ok: false, erro: msg((r as PromiseRejectedResult).reason) } };
    for (const [k, v] of Object.entries(f)) { const s = (soma[k] ??= { ok: true, n: 0 }); s.n = (s.n ?? 0) + (v.ok ? 1 : 0); if (!v.ok) { s.ok = false; s.erro = v.erro; } }
  }
  return { n: alvo.length, fontes: soma };
}

// ── ciclo ────────────────────────────────────────────────────────────────────
async function ciclo(): Promise<Row> {
  const t0 = Date.now();
  const hoje = new Date(); hoje.setUTCHours(hoje.getUTCHours() - 3, 0, 0, 0); // dia de Brasília
  const desde = new Date(hoje.getTime() + 3 * 3600000).toISOString();
  const pend = await contar("hunter_prospectos?enriquecido_em=is.null&tentativas=lt.3&status=eq.novo&select=id");
  const feitosHoje = await contar(`hunter_prospectos?enriquecido_em=gte.${encodeURIComponent(desde)}&select=id`);
  const buscasHoje = await contar(`hunter_radar_log?modo=eq.descobrir&em=gte.${encodeURIComponent(desde)}&select=id`);
  const log: Row = { modo: "ciclo", novos: 0, enriquecidos: 0, fontes: {}, item: "" };
  // Modo pago (opcional): só enquanto o teto diário não acabar; sem RADAR_PAGO=1 o APIFY fica vazio e nada é cobrado.
  APIFY = APIFY_TOKEN && feitosHoje < LIMITE_PAGO_DIA ? APIFY_TOKEN : "";
  if (APIFY && pend < 25 && buscasHoje < BUSCAS_DIA) {
    const d = await descobrir();
    log.item = d.item; log.novos = d.novos; log.fontes = { ...d.fontes };
    await db("hunter_radar_log", "POST", { modo: "descobrir", item: d.item, novos: d.novos, fontes: d.fontes, ms: Date.now() - t0 }, "return=minimal");
  }
  if (feitosHoje < LIMITE_DIA) {
    const e = await enriquecerLote(null, 3);
    log.enriquecidos = e.n; log.fontes = { ...log.fontes, ...e.fontes };
    if (e.n) await db("hunter_radar_log", "POST", { modo: "enriquecer", item: `${e.n} prédio(s)`, enriquecidos: e.n, fontes: e.fontes, ms: Date.now() - t0 }, "return=minimal");
  }
  return { ...log, pendentes: pend, feitos_hoje: feitosHoje, ms: Date.now() - t0 };
}

serve(async (req) => {
  { const _b = await _exigir(req, "gestao", true); if (_b) return _b; }
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const J = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
  try {
    const b = await req.json().catch(() => ({}));
    const modo = b.modo ?? "ciclo";
    APIFY = APIFY_TOKEN; // pedidos manuais: vazio (grátis) a não ser que RADAR_PAGO=1
    if (modo === "semear") return J({ ok: true, itens: await semear() });
    if (modo === "descobrir") {
      const t0 = Date.now();
      const d = await descobrir(b.bairro ? { bairro: b.bairro, cidade: b.cidade ?? "Rio de Janeiro", termo: b.termo ?? TERMOS[0] } : undefined);
      await db("hunter_radar_log", "POST", { modo: "descobrir", item: d.item, novos: d.novos, fontes: d.fontes, ms: Date.now() - t0 }, "return=minimal");
      return J({ ok: true, ...d });
    }
    if (modo === "enriquecer") {
      const t0 = Date.now(); const e = await enriquecerLote(b.ids ?? null, Math.min(Number(b.max ?? 3), 5));
      await db("hunter_radar_log", "POST", { modo: "enriquecer", item: `${e.n} prédio(s)`, enriquecidos: e.n, fontes: e.fontes, ms: Date.now() - t0 }, "return=minimal");
      return J({ ok: true, ...e });
    }
    return J({ ok: true, ...(await ciclo()) });
  } catch (e) {
    return J({ ok: false, error: msg(e) }, 500);
  }
});
