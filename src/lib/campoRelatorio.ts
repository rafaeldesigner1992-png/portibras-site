// Arquivamento do relatório final (DTE/DTS): gera o PDF uma vez, guarda o arquivo sem possibilidade de alteração (com SHA-256),
// anexa ao card do cliente e pede o backup no Google Drive. Se estiver offline, fica na fila e roda na próxima sincronização.
import { supabase } from "@/lib/supabase";
import { gerarPdfServico, nomeArquivoRelatorio, registroServico } from "@/lib/campoPdf";
import { lerServicoLocal, listarItensLocais } from "@/lib/campoOffline";

const FILA = "campo_arquivar_pendentes";
const lerFila = (): string[] => { try { return JSON.parse(localStorage.getItem(FILA) ?? "[]"); } catch { return []; } };
const gravarFila = (l: string[]) => { try { localStorage.setItem(FILA, JSON.stringify([...new Set(l)])); } catch { /* ignora */ } };
export const marcarParaArquivar = (id: string) => gravarFila([...lerFila(), id]);
export const desmarcarArquivar = (id: string) => gravarFila(lerFila().filter(x => x !== id));

export interface RelatorioArquivado {
  id: string; servico_id: string; versao: number; tipo: "servico" | "vistoria"; registro: string; arquivo_path: string; nome_arquivo: string;
  sha256: string; bytes: number; gerado_em: string; drive_file_id: string | null; drive_url: string | null; drive_em: string | null; drive_erro: string | null;
}

export async function sha256Hex(blob: Blob): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, "0")).join("");
}

export async function pedirBackupDrive(relatorioId: string): Promise<{ ok: boolean; erro?: string }> {
  try {
    const { data, error } = await supabase.functions.invoke("drive-backup-relatorio", { body: { relatorio_id: relatorioId } });
    if (error) return { ok: false, erro: error.message };
    const d = data as { ok?: boolean; erro?: string } | null;
    return d?.ok ? { ok: true } : { ok: false, erro: d?.erro ?? "falha desconhecida" };
  } catch (e) { return { ok: false, erro: e instanceof Error ? e.message : String(e) }; }
}

// CNPJ do cliente do serviço: pelo vínculo (cliente_id); se não houver vínculo ou vier vazio, pelo nome exato.
// Guarda o último valor no aparelho para continuar funcionando sem internet.
export async function buscarCnpjCliente(s: { cliente_id: string | null; cliente_nome: string }): Promise<string | null> {
  const chave = `portibras:cnpj:${s.cliente_id ?? s.cliente_nome}`;
  try {
    if (typeof navigator !== "undefined" && navigator.onLine) {
      let cnpj: string | null = null;
      if (s.cliente_id) { const { data } = await supabase.from("clientes").select("cnpj").eq("id", s.cliente_id).maybeSingle(); cnpj = (data as { cnpj?: string | null } | null)?.cnpj ?? null; }
      if (!cnpj && s.cliente_nome) { const { data } = await supabase.from("clientes").select("cnpj").ilike("nome", s.cliente_nome.trim()).not("cnpj", "is", null).limit(1); cnpj = (data as { cnpj?: string | null }[] | null)?.[0]?.cnpj ?? null; }
      if (cnpj) { try { localStorage.setItem(chave, cnpj); } catch { /* sem espaço */ } return cnpj; }
    }
  } catch { /* cai para o valor guardado */ }
  try { return localStorage.getItem(chave); } catch { return null; }
}


