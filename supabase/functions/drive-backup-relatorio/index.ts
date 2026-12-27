/**
 * drive-backup-relatorio — Edge Function
 * Dois usos (sempre por usuário logado):
 *  1) { "relatorio_id": "<uuid>" } → copia o relatório (DTE/DTS) arquivado em public.relatorios_campo para o Google Drive:
 *       <pasta raiz>/<pasta do cliente>/DTE  (ou DTS)/<nome do arquivo>.pdf
 *     Confere o SHA-256 do arquivo guardado antes de enviar e baixa a cópia do Drive depois para conferir que é idêntica.
 *     Nunca apaga nem sobrescreve nada no Drive.
 *  2) { "cliente_id": "<uuid>" } → localiza (pelo CNPJ) ou cria a pasta do cliente na pasta raiz e grava em clientes.drive_pasta_id.
 *     O resultado (ou o motivo da falha) fica em clientes.drive_pasta_erro para o card do cliente mostrar.
 * Segredos: DRIVE_ROOT_FOLDER_ID e (GOOGLE_DRIVE_CLIENT_ID + GOOGLE_DRIVE_CLIENT_SECRET + GOOGLE_DRIVE_REFRESH_TOKEN)
 *           ou GOOGLE_SERVICE_ACCOUNT_JSON (só funciona em Drive compartilhado).
 */
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const b64url = (s: string | Uint8Array) => (typeof s === "string" ? btoa(s) : btoa(String.fromCharCode(...s))).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
const digitos = (s: string) => s.replace(/\D/g, "");

