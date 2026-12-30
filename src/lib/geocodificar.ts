// Localiza o cliente no mapa a partir do CEP/endereço. Roda no navegador, uma vez por cliente, e grava o resultado.
// Fontes gratuitas: BrasilAPI (CEP) e Nominatim/OpenStreetMap (endereço, no máximo 1 consulta por segundo).
export type Geo = { lat: number; lng: number; fonte: "cep" | "endereco" | "bairro" };
type Ent = { cep?: string | null; endereco?: string | null; bairro?: string | null; cidade?: string | null; uf?: string | null };

const RJ = { latMin: -23.45, latMax: -20.7, lngMin: -44.95, lngMax: -40.9 };
const BR = { latMin: -34, latMax: 6, lngMin: -74, lngMax: -34 };
const dentro = (lat: number, lng: number, uf: string) => {
  const b = uf === "RJ" ? RJ : BR;
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= b.latMin && lat <= b.latMax && lng >= b.lngMin && lng <= b.lngMax;
};
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));
let ultimaNominatim = 0;

async function porCep(cep: string, uf: string): Promise<Geo | null> {
  const d = cep.replace(/\D/g, "");
  if (d.length !== 8) return null;
  try {
    const r = await fetch(`https://brasilapi.com.br/api/cep/v2/${d}`);
    if (!r.ok) return null;
    const j = await r.json();
    const c = j?.location?.coordinates;
    const lat = Number(c?.latitude), lng = Number(c?.longitude);
    return dentro(lat, lng, uf) ? { lat, lng, fonte: "cep" } : null;
  } catch { return null; }
}

async function nominatim(q: string, uf: string): Promise<{ lat: number; lng: number } | null> {
  const falta = 1100 - (Date.now() - ultimaNominatim);
  if (falta > 0) await esperar(falta);
  ultimaNominatim = Date.now();
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=br&q=${encodeURIComponent(q)}`, { headers: { "Accept-Language": "pt-BR" } });
    if (!r.ok) return null;
    const j = await r.json();
    const lat = Number(j?.[0]?.lat), lng = Number(j?.[0]?.lon);
    return dentro(lat, lng, uf) ? { lat, lng } : null;
  } catch { return null; }
}

// Tira complemento do endereço (sala, bloco, andar) para o buscador achar a rua.
const limpa = (s: string) => s.replace(/\b(sala|sl|bloco|bl|apto?|apartamento|andar|loja|lj|cj|conjunto)\b.*$/i, "").replace(/\s+/g, " ").trim();

export async function geocodificar(c: Ent): Promise<Geo | null> {
  const uf = (c.uf || "RJ").toUpperCase();
  const cidade = c.cidade || "Rio de Janeiro";
  if (c.cep) { const g = await porCep(c.cep, uf); if (g) return g; }
  if (c.endereco) {
    const e = await nominatim(`${limpa(c.endereco)}, ${c.bairro ?? ""}, ${cidade}, ${uf}`, uf);
    if (e) return { ...e, fonte: "endereco" };
  }
  if (c.bairro) {
    const b = await nominatim(`${c.bairro}, ${cidade}, ${uf}`, uf);
    if (b) return { ...b, fonte: "bairro" };
  }
  return null;
}

// Pequeno deslocamento fixo para clientes do mesmo bairro não ficarem empilhados no mesmo ponto.
export function espalhar(id: string, lat: number, lng: number, aproximado: boolean) {
  if (!aproximado) return { lat, lng };
  let h = 0; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return { lat: lat + (((h & 255) / 255) - 0.5) * 0.006, lng: lng + ((((h >> 8) & 255) / 255) - 0.5) * 0.006 };
}