// ── Histórico do card do cliente no CRM ─────────────────────────────────────────────────────────────────
// Todo DTE/DTS arquivado é registrado no histórico do lead (card) do cliente, com um link que abre o PDF arquivado.
// O link usa o endereço interno "relatorio:<id>": o CRM troca por um link temporário do arquivo privado na hora do clique.
type ServCrm = { cliente_id: string | null; cliente_nome: string; vistoria_id: string | null };
async function acharLead(s: ServCrm): Promise<string | null> {
  if (s.vistoria_id) {
    const { data } = await supabase.from("vistorias").select("lead_id").eq("id", s.vistoria_id).maybeSingle();
    const l = (data as { lead_id?: string | null } | null)?.lead_id; if (l) return l;
  }
  if (s.cliente_id) {
    const { data } = await supabase.from("crm_leads").select("id").eq("cliente_id", s.cliente_id).order("criado_em", { ascending: false }).limit(1);
    const l = (data as { id: string }[] | null)?.[0]?.id; if (l) return l;
  }
  const nome = (s.cliente_nome ?? "").trim();
  if (nome) {
    const { data } = await supabase.from("crm_leads").select("id").ilike("nome", nome.replace(/[\\%_]/g, m => `\\${m}`)).order("criado_em", { ascending: false }).limit(1);
    const l = (data as { id: string }[] | null)?.[0]?.id; if (l) return l;
  }
  return null;
}
type RelCrm = { id: string; versao: number; tipo: "servico" | "vistoria"; registro: string; nome_arquivo: string };
async function registrarNoCard(r: RelCrm, s: ServCrm): Promise<boolean> {
  try {
    const lead = await acharLead(s); if (!lead) return false;
    const sigla = r.tipo === "vistoria" ? "DTS" : "DTE";
    const { error } = await supabase.from("crm_conversas").insert({
      lead_id: lead, autor: "Sistema",
      texto: `📎 **${sigla} finalizado** (registro ${r.registro}, versão ${r.versao})\n[${r.nome_arquivo}](relatorio:${r.id})`,
    });
    return !error;
  } catch { return false; }
}
// Rede de segurança: relatórios dos últimos 3 dias que ainda não foram para o card (ex.: finalizados antes desta função existir)
const CHAVE_CRM = "campo_crm_ok";
async function completarCardsCrm(): Promise<void> {
  try {
    let ok: string[] = []; try { ok = JSON.parse(localStorage.getItem(CHAVE_CRM) ?? "[]"); } catch { /* vazio */ }
    const desde = new Date(Date.now() - 3 * 86400000).toISOString();
    const { data: rels } = await supabase.from("relatorios_campo").select("id,servico_id,versao,tipo,registro,nome_arquivo").gte("gerado_em", desde).order("gerado_em", { ascending: false }).limit(30);
    const novos = ((rels ?? []) as (RelCrm & { servico_id: string })[]).filter(r => !ok.includes(r.id));
    if (!novos.length) return;
    const { data: ja } = await supabase.from("crm_conversas").select("texto").or(novos.map(r => `texto.ilike.*relatorio:${r.id}*`).join(","));
    const postados = new Set(((ja ?? []) as { texto: string }[]).flatMap(x => [...x.texto.matchAll(/relatorio:([0-9a-f-]{36})/g)].map(m => m[1])));
    const { data: servs } = await supabase.from("servicos_campo").select("id,cliente_id,cliente_nome,vistoria_id").in("id", [...new Set(novos.map(r => r.servico_id))]);
    const porId = new Map(((servs ?? []) as (ServCrm & { id: string })[]).map(x => [x.id, x]));
    for (const r of novos) {
      if (postados.has(r.id)) { ok.push(r.id); continue; }
      const sv = porId.get(r.servico_id); if (!sv) continue;
      if (await registrarNoCard(r, sv)) ok.push(r.id);
    }
    try { localStorage.setItem(CHAVE_CRM, JSON.stringify(ok.slice(-200))); } catch { /* sem espaço */ }
  } catch { /* tenta na próxima sincronização */ }
}