async function tokenGoogle(): Promise<string> {
  const rt = Deno.env.get("GOOGLE_DRIVE_REFRESH_TOKEN");
  if (rt) {
    const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: Deno.env.get("GOOGLE_DRIVE_CLIENT_ID")!, client_secret: Deno.env.get("GOOGLE_DRIVE_CLIENT_SECRET")!, refresh_token: rt, grant_type: "refresh_token" }) });
    const d = await r.json(); if (!d.access_token) throw new Error(`OAuth Google: ${d.error_description ?? d.error ?? r.status}`); return d.access_token;
  }
  const raw = Deno.env.get("GOOGLE_SERVICE_ACCOUNT_JSON");
  if (!raw) throw new Error("Nenhuma credencial do Google configurada (GOOGLE_SERVICE_ACCOUNT_JSON ou GOOGLE_DRIVE_REFRESH_TOKEN)");
  const sa = JSON.parse(raw); const now = Math.floor(Date.now() / 1000);
  const entrada = `${b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${b64url(JSON.stringify({ iss: sa.client_email, scope: "https://www.googleapis.com/auth/drive", aud: "https://oauth2.googleapis.com/token", exp: now + 3600, iat: now }))}`;
  const pem = String(sa.private_key).replace(/\\n/g, "\n").replace(/-----(BEGIN|END) PRIVATE KEY-----/g, "").replace(/\s/g, "");
  const chave = await crypto.subtle.importKey("pkcs8", Uint8Array.from(atob(pem), c => c.charCodeAt(0)), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const ass = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", chave, new TextEncoder().encode(entrada)));
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${entrada}.${b64url(ass)}` }) });
  const d = await r.json(); if (!d.access_token) throw new Error(`Conta de serviço: ${d.error_description ?? d.error ?? r.status}`); return d.access_token;
}

const API = "https://www.googleapis.com/drive/v3";
const FLAGS = "supportsAllDrives=true&includeItemsFromAllDrives=true";
type Pasta = { id: string; name: string };
type Cli = { id: string; nome: string | null; cnpj: string | null; drive_pasta_id: string | null };

class DriveApi {
  constructor(private tk: string) {}
  private get H() { return { Authorization: `Bearer ${this.tk}` }; }
  async get(path: string) { const r = await fetch(`${API}${path}`, { headers: this.H }); if (!r.ok) throw new Error(`Drive ${r.status}: ${(await r.text()).slice(0, 200)}`); return r.json(); }
  async listar(q: string) { return (await this.get(`/files?q=${encodeURIComponent(q)}&fields=files(id,name,appProperties)&pageSize=1000&${FLAGS}`)).files as (Pasta & { appProperties?: Record<string, string> })[]; }
  async criarPasta(nome: string, pai: string) {
    const r = await fetch(`${API}/files?supportsAllDrives=true&fields=id`, { method: "POST", headers: { ...this.H, "Content-Type": "application/json" }, body: JSON.stringify({ name: nome, mimeType: "application/vnd.google-apps.folder", parents: [pai] }) });
    if (!r.ok) throw new Error(`Drive ao criar pasta ${r.status}: ${(await r.text()).slice(0, 200)}`); return (await r.json()).id as string;
  }
  async enviar(meta: Record<string, unknown>, bytes: Uint8Array) {
    const f = `pb${crypto.randomUUID()}`; const enc = new TextEncoder();
    const corpo = new Uint8Array([...enc.encode(`--${f}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${f}\r\nContent-Type: application/pdf\r\n\r\n`), ...bytes, ...enc.encode(`\r\n--${f}--`)]);
    return await fetch(`https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id`, { method: "POST", headers: { ...this.H, "Content-Type": `multipart/related; boundary=${f}` }, body: corpo });
  }
  async baixar(id: string) { return await fetch(`${API}/files/${id}?alt=media&supportsAllDrives=true`, { headers: this.H }); }
}

// Pasta do cliente: a vinculada; senão a que tem o CNPJ (14 dígitos) no nome; senão cria "CNPJ - NOME". Nome NUNCA é usado para achar (nomes repetem).
async function pastaDoCliente(drive: DriveApi, raiz: string, cl: Cli): Promise<{ id: string; criada: boolean }> {
  if (cl.drive_pasta_id) {
    try { const f = await drive.get(`/files/${cl.drive_pasta_id}?fields=id,mimeType,trashed&${FLAGS}`); if (f.trashed || f.mimeType !== "application/vnd.google-apps.folder") throw new Error("pasta na lixeira ou inválida"); }
    catch (e) { throw new Error(`A pasta vinculada ao cliente não está acessível (${(e as Error).message}). Vincule outra pasta no card do cliente.`); }
    return { id: cl.drive_pasta_id, criada: false };
  }
  const cnpj = digitos(cl.cnpj ?? "");
  if (cnpj.length !== 14) throw new Error("Cliente sem CNPJ válido no cadastro. Cadastre o CNPJ (14 dígitos) ou vincule uma pasta do Drive no card do cliente.");
  const pastas = await drive.listar(`'${raiz}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`);
  const achadas = pastas.filter(p => digitos(p.name).includes(cnpj));
  if (achadas.length > 1) throw new Error("Há mais de uma pasta com este CNPJ na pasta raiz do Drive. Vincule a correta no card do cliente.");
  if (achadas[0]) return { id: achadas[0].id, criada: false };
  return { id: await drive.criarPasta(`${cnpj} - ${(cl.nome ?? "").trim()}`.slice(0, 180), raiz), criada: true };
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  let relId = ""; let cliId = "";
  const gravarCliente = async (id: string, campos: Record<string, unknown>) => {
    const { error } = await sb.from("clientes").update(campos).eq("id", id);
    if (error && "drive_pasta_id" in campos) await sb.from("clientes").update({ drive_pasta_id: campos.drive_pasta_id }).eq("id", id); // migration do status ainda não rodou
  };
  try {
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: u } = await sb.auth.getUser(jwt);
    if (!u?.user) return json({ ok: false, erro: "Não autenticado." }, 401);
    const corpoReq = await req.json().catch(() => ({}));
    relId = String(corpoReq.relatorio_id ?? ""); cliId = String(corpoReq.cliente_id ?? "");
    const { data: usu } = await sb.from("usuarios").select("perfil").eq("id", u.user.id).maybeSingle();
    if (!usu) return json({ ok: false, erro: "Usuário sem acesso ao sistema." }, 403);
    const raiz = Deno.env.get("DRIVE_ROOT_FOLDER_ID");

    // ───── Modo 2: pasta do cliente ─────
    if (cliId) {
      const { data: cl } = await sb.from("clientes").select("id, nome, cnpj, drive_pasta_id").eq("id", cliId).maybeSingle();
      if (!cl) return json({ ok: false, erro: "Cliente não encontrado." }, 404);
      try {
        if (!raiz) throw new Error("DRIVE_ROOT_FOLDER_ID não configurado no Supabase.");
        const p = await pastaDoCliente(new DriveApi(await tokenGoogle()), raiz, cl as Cli);
        await gravarCliente(cl.id, { drive_pasta_id: p.id, drive_pasta_erro: null, drive_pasta_em: new Date().toISOString() });
        return json({ ok: true, pasta_id: p.id, criada: p.criada });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        await gravarCliente(cl.id, { drive_pasta_erro: msg.slice(0, 400) });
        return json({ ok: false, erro: msg });
      }
    }

    // ───── Modo 1: backup do relatório ─────
    if (!relId) return json({ ok: false, erro: "Informe relatorio_id ou cliente_id." }, 400);
    const { data: rel } = await sb.from("relatorios_campo").select("*").eq("id", relId).maybeSingle();
    if (!rel) return json({ ok: false, erro: "Relatório não encontrado." }, 404);
    if (rel.gerado_por !== u.user.id && usu.perfil !== "admin") return json({ ok: false, erro: "Sem permissão." }, 403);
    if (rel.drive_file_id) return json({ ok: true, ja_enviado: true });

    const falha = async (msg: string) => { await sb.from("relatorios_campo").update({ drive_erro: msg.slice(0, 400) }).eq("id", relId); return json({ ok: false, erro: msg }); };
    if (!raiz) return await falha("DRIVE_ROOT_FOLDER_ID não configurado.");

    // 1) o arquivo guardado continua exatamente igual ao registrado?
    const { data: arq, error: eArq } = await sb.storage.from("relatorios-campo").download(rel.arquivo_path);
    if (eArq || !arq) return await falha(`Arquivo não encontrado no armazenamento: ${eArq?.message ?? ""}`);
    const bytes = new Uint8Array(await arq.arrayBuffer());
    const sha = hex(await crypto.subtle.digest("SHA-256", bytes));
    if (sha !== rel.sha256) return await falha("Impressão digital (SHA-256) do arquivo guardado não confere com o registro. Envio ao Drive cancelado.");

    const drive = new DriveApi(await tokenGoogle());

    // 2) pasta do cliente
    const { data: sv } = await sb.from("servicos_campo").select("cliente_id, cliente_nome, tipo").eq("id", rel.servico_id).maybeSingle();
    if (!sv) return await falha("Serviço do relatório não encontrado.");
    const { data: cl } = sv.cliente_id ? await sb.from("clientes").select("id, nome, cnpj, drive_pasta_id").eq("id", sv.cliente_id).maybeSingle() : { data: null };
    if (!cl) return await falha("Serviço sem cliente cadastrado vinculado. Vincule o cliente para enviar ao Drive.");
    let pastaCli: string;
    try {
      const p = await pastaDoCliente(drive, raiz, cl as Cli); pastaCli = p.id;
      if (!cl.drive_pasta_id) await gravarCliente(cl.id, { drive_pasta_id: p.id, drive_pasta_erro: null, drive_pasta_em: new Date().toISOString() });
    } catch (e) { const m = e instanceof Error ? e.message : String(e); await gravarCliente(cl.id, { drive_pasta_erro: m.slice(0, 400) }); return await falha(m); }

    const sub = rel.tipo === "vistoria" ? "DTS" : "DTE";
    const subs = await drive.listar(`'${pastaCli}' in parents and name='${sub}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
    const pastaSub = subs[0]?.id ?? await drive.criarPasta(sub, pastaCli);

    // 3) já existe esse mesmo arquivo (mesma impressão digital)? reaproveita; nome igual com conteúdo diferente → acrescenta a versão no nome
    let nome = rel.nome_arquivo as string;
    const iguais = await drive.listar(`'${pastaSub}' in parents and trashed=false and name contains '${esc(nome.replace(/\.pdf$/i, ""))}'`);
    const dup = iguais.find(f => f.appProperties?.sha256 === sha);
    let fileId: string;
    if (dup) fileId = dup.id;
    else {
      if (iguais.some(f => f.name === nome)) nome = nome.replace(/\.pdf$/i, ` (v${rel.versao}).pdf`);
      const up = await drive.enviar({ name: nome, parents: [pastaSub], mimeType: "application/pdf", appProperties: { sha256: sha, relatorio_id: relId, registro: rel.registro, versao: String(rel.versao) } }, bytes);
      if (!up.ok) {
        const t = await up.text();
        return await falha(/storageQuota|do not have storage quota/i.test(t) ? "O Google não permite que a conta de serviço grave em pasta comum do Meu Drive. Use um Drive compartilhado como pasta raiz ou configure GOOGLE_DRIVE_REFRESH_TOKEN." : `Drive ${up.status}: ${t.slice(0, 200)}`);
      }
      fileId = (await up.json()).id;
    }
    // 4) confere a cópia no Drive byte a byte
    const volta = await drive.baixar(fileId);
    if (!volta.ok) return await falha(`Não consegui conferir a cópia no Drive (${volta.status}).`);
    if (hex(await crypto.subtle.digest("SHA-256", await volta.arrayBuffer())) !== sha) return await falha("A cópia no Drive não confere com o original (SHA-256 diferente).");

    await sb.from("relatorios_campo").update({ drive_file_id: fileId, drive_url: `https://drive.google.com/file/d/${fileId}/view`, drive_em: new Date().toISOString(), drive_erro: null }).eq("id", relId);
    return json({ ok: true, drive_file_id: fileId });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (relId) await sb.from("relatorios_campo").update({ drive_erro: msg.slice(0, 400) }).eq("id", relId);
    return json({ ok: false, erro: msg });
  }
});
