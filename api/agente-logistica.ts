// Agente de Logística — leitura do orçamento (PDF do Conta Azul) com Claude.
// Só EXTRAI dados (materiais, serviços, pagamento). As datas são calculadas no painel (dias úteis).
const SUPABASE_URL = "https://odmuutijqikhzlgzjnwv.supabase.co";
const SUPABASE_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9kbXV1dGlqcWlraHpsZ3pqbnd2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMzNTkzNTYsImV4cCI6MjEwODkzNTM1Nn0.grjNr7wSnvDEvnVT-dzbhezNHdYsDsBLJM-ijoZ4mTE"; // chave pública (anon), a mesma do painel

type Req = { method?: string; headers: Record<string, string | string[] | undefined>; body?: unknown };
type Res = { status: (n: number) => Res; json: (o: unknown) => void; setHeader: (k: string, v: string) => void };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function usuarioAtivo(token: string): Promise<boolean> {
  if (!SUPABASE_ANON_KEY) return false;
  const h = { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` };
  const u = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: h });
  if (!u.ok) return false;
  const user = (await u.json()) as { id?: string };
  if (!user.id || !UUID.test(user.id)) return false;
  const p = await fetch(`${SUPABASE_URL}/rest/v1/usuarios?id=eq.${user.id}&select=perfil,ativo`, { headers: h });
  if (!p.ok) return false;
  const row = ((await p.json()) as { perfil?: string; ativo?: boolean }[])[0];
  return !!row && row.ativo !== false;
}

const FERRAMENTA = {
  name: "registrar_orcamento",
  description: "Registra os dados extraídos do orçamento.",
  input_schema: {
    type: "object",
    properties: {
      cliente: { type: "string", description: "Nome do cliente/condomínio" },
      materiais: { type: "array", description: "Produtos/peças a COMPRAR (dobradiças, fechaduras, portas, etc.)", items: { type: "object", properties: {
        descricao: { type: "string" }, quantidade: { type: "number" }, unidade: { type: "string" }, custo_unitario: { type: "number", description: "valor unitário do orçamento, se houver" } }, required: ["descricao", "quantidade"] } },
      servicos: { type: "array", description: "Serviços a EXECUTAR no cliente (instalação, troca, manutenção)", items: { type: "object", properties: {
        tipo: { type: "string", description: "categoria curta: dobradiça, fechadura, porta corta-fogo, manutenção, etc." }, descricao: { type: "string" }, quantidade: { type: "number" } }, required: ["tipo", "descricao", "quantidade"] } },
      pagamento: { type: "object", properties: {
        total: { type: "number" }, sinal_valor: { type: "number", description: "entrada/sinal, se houver" },
        parcelas: { type: "array", items: { type: "object", properties: { valor: { type: "number" }, dias: { type: "number", description: "dias após o fechamento" } }, required: ["valor", "dias"] } } } },
      observacoes: { type: "string", description: "qualquer condição relevante do orçamento (prazos, etapas)" },
    },
    required: ["materiais", "servicos"],
  },
};

export default async function handler(req: Req, res: Res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ erro: "método não permitido" });
  const chave = process.env.ANTHROPIC_API_KEY;
  if (!chave) return res.status(503).json({ erro: "agente_nao_configurado" });

  const auth = req.headers["authorization"];
  const token = typeof auth === "string" && auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token) return res.status(401).json({ erro: "não autenticado" });
  try { if (!(await usuarioAtivo(token))) return res.status(403).json({ erro: "sem permissão" }); }
  catch { return res.status(502).json({ erro: "falha ao validar o login" }); }

  const body = (typeof req.body === "object" && req.body ? req.body : {}) as { pdf_base64?: unknown; contexto?: unknown };
  const pdf = typeof body.pdf_base64 === "string" ? body.pdf_base64 : "";
  if (!pdf || pdf.length > 4_200_000 || !/^[A-Za-z0-9+/=]+$/.test(pdf)) return res.status(400).json({ erro: "pdf_invalido" });
  const contexto = typeof body.contexto === "string" ? body.contexto.slice(0, 500) : "";

  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": chave, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: "claude-sonnet-5-5",
        max_tokens: 4000,
        tools: [FERRAMENTA],
        tool_choice: { type: "tool", name: "registrar_orcamento" },
        messages: [{ role: "user", content: [
          { type: "document", source: { type: "base64", media_type: "application/pdf", data: pdf } },
          { type: "text", text: `Este é um orçamento de uma empresa de manutenção e instalação de portas corta-fogo. Extraia: (1) os materiais que precisam ser COMPRADOS, (2) os serviços a EXECUTAR no cliente, com quantidades exatas, e (3) as condições de pagamento. Não invente itens: use somente o que está no documento. Valores em reais como número. ${contexto ? "Contexto: " + contexto : ""}` },
        ] }],
      }),
    });
    if (!r.ok) return res.status(502).json({ erro: "falha_ia", status: r.status });
    const j = (await r.json()) as { content?: { type: string; input?: unknown }[] };
    const uso = j.content?.find((c) => c.type === "tool_use");
    if (!uso?.input) return res.status(502).json({ erro: "sem_resultado" });
    return res.status(200).json({ extracao: uso.input });
  } catch {
    return res.status(502).json({ erro: "falha_ia" });
  }
}