async function arquivarUm(servicoId: string): Promise<"feito" | "aguardar" | "descartar"> {
  const s = await lerServicoLocal(servicoId);
  if (!s || s.status !== "finalizado") return "descartar";        // foi reaberto: quando finalizar de novo entra na fila
  if (s._dirty) return "aguardar";                                  // ainda não sincronizou: espera o próximo envio
  const itens = await listarItensLocais(servicoId);
  const cnpj = await buscarCnpjCliente(s);
  const blob = await gerarPdfServico(s, itens, { cnpj });
  const sha = await sha256Hex(blob);
  const { data: ult } = await supabase.from("relatorios_campo").select("versao").eq("servico_id", servicoId).order("versao", { ascending: false }).limit(1);
  let versao = ((ult?.[0] as { versao?: number } | undefined)?.versao ?? 0) + 1;
  const { data: sess } = await supabase.auth.getUser();
  if (!sess.user) return "aguardar";
  for (let tent = 0; tent < 3; tent++, versao++) {
    const path = `${servicoId}/v${versao}.pdf`;
    const up = await supabase.storage.from("relatorios-campo").upload(path, blob, { contentType: "application/pdf", upsert: false });
    if (up.error) { if (/exists|duplicate/i.test(up.error.message)) continue; throw new Error(`arquivo: ${up.error.message}`); }
    const { data: ins, error } = await supabase.from("relatorios_campo").insert({
      servico_id: servicoId, versao, tipo: s.tipo, registro: registroServico(s), arquivo_path: path, nome_arquivo: nomeArquivoRelatorio(s), sha256: sha, bytes: blob.size, gerado_por: sess.user.id,
    }).select("id").single();
    if (error) throw new Error(`registro: ${error.message}`);
    await registrarNoCard({ id: (ins as { id: string }).id, versao, tipo: s.tipo, registro: registroServico(s), nome_arquivo: nomeArquivoRelatorio(s) }, s);   // card do cliente no CRM
    await pedirBackupDrive((ins as { id: string }).id);              // se falhar, fica marcado para nova tentativa
    return "feito";
  }
  throw new Error("não consegui reservar a versão do arquivo");
}

// Localiza (pelo CNPJ) ou cria a pasta do cliente no Drive e grava o resultado no cadastro
export async function garantirPastaDrive(clienteId: string): Promise<{ ok: boolean; criada?: boolean; erro?: string }> {
  try {
    const { data, error } = await supabase.functions.invoke("drive-backup-relatorio", { body: { cliente_id: clienteId } });
    if (error) return { ok: false, erro: error.message };
    const d = data as { ok?: boolean; criada?: boolean; erro?: string } | null;
    return d?.ok ? { ok: true, criada: !!d.criada } : { ok: false, erro: d?.erro ?? "falha desconhecida" };
  } catch (e) { return { ok: false, erro: e instanceof Error ? e.message : String(e) }; }
}

// Roda após cada sincronização bem-sucedida
export async function processarArquivamentos(): Promise<void> {
  if (!navigator.onLine) return;
  const fila = lerFila(); const restam: string[] = [];
  for (const id of fila) {
    try { const r = await arquivarUm(id); if (r === "aguardar") restam.push(id); } catch { restam.push(id); }
  }
  gravarFila(restam);
  await completarCardsCrm();
  // backups do Drive que falharam antes
  const { data: sess } = await supabase.auth.getUser();
  if (sess.user) {
    const { data } = await supabase.from("relatorios_campo").select("id").is("drive_file_id", null).eq("gerado_por", sess.user.id).order("gerado_em", { ascending: false }).limit(5);
    for (const r of (data ?? []) as { id: string }[]) await pedirBackupDrive(r.id);
  }
}

// Baixa o arquivo arquivado (idêntico ao que foi guardado). Devolve false se esse serviço ainda não tem relatório arquivado.
export async function baixarArquivado(servicoId: string): Promise<boolean> {
  if (!navigator.onLine) return false;
  const { data } = await supabase.from("relatorios_campo").select("arquivo_path, nome_arquivo").eq("servico_id", servicoId).order("versao", { ascending: false }).limit(1);
  const r = data?.[0] as { arquivo_path: string; nome_arquivo: string } | undefined;
  if (!r) return false;
  return baixarPorCaminho(r.arquivo_path, r.nome_arquivo);
}
export async function baixarPorCaminho(path: string, nome: string): Promise<boolean> {
  const { data, error } = await supabase.storage.from("relatorios-campo").download(path);
  if (error || !data) return false;
  const url = URL.createObjectURL(data);
  const a = document.createElement("a"); a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return true;
}
