import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// Geocodifica um endereço via Nominatim (OpenStreetMap) → [lon, lat]
async function geocodificar(endereco: string): Promise<[number, number] | null> {
  const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(endereco)}&format=json&limit=1&countrycodes=br`;
  const res = await fetch(url, {
    headers: { "User-Agent": "Portibras-Gestao/1.0 (contato@portibras.com.br)" },
  });
  if (!res.ok) return null;
  const data = await res.json();
  if (!data || data.length === 0) return null;
  return [parseFloat(data[0].lon), parseFloat(data[0].lat)];
}

// Calcula rota entre dois pontos via OSRM (Open Source Routing Machine)
async function calcularRota(
  origem: [number, number],
  destino: [number, number]
): Promise<{ distancia_km: number; duracao_min: number } | null> {
  const [oLon, oLat] = origem;
  const [dLon, dLat] = destino;
  const url = `https://router.project-osrm.org/route/v1/driving/${oLon},${oLat};${dLon},${dLat}?overview=false`;
  const res = await fetch(url, {
    headers: { "User-Agent": "Portibras-Gestao/1.0" },
  });
  if (!res.ok) return null;
  const data = await res.json();
  if (data.code !== "Ok" || !data.routes?.length) return null;
  const rota = data.routes[0];
  return {
    distancia_km: Math.round((rota.distance / 1000) * 10) / 10, // metros → km (1 casa decimal)
    duracao_min: Math.round(rota.duration / 60),                  // segundos → minutos
  };
}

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
  { const _b = await _exigir(req, "logado"); if (_b) return _b; }
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const { origem, destino } = await req.json() as { origem: string; destino: string };

    if (!origem || !destino) {
      return new Response(
        JSON.stringify({ error: "origem e destino são obrigatórios" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Geocodifica os dois endereços em paralelo
    const [coordOrigem, coordDestino] = await Promise.all([
      geocodificar(origem),
      geocodificar(destino),
    ]);

    if (!coordOrigem) {
      return new Response(
        JSON.stringify({ error: `Não foi possível encontrar o endereço de origem: "${origem}"` }),
        { status: 422, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    if (!coordDestino) {
      return new Response(
        JSON.stringify({ error: `Não foi possível encontrar o endereço de destino: "${destino}"` }),
        { status: 422, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const rota = await calcularRota(coordOrigem, coordDestino);
    if (!rota) {
      return new Response(
        JSON.stringify({ error: "Não foi possível calcular a rota entre os endereços" }),
        { status: 422, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // ida e volta
    return new Response(
      JSON.stringify({
        distancia_km: rota.distancia_km,
        distancia_ida_volta_km: Math.round(rota.distancia_km * 2 * 10) / 10,
        duracao_min: rota.duracao_min,
        origem_encontrada: `${coordOrigem[1].toFixed(5)}, ${coordOrigem[0].toFixed(5)}`,
        destino_encontrado: `${coordDestino[1].toFixed(5)}, ${coordDestino[0].toFixed(5)}`,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (err) {
    return new Response(
      JSON.stringify({ error: String(err) }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
