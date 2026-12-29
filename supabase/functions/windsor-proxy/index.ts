/**
 * windsor-proxy — Edge Function
 * Proxy seguro para a Windsor.ai API.
 * Busca dados de marketing (Google Ads, etc.) usando a API key do Windsor.
 *
 * POST /functions/v1/windsor-proxy
 * Body: {
 *   connector: "google_ads",
 *   fields: string[],
 *   date_from: "YYYY-MM-DD",
 *   date_to: "YYYY-MM-DD",
 *   account_id?: string   // opcional, usa o padrão se não informado
 * }
 */

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const WINDSOR_API = "https://connectors.windsor.ai/api/v1/data";
const WINDSOR_KEY = Deno.env.get("WINDSOR_API_KEY") ?? "";
const GOOGLE_ADS_ACCOUNT = "569-519-6221";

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

serve(async (req) => {
  { const _b = await _exigir(req, "gestao"); if (_b) return _b; }
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405, headers: { ...CORS, "Content-Type": "application/json" },
    });
  }

  if (!WINDSOR_KEY) {
    return new Response(JSON.stringify({ error: "WINDSOR_API_KEY not configured" }), {
      status: 500, headers: { ...CORS, "Content-Type": "application/json" },
    });
  }

  try {
    const body = await req.json();
    const {
      connector = "google_ads",
      fields = ["campaign", "date", "impressions", "clicks", "spend", "conversions", "ctr", "cpc"],
      date_from,
      date_to,
      account_id,
    } = body;

    if (!date_from || !date_to) {
      return new Response(JSON.stringify({ error: "date_from and date_to are required" }), {
        status: 400, headers: { ...CORS, "Content-Type": "application/json" },
      });
    }

    // Build Windsor.ai query params
    const params = new URLSearchParams({
      api_key: WINDSOR_KEY,
      connector,
      date_from,
      date_to,
      fields: fields.join(","),
    });

    // Add account filter for Google Ads
    if (connector === "google_ads") {
      params.set("account_id", account_id ?? GOOGLE_ADS_ACCOUNT);
    }

    const url = `${WINDSOR_API}?${params.toString()}`;
    const res = await fetch(url);

    if (!res.ok) {
      const errText = await res.text();
      console.error("Windsor API error:", res.status, errText);
      return new Response(JSON.stringify({ error: `Windsor API error: ${res.status}`, detail: errText }), {
        status: res.status, headers: { ...CORS, "Content-Type": "application/json" },
      });
    }

    const json = await res.json();

    // Windsor returns { data: [...], meta: {...} } or just an array
    const data = Array.isArray(json) ? json : (json.data ?? json.results ?? json);

    // Normalize numeric fields
    const normalized = (Array.isArray(data) ? data : []).map((row: Record<string, unknown>) => ({
      date: row.date ?? row.Date ?? null,
      campaign: row.campaign ?? row.campaign_name ?? row.Campaign ?? "",
      impressions: Number(row.impressions ?? 0),
      clicks: Number(row.clicks ?? 0),
      spend: Number(row.spend ?? row.cost ?? 0),
      conversions: Number(row.conversions ?? 0),
      ctr: Number(row.ctr ?? 0),
      cpc: row.cpc != null ? Number(row.cpc) : null,
      cpa: row.cpa != null ? Number(row.cpa) : null,
    }));

    return new Response(JSON.stringify({ data: normalized, total: normalized.length }), {
      headers: { ...CORS, "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("windsor-proxy error:", err);
    return new Response(JSON.stringify({ error: "Internal error", detail: String(err) }), {
      status: 500, headers: { ...CORS, "Content-Type": "application/json" },
    });
  }
});
