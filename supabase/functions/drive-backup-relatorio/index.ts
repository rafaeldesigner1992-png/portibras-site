/**
 * drive-backup-relatorio — Edge Function
 * Copia para o Google Drive o relatório (DTE/DTS) arquivado em public.relatorios_campo, na pasta do cliente:
 *   <pasta raiz>/<pasta do cliente>/DTE  (ou DTS)/<nome do arquivo>.pdf
 * Precisão: confere o SHA-256 do arquivo guardado antes de enviar e baixa a cópia do Drive depois de enviar para
 * conferir que os bytes são idênticos. Nunca apaga nem sobrescreve nada no Drive.
 *
 * Chamada: { "relatorio_id": "<uuid>" } por usuário logado (quem gerou o relatório ou administrador).
 * Segredos (Supabase → Edge Functions → Secrets):
 *   DRIVE_ROOT_FOLDER_ID            id da pasta raiz onde ficam as pastas dos clientes (obrigatório)
 *   GOOGLE_SERVICE_ACCOUNT_JSON     conta de serviço (já usada em sync-google-sheets); a pasta raiz precisa estar compartilhada com ela como Editor
 *                                   e ser de um DRIVE COMPARTILHADO (conta de serviço não tem espaço próprio no Meu Drive)
 *   — ou, para pasta comum do Meu Drive —
 *   GOOGLE_DRIVE_CLIENT_ID, GOOGLE_DRIVE_CLIENT_SECRET, GOOGLE_DRIVE_REFRESH_TOKEN   (autorização da sua conta Google, escopo drive)
 */
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const b64url = (s: string | Uint8Array) => (typeof s === "string" ? btoa(s) : btoa(String.fromCharCode(...s))).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const digitos = (s: string) => s.replace(/\D/g, "");
const semCodigo = (s: string) => s.replace(/^\s*RF\s*\d+\s*[-–]?\s*/i, "");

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

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  let relId = "";
  try {
    // quem chama
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: u } = await sb.auth.getUser(jwt);
    if (!u?.user) return json({ ok: false, erro: "Não autenticado." }, 401);
    relId = String((await req.json().catch(() => ({}))).relatorio_id ?? "");
    if (!relId) return json({ ok: false, erro: "relatorio_id ausente." }, 400);

    const { data: rel } = await sb.from("relatorios_campo").select("*").eq("id", relId).maybeSingle();
    if (!rel) return json({ ok: false, erro: "Relatório não encontrado." }, 404);
    const { data: usu } = await sb.from("usuarios").select("perfil").eq("id", u.user.id).maybeSingle();
    if (rel.gerado_por !== u.user.id && usu?.perfil !== "admin") return json({ ok: false, erro: "Sem permissão." }, 403);
    if (rel.drive_file_id) return json({ ok: true, ja_enviado: true });

    const falha = async (msg: string) => { await sb.from("relatorios_campo").update({ drive_erro: msg.slice(0, 400) }).eq("id", relId); return json({ ok: false, erro: msg }); };
    const raiz = Deno.env.get("DRIVE_ROOT_FOLDER_ID");
    if (!raiz) return await falha("DRIVE_ROOT_FOLDER_ID não configurado.");

    // 1) o arquivo guardado continua exatamente igual ao registrado?
    const { data: arq, error: eArq } = await sb.storage.from("relatorios-campo").download(rel.arquivo_path);
    if (eArq || !arq) return await falha(`Arquivo não encontrado no armazenamento: ${eArq?.message ?? ""}`);
    const bytes = new Uint8Array(await arq.arrayBuffer());
    const sha = hex(await crypto.subtle.digest("SHA-256", bytes));
    if (sha !== rel.sha256) return await falha("Impressão digital (SHA-256) do arquivo guardado não confere com o registro. Envio ao Drive cancelado.");

    const tk = await tokenGoogle();
    const H = { Authorization: `Bearer ${tk}` };
    const gget = async (path: string) => { const r = await fetch(`${API}${path}`, { headers: H }); if (!r.ok) throw new Error(`Drive ${r.status}: ${(await r.text()).slice(0, 200)}`); return r.json(); };
    const listar = async (q: string) => (await gget(`/files?q=${encodeURIComponent(q)}&fields=files(id,name,appProperties)&pageSize=1000&${FLAGS}`)).files as { id: string; name: string; appProperties?: Record<string, string> }[];
    const criarPasta = async (nome: string, pai: string) => {
      const r = await fetch(`${API}/files?supportsAllDrives=true&fields=id`, { method: "POST", headers: { ...H, "Content-Type": "application/json" }, body: JSON.stringify({ name: nome, mimeType: "application/vnd.google-apps.folder", parents: [pai] }) });
      if (!r.ok) throw new Error(`Drive ao criar pasta ${r.status}: ${(await r.text()).slice(0, 200)}`); return (await r.json()).id as string;
    };

    // 2) pasta do cliente
    const { data: sv } = await sb.from("servicos_campo").select("cliente_id, cliente_nome, tipo").eq("id", rel.servico_id).maybeSingle();
    if (!sv) return await falha("Serviço do relatório não encontrado.");
    const { data: cl } = sv.cliente_id ? await sb.from("clientes").select("id, nome, cnpj, drive_pasta_id").eq("id", sv.cliente_id).maybeSingle() : { data: null };
    const nomeCli = (cl?.nome ?? sv.cliente_nome ?? "").trim(); const cnpj = digitos(cl?.cnpj ?? "");
    let pastaCli: string | null = cl?.drive_pasta_id ?? null;
    if (pastaCli) {
      try { const f = await gget(`/files/${pastaCli}?fields=id,mimeType,trashed&${FLAGS}`); if (f.trashed || f.mimeType !== "application/vnd.google-apps.folder") throw new Error("pasta na lixeira ou inválida"); }
      catch (e) { return await falha(`A pasta do cliente vinculada não está acessível (${(e as Error).message}). Vincule outra pasta no card do cliente.`); }
    } else {
      // só vincula automaticamente por coincidência exata (CNPJ no nome da pasta ou nome idêntico); caso contrário cria — evita gravar na pasta errada
      const pastas = await listar(`'${raiz}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`);
      const achou = pastas.find(p => cnpj.length === 14 && digitos(p.name).includes(cnpj)) ?? pastas.find(p => norm(p.name) === norm(nomeCli) || (norm(semCodigo(p.name)) !== "" && norm(semCodigo(p.name)) === norm(semCodigo(nomeCli))) || (cnpj && norm(p.name) === norm(`${nomeCli}${cnpj}`)));
      pastaCli = achou?.id ?? await criarPasta(`${nomeCli}${cl?.cnpj ? ` - ${cl.cnpj}` : ""}`.slice(0, 180), raiz);
      if (cl?.id) await sb.from("clientes").update({ drive_pasta_id: pastaCli }).eq("id", cl.id);
    }
    // subpasta DTE / DTS
    const sub = rel.tipo === "vistoria" ? "DTS" : "DTE";
    const subs = await listar(`'${pastaCli}' in parents and name='${sub}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
    const pastaSub = subs[0]?.id ?? await criarPasta(sub, pastaCli);

    // 3) já existe esse mesmo arquivo (mesma impressão digital)? reaproveita; nome igual com conteúdo diferente → acrescenta a versão no nome
    let nome = rel.nome_arquivo as string;
    const iguais = await listar(`'${pastaSub}' in parents and trashed=false and name contains '${esc(nome.replace(/\.pdf$/i, ""))}'`);
    const dup = iguais.find(f => f.appProperties?.sha256 === sha);
    let fileId: string;
    if (dup) fileId = dup.id;
    else {
      if (iguais.some(f => f.name === nome)) nome = nome.replace(/\.pdf$/i, ` (v${rel.versao}).pdf`);
      const fronteira = `pb${crypto.randomUUID()}`; const enc = new TextEncoder();
      const meta = JSON.stringify({ name: nome, parents: [pastaSub], mimeType: "application/pdf", appProperties: { sha256: sha, relatorio_id: relId, registro: rel.registro, versao: String(rel.versao) } });
      const corpo = new Uint8Array([...enc.encode(`--${fronteira}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${fronteira}\r\nContent-Type: application/pdf\r\n\r\n`), ...bytes, ...enc.encode(`\r\n--${fronteira}--`)]);
      const up = await fetch(`https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id`, { method: "POST", headers: { ...H, "Content-Type": `multipart/related; boundary=${fronteira}` }, body: corpo });
      if (!up.ok) {
        const t = await up.text();
        return await falha(/storageQuota|do not have storage quota/i.test(t) ? "O Google não permite que a conta de serviço grave em pasta comum do Meu Drive. Use um Drive compartilhado como pasta raiz ou configure GOOGLE_DRIVE_REFRESH_TOKEN." : `Drive ${up.status}: ${t.slice(0, 200)}`);
      }
      fileId = (await up.json()).id;
    }
    // 4) confere a cópia no Drive byte a byte
    const volta = await fetch(`${API}/files/${fileId}?alt=media&supportsAllDrives=true`, { headers: H });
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
