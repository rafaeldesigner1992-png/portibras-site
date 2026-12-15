// API do servidor (Vercel) que liga o painel interno ao banco do portal (Neon).
// Segurança:
//  1) só aceita quem está logado no painel (token do Supabase conferido no próprio Supabase);
//  2) só deixa passar usuário com perfil "admin" na tabela `usuarios` (leitura feita com o token do usuário);
//  3) só executa ações de uma lista fixa; cada uma chama uma função ponte_* do banco;
//  4) conecta com o papel painel_bridge, que não lê nenhuma tabela e só executa essas funções.
// A senha desse papel fica apenas na variável de ambiente PORTAL_BRIDGE_DATABASE_URL (nunca no código).
import { neon } from "@neondatabase/serverless";

const SUPABASE_URL = "https://odmuutijqikhzlgzjnwv.supabase.co";
const SUPABASE_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9kbXV1dGlqcWlraHpsZ3pqbnd2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMzNTkzNTYsImV4cCI6MjEwODkzNTM1Nn0.grjNr7wSnvDEvnVT-dzbhezNHdYsDsBLJM-ijoZ4mTE";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Req = { method?: string; headers: Record<string, string | string[] | undefined>; body?: unknown };
type Res = { status: (c: number) => Res; json: (b: unknown) => void; setHeader: (k: string, v: string) => void };

function texto(v: unknown, max: number): string {
  return typeof v === "string" ? v.slice(0, max) : "";
}

type ClienteBase = { nome: string | null; cnpj: string | null; email: string | null; email_financeiro: string | null; telefone: string | null; whatsapp: string | null; telefone_financeiro: string | null };

// Lê a Base de Clientes do sistema interno com o token do próprio usuário (respeita as regras do Supabase).
async function lerBaseClientes(token: string): Promise<ClienteBase[]> {
  const r = await fetch(
    `${SUPABASE_URL}/rest/v1/clientes?select=nome,cnpj,email,email_financeiro,telefone,whatsapp,telefone_financeiro&limit=5000`,
    { headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` } },
  );
  if (!r.ok) throw new Error("base de clientes indisponível");
  return (await r.json()) as ClienteBase[];
}
const separar = (v: string | null) => (v ?? "").split(/[;,\s]+/).map((s) => s.trim()).filter(Boolean);

async function identificarAdmin(token: string): Promise<{ id: string; email: string } | null> {
  const h = { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` };
  const u = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: h });
  if (!u.ok) return null;
  const user = (await u.json()) as { id?: string; email?: string };
  if (!user.id || !UUID.test(user.id)) return null;
  const p = await fetch(`${SUPABASE_URL}/rest/v1/usuarios?id=eq.${user.id}&select=perfil,ativo`, { headers: h });
  if (!p.ok) return null;
  const rows = (await p.json()) as { perfil?: string; ativo?: boolean }[];
  const row = rows[0];
  if (!row || row.perfil !== "admin" || row.ativo === false) return null;
  return { id: user.id, email: user.email ?? user.id };
}

export default async function handler(req: Req, res: Res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ erro: "método não permitido" });

  const dbUrl = process.env.PORTAL_BRIDGE_DATABASE_URL;
  if (!dbUrl) return res.status(503).json({ erro: "ponte_nao_configurada" });

  const auth = req.headers["authorization"];
  const token = typeof auth === "string" && auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token) return res.status(401).json({ erro: "não autenticado" });

  let admin: { id: string; email: string } | null = null;
  try {
    admin = await identificarAdmin(token);
  } catch {
    return res.status(502).json({ erro: "falha ao validar o login" });
  }
  if (!admin) return res.status(403).json({ erro: "sem permissão" });

  const body = (typeof req.body === "object" && req.body ? req.body : {}) as Record<string, unknown>;
  const acao = texto(body.acao, 40);
  const sql = neon(dbUrl);
  const por = `painel:${admin.email}`;

  try {
    switch (acao) {
      case "resumo":
        return res.status(200).json({ dados: (await sql`select public.ponte_resumo() as r`)[0]?.r });
      case "vinculos":
        return res.status(200).json({ dados: await sql`select * from public.ponte_listar_vinculos()` });
      case "decidir": {
        const id = texto(body.id, 40);
        if (!UUID.test(id) || typeof body.aprovar !== "boolean") return res.status(400).json({ erro: "dados inválidos" });
        await sql`select public.ponte_decidir_vinculo(${id}::uuid, ${body.aprovar}::boolean, ${por})`;
        return res.status(200).json({ ok: true });
      }
      case "revogar": {
        const id = texto(body.id, 40);
        if (!UUID.test(id)) return res.status(400).json({ erro: "dados inválidos" });
        await sql`select public.ponte_revogar_vinculo(${id}::uuid, ${por})`;
        return res.status(200).json({ ok: true });
      }
      case "clientes":
        return res.status(200).json({ dados: await sql`select * from public.ponte_clientes()` });
      case "atividade":
        return res.status(200).json({ dados: await sql`select * from public.ponte_atividade(150)` });
      case "conversas":
        return res.status(200).json({ dados: await sql`select * from public.ponte_conversas(100)` });
      case "sincronizar": {
        const base = await lerBaseClientes(token);
        const itens = base.map((c) => ({
          cnpj: c.cnpj ?? "",
          nome: c.nome ?? "",
          emails: [...separar(c.email), ...separar(c.email_financeiro)].slice(0, 10),
          telefones: [c.telefone, c.whatsapp, c.telefone_financeiro].filter(Boolean),
        }));
        const out = await sql`select public.ponte_sincronizar_clientes(${JSON.stringify(itens)}::jsonb) as r`;
        return res.status(200).json({ dados: { ...(out[0]?.r as object), total_base: base.length } });
      }
      case "salvar_cliente": {
        const cnpj = texto(body.cnpj, 30);
        const nome = texto(body.nome, 200);
        const emails = Array.isArray(body.emails) ? body.emails.slice(0, 20).map((e) => texto(e, 200)).filter(Boolean) : [];
        await sql`select public.ponte_salvar_cliente(${cnpj}, ${nome}, ${emails}::text[])`;
        return res.status(200).json({ ok: true });
      }
      default:
        return res.status(400).json({ erro: "ação desconhecida" });
    }
  } catch (e) {
    // Mensagens de validação do banco (CNPJ inválido, nome obrigatório) são seguras para mostrar.
    const msg = e instanceof Error ? e.message : "";
    if (/CNPJ inválido|Nome obrigatório/.test(msg)) return res.status(400).json({ erro: msg.includes("CNPJ") ? "CNPJ inválido" : "Nome obrigatório" });
    console.error("portal-admin", acao, msg);
    return res.status(500).json({ erro: "falha ao consultar o portal" });
  }
}
