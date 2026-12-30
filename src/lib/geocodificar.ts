// Localiza o cliente no mapa. Ordem: 1) endereço oficial do CNPJ (BrasilAPI/Receita), 2) endereço do cadastro, 3) bairro (aproximado).
// Cada ponto é conferido: o bairro/zona que o OpenStreetMap devolve precisa bater com o esperado, senão o resultado é descartado.
// Roda no navegador, uma vez por cliente, e grava o resultado. Nominatim: no máximo 1 consulta por segundo.
import { localizar, type Zona } from "@/lib/zonas";

export type Geo = { lat: number; lng: number; fonte: "cnpj" | "endereco" | "bairro"; endereco: string; bairro: string | null };
type Ent = { cnpj?: string | null; cep?: string | null; endereco?: string | null; bairro?: string | null; cidade?: string | null; uf?: string | null };
type Cnpj = { logradouro: string; numero: string; bairro: string; municipio: string; uf: string; cep: string };

const RJ = { latMin: -23.45, latMax: -20.7, lngMin: -44.95, lngMax: -40.9 };
const BR = { latMin: -34, latMax: 6, lngMin: -74, lngMax: -34 };
const dentro = (lat: number, lng: number, uf: string) => {
  const b = uf === "RJ" ? RJ : BR;
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= b.latMin && lat <= b.latMax && lng >= b.lngMin && lng <= b.lngMax;
};
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));
let ultimaNominatim = 0, ultimaCnpj = 0;

export async function consultarCnpj(cnpj: string): Promise<Cnpj | null> {
  const d = cnpj.replace(/\D/g, "");
  if (d.length !== 14) return null;
  for (let tent = 0; tent < 2; tent++) {
    const falta = 500 - (Date.now() - ultimaCnpj);
    if (falta > 0) await esperar(falta);
    ultimaCnpj = Date.now();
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

type Cand = { lat: string; lon: string; address?: Record<string, string> };

// Busca no OpenStreetMap e escolhe o primeiro resultado cujo bairro/zona bate com o esperado.
async function buscar(q: string, uf: string, cidade: string, zonaEsperada: Zona | null): Promise<{ lat: number; lng: number } | null> {
  const falta = 1100 - (Date.now() - ultimaNominatim);
  if (falta > 0) await esperar(falta);
  ultimaNominatim = Date.now();
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&addressdetails=1&countrycodes=br&q=${encodeURIComponent(q)}`, { headers: { "Accept-Language": "pt-BR" } });
    if (!r.ok) return null;
    const lista = (await r.json()) as Cand[];
    for (const c of lista) {
      const lat = Number(c.lat), lng = Number(c.lon);
      if (!dentro(lat, lng, uf)) continue;
      if (!zonaEsperada || zonaEsperada === "Sem localização") return { lat, lng };
      const a = c.address ?? {};
      const bairros = [a.suburb, a.neighbourhood, a.city_district, a.quarter, a.borough].filter(Boolean) as string[];
      const cidadeOk = !a.city && !a.town && !a.municipality ? true : [a.city, a.town, a.municipality].some((x) => x && x.toLowerCase().includes(cidade.toLowerCase().slice(0, 6)));
      if (!cidadeOk) continue;
      if (bairros.length === 0) return { lat, lng };
      if (bairros.some((b) => localizar({ bairro: b, cidade, uf }).zona === zonaEsperada)) return { lat, lng };
    }
    return null;
  } catch { return null; }
}

// Tira complemento do endereço (sala, bloco, andar) para o buscador achar a rua.
const limpa = (s: string) => s.replace(/\b(sala|sl|bloco|bl|apto?|apartamento|andar|loja|lj|cj|conjunto)\b.*$/i, "").replace(/\s+/g, " ").trim();

export async function geocodificar(c: Ent): Promise<Geo | null> {
  const ufC = (c.uf || "RJ").toUpperCase();
  const cidadeC = c.cidade || "Rio de Janeiro";
  const cn = c.cnpj ? await consultarCnpj(c.cnpj) : null;
  if (cn) {
    const uf = (cn.uf || ufC).toUpperCase(); const cidade = cn.municipio || cidadeC;
    const zona = localizar({ bairro: cn.bairro, cidade, uf }).zona;
    const tentativas = [
      `${cn.logradouro}${cn.numero ? ", " + cn.numero : ""}, ${cn.bairro}, ${cidade}, ${uf}`,
      `${cn.logradouro}, ${cn.bairro}, ${cidade}, ${uf}`,
    ];
    for (const q of tentativas) {
      const g = await buscar(q, uf, cidade, zona);
      if (g) return { ...g, fonte: "cnpj", endereco: `${cn.logradouro}${cn.numero ? ", " + cn.numero : ""} · ${cn.bairro} · ${cidade}/${uf}`, bairro: cn.bairro || null };
    }
  }
  if (c.endereco) {
    const zona = localizar({ bairro: c.bairro, cidade: cidadeC, uf: ufC }).zona;
    const g = await buscar(`${limpa(c.endereco)}, ${c.bairro ?? ""}, ${cidadeC}, ${ufC}`, ufC, cidadeC, zona);
    if (g) return { ...g, fonte: "endereco", endereco: limpa(c.endereco), bairro: c.bairro ?? null };
  }
  const bairro = cn?.bairro || c.bairro;
  if (bairro) {
    const cidade = cn?.municipio || cidadeC; const uf = (cn?.uf || ufC).toUpperCase();
    const g = await buscar(`${bairro}, ${cidade}, ${uf}`, uf, cidade, null);
    if (g) return { ...g, fonte: "bairro", endereco: bairro, bairro };
  }
  return null;
}

// Pequeno deslocamento fixo para clientes do mesmo bairro não ficarem empilhados no mesmo ponto.
export function espalhar(id: string, lat: number, lng: number, aproximado: boolean) {
  if (!aproximado) return { lat, lng };
  let h = 0; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return { lat: lat + (((h & 255) / 255) - 0.5) * 0.006, lng: lng + ((((h >> 8) & 255) / 255) - 0.5) * 0.006 };
}
