// Localiza o cliente no mapa usando o endereço que o sistema já puxou da Receita (rua, número, bairro, CEP).
// Cruza duas fontes: (1) OpenStreetMap com rua + número e (2) coordenada do CEP. Cada ponto sai com a precisão:
//   numero = achou o número da porta · rua = achou a rua · cep = ponto do CEP · bairro = só o bairro (aproximado) · manual = você marcou.
// Roda no navegador, uma vez por cliente, e grava o resultado. Nominatim: no máximo 1 consulta por segundo.
import { localizar, type Zona } from "@/lib/zonas";

export type Precisao = "numero" | "rua" | "cep" | "bairro";
export type Geo = { lat: number; lng: number; fonte: Precisao; endereco: string; bairro: string | null };
type Ent = { cnpj?: string | null; cep?: string | null; endereco?: string | null; bairro?: string | null; cidade?: string | null; uf?: string | null };
type Cnpj = { logradouro: string; numero: string; bairro: string; municipio: string; uf: string; cep: string };
type Pt = { lat: number; lng: number };

const RJ = { latMin: -23.45, latMax: -20.7, lngMin: -44.95, lngMax: -40.9 };
const BR = { latMin: -34, latMax: 6, lngMin: -74, lngMax: -34 };
const dentro = (lat: number, lng: number, uf: string) => {
  const b = uf === "RJ" ? RJ : BR;
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= b.latMin && lat <= b.latMax && lng >= b.lngMin && lng <= b.lngMax;
};
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));
const metros = (a: Pt, b: Pt) => {
  const R = 6371000, rad = Math.PI / 180;
  const dLa = (b.lat - a.lat) * rad, dLo = (b.lng - a.lng) * rad;
  const x = Math.sin(dLa / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
};
let ultimaNominatim = 0, ultimaApi = 0;
const ritmo = async (ms: number, qual: "n" | "a") => {
  const t = qual === "n" ? ultimaNominatim : ultimaApi; const falta = ms - (Date.now() - t);
  if (falta > 0) await esperar(falta);
  if (qual === "n") ultimaNominatim = Date.now(); else ultimaApi = Date.now();
};

export async function consultarCnpj(cnpj: string): Promise<Cnpj | null> {
  const d = cnpj.replace(/\D/g, "");
  if (d.length !== 14) return null;
  for (let tent = 0; tent < 2; tent++) {
    await ritmo(500, "a");
    try {
      const r = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${d}`);
      if (r.status === 429) { await esperar(3000); continue; }
      if (!r.ok) return null;
      const j = await r.json();
      if (!j?.logradouro) return null;
      const tipo = String(j.descricao_tipo_de_logradouro ?? "").trim();
      const log = String(j.logradouro).trim();
      return {
        logradouro: tipo && !log.toUpperCase().startsWith(tipo.toUpperCase()) ? `${tipo} ${log}` : log,
        numero: String(j.numero ?? "").replace(/^S\/?N$/i, "").trim(), bairro: String(j.bairro ?? "").trim(),
        municipio: String(j.municipio ?? "").trim(), uf: String(j.uf ?? "").trim(), cep: String(j.cep ?? "").trim(),
      };
    } catch { return null; }
  }
  return null;
}

// Coordenada do CEP: BrasilAPI e, se faltar, AwesomeAPI.
async function pontoDoCep(cep: string): Promise<Pt | null> {
  const d = cep.replace(/\D/g, "");
  if (d.length !== 8) return null;
  try {
    await ritmo(400, "a");
    const r = await fetch(`https://brasilapi.com.br/api/cep/v2/${d}`);
    if (r.ok) {
      const c = (await r.json())?.location?.coordinates;
      const lat = Number(c?.latitude), lng = Number(c?.longitude);
      if (Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0) return { lat, lng };
    }
  } catch { /* tenta a outra */ }
  try {
    await ritmo(400, "a");
    const r = await fetch(`https://cep.awesomeapi.com.br/json/${d}`);
    if (r.ok) {
      const j = await r.json(); const lat = Number(j?.lat), lng = Number(j?.lng);
      if (Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0) return { lat, lng };
    }
  } catch { /* sem ponto de CEP */ }
  return null;
}

type Cand = { lat: string; lon: string; address?: Record<string, string> };
type Achado = Pt & { nivel: "numero" | "rua" };

// OpenStreetMap: tenta rua + número; devolve o primeiro resultado cujo bairro/zona bate com o esperado.
async function buscarOsm(q: string, uf: string, cidade: string, zonaEsperada: Zona | null, numero: string): Promise<Achado | null> {
  await ritmo(1100, "n");
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&addressdetails=1&countrycodes=br&q=${encodeURIComponent(q)}`, { headers: { "Accept-Language": "pt-BR" } });
    if (!r.ok) return null;
    const lista = (await r.json()) as Cand[];
    let melhor: Achado | null = null;
    for (const c of lista) {
      const lat = Number(c.lat), lng = Number(c.lon);
      if (!dentro(lat, lng, uf)) continue;
      const a = c.address ?? {};
      const cid = [a.city, a.town, a.municipality].filter(Boolean) as string[];
      if (cid.length && !cid.some((x) => x.toLowerCase().includes(cidade.toLowerCase().slice(0, 6)))) continue;
      const bairros = [a.suburb, a.neighbourhood, a.city_district, a.quarter, a.borough].filter(Boolean) as string[];
      if (zonaEsperada && zonaEsperada !== "Sem localização" && bairros.length && !bairros.some((b) => localizar({ bairro: b, cidade, uf }).zona === zonaEsperada)) continue;
      const nivel: "numero" | "rua" = a.house_number && numero && a.house_number.replace(/\D/g, "") === numero.replace(/\D/g, "") ? "numero" : "rua";
      if (nivel === "numero") return { lat, lng, nivel };
      if (!melhor && a.road) melhor = { lat, lng, nivel };
    }
    return melhor;
  } catch { return null; }
}

// Separa "RUA X, 95 - SALA 2" em rua e número, tirando complemento.
export function separarEndereco(end: string): { rua: string; numero: string } {
  const limpo = end.replace(/\b(sala|sl|bloco|bl|apto?|apartamento|andar|loja|lj|cj|conjunto|casa)\b.*$/i, "").replace(/\s+/g, " ").trim();
  const m = limpo.match(/^(.*?)[,\s-]+(\d{1,5})\b/);
  return m ? { rua: m[1].replace(/[,\s-]+$/, "").trim(), numero: m[2] } : { rua: limpo.replace(/[,\s-]+$/, ""), numero: "" };
}

export async function geocodificar(c: Ent): Promise<Geo | null> {
  const ufC = (c.uf || "RJ").toUpperCase();
  const cidadeC = c.cidade || "Rio de Janeiro";
  // endereço do cadastro (já vem da Receita); se faltar, consulta o CNPJ
  let rua = "", numero = "", bairro = c.bairro ?? "", cidade = cidadeC, uf = ufC, cep = c.cep ?? "";
  if (c.endereco) ({ rua, numero } = separarEndereco(c.endereco));
  if ((!rua || !numero || !cep) && c.cnpj) {
    const cn = await consultarCnpj(c.cnpj);
    if (cn) {
      if (!rua) { rua = cn.logradouro; numero = cn.numero; }
      if (!numero && rua === cn.logradouro) numero = cn.numero;
      bairro = bairro || cn.bairro; cidade = cn.municipio || cidade; uf = (cn.uf || uf).toUpperCase(); cep = cep || cn.cep;
    }
  }
  const zona = localizar({ bairro, cidade, uf }).zona;
  const rotulo = `${rua}${numero ? ", " + numero : ""}${bairro ? " · " + bairro : ""}`.trim();

  const ptCep = cep ? await pontoDoCep(cep) : null;
  let osm: Achado | null = null;
  if (rua) {
    osm = await buscarOsm(`${rua}${numero ? ", " + numero : ""}, ${bairro}, ${cidade}, ${uf}`, uf, cidade, zona, numero);
    if (!osm || osm.nivel === "rua") {
      const o2 = await buscarOsm(`${numero ? numero + " " : ""}${rua}, ${cidade}, ${uf}${cep ? ", " + cep : ""}`, uf, cidade, zona, numero);
      if (o2 && (!osm || o2.nivel === "numero")) osm = o2;
    }
  }
  // Conferência cruzada: um ponto do OSM muito longe do CEP é suspeito (rua homônima em outro bairro)
  if (osm && ptCep && metros(osm, ptCep) > 2000) osm = null;
  if (osm) return { lat: osm.lat, lng: osm.lng, fonte: osm.nivel, endereco: rotulo, bairro: bairro || null };
  if (ptCep && dentro(ptCep.lat, ptCep.lng, uf)) return { ...ptCep, fonte: "cep", endereco: rotulo || `CEP ${cep}`, bairro: bairro || null };
  if (bairro) {
    const g = await buscarOsm(`${bairro}, ${cidade}, ${uf}`, uf, cidade, null, "");
    if (g) return { lat: g.lat, lng: g.lng, fonte: "bairro", endereco: bairro, bairro };
  }
  return null;
}

// Pequeno deslocamento fixo para clientes do mesmo bairro não ficarem empilhados no mesmo ponto.
export function espalhar(id: string, lat: number, lng: number, aproximado: boolean) {
  if (!aproximado) return { lat, lng };
  let h = 0; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return { lat: lat + (((h & 255) / 255) - 0.5) * 0.006, lng: lng + ((((h >> 8) & 255) / 255) - 0.5) * 0.006 };
}
