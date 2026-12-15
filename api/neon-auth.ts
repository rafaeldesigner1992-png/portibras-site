// Repassa o login do portal (Neon Auth) pelo PRÓPRIO domínio do site (/neon-auth/*).
// Motivo: o Safari/iPhone bloqueia cookies de terceiros; com o login no mesmo domínio o cookie é "do site".
// Só repassa para o serviço de autenticação do portal (destino fixo, nunca escolhido pelo chamador).
const DESTINO = "https://ep-misty-band-b60nrcsj.neonauth.c-2.sa-east-1.aws.neon.tech/neondb/auth";
const ORIGENS_OK = new Set(["https://www.portibras.com.br", "https://portibras.com.br"]);

type Req = { method?: string; url?: string; headers: Record<string, string | string[] | undefined>; body?: unknown };
type Res = {
  status: (c: number) => Res; send: (b: Buffer | string) => void; end: () => void;
  setHeader: (k: string, v: string | string[]) => void;
};

const ENVIAR = ["content-type", "cookie", "authorization", "user-agent", "accept", "accept-language"];

export default async function handler(req: Req, res: Res) {
  const entrada = new URL(req.url ?? "/", "https://x");
  const caminho = (entrada.searchParams.get("__p") ?? "").replace(/^\/+/, "");
  if (caminho.includes("..")) return res.status(400).send("caminho inválido");
  entrada.searchParams.delete("__p");
  const alvo = `${DESTINO}/${caminho}${entrada.searchParams.toString() ? `?${entrada.searchParams}` : ""}`;

  const origem = typeof req.headers.origin === "string" ? req.headers.origin : "";
  const headers: Record<string, string> = {};
  for (const h of ENVIAR) { const v = req.headers[h]; if (typeof v === "string") headers[h] = v; }
  // O serviço confere a origem contra a lista de domínios confiáveis do portal.
  headers.origin = ORIGENS_OK.has(origem) ? origem : "https://www.portibras.com.br";

  let corpo: string | Uint8Array | undefined;
  if (req.method && !["GET", "HEAD"].includes(req.method)) {
    const b = req.body;
    corpo = typeof b === "string" ? b : Buffer.isBuffer(b) ? new Uint8Array(b) : b === undefined ? undefined : JSON.stringify(b);
  }

  try {
    const r = await fetch(alvo, { method: req.method, headers, body: corpo, redirect: "manual" });
    res.setHeader("Cache-Control", "no-store");
    const tipo = r.headers.get("content-type"); if (tipo) res.setHeader("Content-Type", tipo);
    const local = r.headers.get("location"); if (local) res.setHeader("Location", local);
    // O token (JWT) que o portal usa para ler o banco vem nestes cabeçalhos; sem repassá-los o login
    // "funciona" mas as consultas voltam vazias (vínculo aprovado não aparece).
    for (const h of ["set-auth-jwt", "set-auth-token"]) { const v = r.headers.get(h); if (v) res.setHeader(h, v); }
    // Cookies voltam sem "Domain", ficando presos ao domínio do site.
    const cookies = r.headers.getSetCookie().map((c) => c.replace(/;\s*Domain=[^;]*/i, ""));
    if (cookies.length) res.setHeader("Set-Cookie", cookies);
    res.status(r.status).send(Buffer.from(await r.arrayBuffer()));
  } catch {
    res.status(502).send("serviço de login indisponível");
  }
}
