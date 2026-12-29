// Edge Function: detalhe-venda-conta-azul
// Puxa TUDO de uma venda/orçamento do Conta Azul (itens, valores, prazo, pagamento) e grava em crm_orcamentos_enviados.detalhe
// Invoke: POST /functions/v1/detalhe-venda-conta-azul  { "venda_id": "uuid", "orcamento_row_id": "uuid" }

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const CONTA_AZUL_BASE = "https://api-v2.contaazul.com";
const TOKEN_URL = "https://api-v2.contaazul.com/oauth/token";
const CLIENT_ID = Deno.env.get("CONTA_AZUL_CLIENT_ID")!;
const CLIENT_SECRET = Deno.env.get("CONTA_AZUL_CLIENT_SECRET")!;

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
);

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// ─── OAuth2: busca/renova access token ──────────────────────────────────────
async function getAccessToken(): Promise<string> {
  const { data: cfg } = await supabase
    .from("configuracoes")
    .select("valor")
    .eq("chave", "ca_access_token")
    .single();

  const { data: cfgExpiry } = await supabase
    .from("configuracoes")
    .select("valor")
    .eq("chave", "ca_token_expires_at")
    .single();

  const expiresAt = cfgExpiry?.valor ? new Date(cfgExpiry.valor) : null;
  const agora = new Date();

  if (cfg?.valor && expiresAt && expiresAt > new Date(agora.getTime() + 5 * 60 * 1000)) {
    return cfg.valor;
  }

  const { data: cfgRefresh } = await supabase
    .from("configuracoes")
    .select("valor")
    .eq("chave", "ca_refresh_token")
    .single();

  if (cfgRefresh?.valor) {
    const basicAuth = btoa(`${CLIENT_ID}:${CLIENT_SECRET}`);
    const res = await fetch(TOKEN_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "Authorization": `Basic ${basicAuth}`,
      },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: cfgRefresh.valor,
      }),
    });

    if (res.ok) {
      const token = await res.json();
      const expiresAtNew = new Date(Date.now() + token.expires_in * 1000).toISOString();
      await supabase.from("configuracoes").upsert([
        { chave: "ca_access_token", valor: token.access_token },
        { chave: "ca_token_expires_at", valor: expiresAtNew },
        ...(token.refresh_token ? [{ chave: "ca_refresh_token", valor: token.refresh_token }] : []),
      ], { onConflict: "chave" });
      return token.access_token;
    }
  }

  throw new Error("Conta Azul não autorizado. Acesse /painel/auth/conta-azul para autorizar.");
}

const J = { ...corsHeaders, "Content-Type": "application/json" };

async function ca(path: string, token: string) {
  const res = await fetch(`${CONTA_AZUL_BASE}${path}`, { headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" } });
  const txt = await res.text();
  let json: any = null;
  try { json = JSON.parse(txt); } catch { /* não-JSON */ }
  return { ok: res.ok, status: res.status, json, txt };
}

const num = (v: any) => { const n = Number(v); return Number.isFinite(n) ? n : null; };
const lista = (d: any): any[] => Array.isArray(d) ? d : (d?.itens ?? d?.items ?? d?.content ?? d?.data ?? []);

// Normaliza tolerando variações de nomes de campo (a API usa português; guardamos o bruto também)
function normalizar(venda: any, itensRaw: any[]) {
  const v = venda?.venda ?? venda ?? {};
  const itens = itensRaw.map((it: any) => {
    const q = num(it.quantidade ?? it.qtd ?? it.quantity) ?? 1;
    const vu = num(it.valor_unitario ?? it.valor ?? it.preco ?? it.preco_unitario ?? it.valor_venda ?? it.unit_value);
    const tot = num(it.total ?? it.valor_total ?? it.subtotal) ?? (vu != null ? q * vu : null);
    return {
      nome: it.nome ?? it.descricao ?? it.produto?.nome ?? it.servico?.nome ?? it.item?.nome ?? it.name ?? "Item",
      descricao: it.descricao_complementar ?? it.observacao ?? null,
      quantidade: q,
      unidade: it.unidade ?? it.unidade_medida?.sigla ?? it.unidade_medida ?? "un",
      valor_unitario: vu ?? (tot != null && q ? tot / q : null),
      valor_total: tot,
      tipo: it.tipo ?? it.tipo_item ?? null,
    };
  });
  const cond = v.condicao_pagamento ?? v.pagamento ?? venda?.condicao_pagamento ?? venda?.pagamento ?? {};
  const parcelasRaw = cond.parcelas ?? v.parcelas ?? venda?.parcelas ?? [];
  const parcelas = (Array.isArray(parcelasRaw) ? parcelasRaw : []).map((p: any, i: number) => ({
    numero: p.numero_parcela ?? p.numero ?? i + 1,
    vencimento: p.data_vencimento ?? p.vencimento ?? p.data ?? null,
    valor: num(p.valor ?? p.valor_parcela ?? p.total),
    descricao: p.descricao ?? null,
  }));
  const formaPag = cond.tipo_pagamento ?? cond.forma_pagamento ?? v.forma_pagamento ?? v.tipo_pagamento ?? cond.descricao ?? cond.nome ?? null;
  const ultima = parcelas.map(p => p.vencimento).filter(Boolean).sort().pop() ?? null;
  return {
    numero: v.numero ?? null,
    situacao: v.situacao ?? v.status ?? null,
    total: num(v.total ?? v.valor_total ?? venda?.composicao_valor?.valor_liquido ?? venda?.total),
    data_emissao: v.data ?? v.data_emissao ?? null,
    validade: v.data_validade ?? v.validade ?? v.expiration_date ?? null,
    prazo_entrega: v.prazo_entrega ?? v.data_entrega ?? v.previsao_entrega ?? null,
    observacao: v.observacoes ?? v.observacao ?? v.notes ?? venda?.observacoes ?? null,
    pagamento: { forma: typeof formaPag === "object" ? JSON.stringify(formaPag) : formaPag, condicao: cond.descricao ?? cond.nome ?? cond.condicao ?? null, parcelas, ultimo_vencimento: ultima },
    itens,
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
  { const _b = await _exigir(req, "gestao"); if (_b) return _b; }
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const body = await req.json().catch(() => ({}));
    const vendaId: string = String(body.venda_id ?? "").trim();
    const rowId: string | null = body.orcamento_row_id ?? null;
    if (!vendaId) return new Response(JSON.stringify({ ok: false, error: "Informe venda_id" }), { status: 400, headers: J });

    const token = await getAccessToken();
    const [v, it] = await Promise.all([ca(`/v1/venda/${vendaId}`, token), ca(`/v1/venda/${vendaId}/itens`, token)]);
    if (!v.ok && !it.ok) {
      return new Response(JSON.stringify({ ok: false, error: `Conta Azul respondeu ${v.status} (venda) e ${it.status} (itens): ${(v.txt || it.txt).slice(0, 300)}` }), { status: 502, headers: J });
    }
    const detalhe = { ...normalizar(v.json, lista(it.json)), bruto: { venda: v.json, itens: it.json }, status_http: { venda: v.status, itens: it.status } };

    if (rowId) {
      await supabase.from("crm_orcamentos_enviados").update({ detalhe, detalhe_em: new Date().toISOString() }).eq("id", rowId);
    }
    return new Response(JSON.stringify({ ok: true, detalhe }), { headers: J });
  } catch (err: any) {
    console.error(err);
    return new Response(JSON.stringify({ ok: false, error: err.message }), { status: 500, headers: J });
  }
});
