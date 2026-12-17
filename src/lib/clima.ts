import { useEffect, useState } from "react";

export type Clima = { local: string; agora: number; min: number; max: number; chuva: number; emoji: string; texto: string };

// Código WMO (Open-Meteo) → ícone e descrição
function descrever(c: number): { emoji: string; texto: string } {
  if (c === 0) return { emoji: "☀️", texto: "Céu limpo" };
  if (c <= 2) return { emoji: "⛅", texto: "Parcialmente nublado" };
  if (c === 3) return { emoji: "☁️", texto: "Nublado" };
  if (c === 45 || c === 48) return { emoji: "🌫️", texto: "Neblina" };
  if (c >= 51 && c <= 57) return { emoji: "🌦️", texto: "Garoa" };
  if (c >= 61 && c <= 67) return { emoji: "🌧️", texto: "Chuva" };
  if (c >= 71 && c <= 77) return { emoji: "❄️", texto: "Neve" };
  if (c >= 80 && c <= 82) return { emoji: "🌧️", texto: "Pancadas de chuva" };
  if (c >= 95) return { emoji: "⛈️", texto: "Tempestade" };
  return { emoji: "🌡️", texto: "Tempo variável" };
}

const RIO = { lat: -22.91, lon: -43.17, nome: "Rio de Janeiro" };
const CHAVE_GEO = "portibras_geo";
const CHAVE_CLIMA = "portibras_clima";

type Geo = { lat: number; lon: number; nome: string; fallback?: boolean };

function posicao(): Promise<Geo> {
  try {
    const salvo = JSON.parse(localStorage.getItem(CHAVE_GEO) ?? "null") as (Geo & { t: number }) | null;
    if (salvo && Date.now() - salvo.t < 6 * 3600 * 1000) return Promise.resolve(salvo);
  } catch { /* sem cache */ }
  return new Promise(resolve => {
    const usar = (g: Geo) => { try { localStorage.setItem(CHAVE_GEO, JSON.stringify({ ...g, t: Date.now() })); } catch { /* ignore */ } resolve(g); };
    if (!("geolocation" in navigator)) return usar({ ...RIO, fallback: true });
    navigator.geolocation.getCurrentPosition(
      async p => {
        // arredonda para ~1 km: o local exato nunca sai do navegador
        const lat = Math.round(p.coords.latitude * 100) / 100, lon = Math.round(p.coords.longitude * 100) / 100;
        let nome = "Sua região";
        try {
          const r = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=pt`);
          const j = await r.json() as { city?: string; locality?: string };
          nome = j.city || j.locality || nome;
        } catch { /* mantém o nome genérico */ }
        usar({ lat, lon, nome });
      },
      () => usar({ ...RIO, fallback: true }),
      { timeout: 8000, maximumAge: 3600 * 1000 },
    );
  });
}

/** Previsão de hoje para onde o usuário está (Open-Meteo, sem chave). Sem permissão de localização, usa o Rio de Janeiro. */
export function useClimaHoje() {
  const [clima, setClima] = useState<Clima | null>(null);
  useEffect(() => {
    let vivo = true;
    const carregar = async () => {
      try {
        const c = JSON.parse(sessionStorage.getItem(CHAVE_CLIMA) ?? "null") as { t: number; v: Clima } | null;
        if (c && Date.now() - c.t < 30 * 60 * 1000) { if (vivo) setClima(c.v); return; }
      } catch { /* sem cache */ }
      try {
        const g = await posicao();
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${g.lat}&longitude=${g.lon}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=1`;
        const j = await (await fetch(url)).json() as {
          current: { temperature_2m: number; weather_code: number };
          daily: { temperature_2m_max: number[]; temperature_2m_min: number[]; precipitation_probability_max: number[] };
        };
        const d = descrever(j.current.weather_code);
        const v: Clima = {
          local: g.nome, agora: Math.round(j.current.temperature_2m), min: Math.round(j.daily.temperature_2m_min[0]),
          max: Math.round(j.daily.temperature_2m_max[0]), chuva: Math.round(j.daily.precipitation_probability_max[0] ?? 0), ...d,
        };
        try { sessionStorage.setItem(CHAVE_CLIMA, JSON.stringify({ t: Date.now(), v })); } catch { /* ignore */ }
        if (vivo) setClima(v);
      } catch { /* sem previsão: o item some */ }
    };
    void carregar();
    const t = setInterval(() => { void carregar(); }, 30 * 60 * 1000);
    return () => { vivo = false; clearInterval(t); };
  }, []);
  return clima;
}

/** Dias que faltam para acabar o ano (0 = hoje é 31/12) */
export function diasParaFimDoAno(hoje = new Date()) {
  const h = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  const fim = new Date(hoje.getFullYear(), 11, 31);
  return Math.round((fim.getTime() - h.getTime()) / 86400000);
}
