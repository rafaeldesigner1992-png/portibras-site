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

type ClienteBase = { nome: string | null; cnpj: string | null; email: string | null; email_financeiro: string | null; telefone: string | null; whatsapp: string | null; telefone_financeiro: string | null;
  endereco: string | null; bairro: string | null; cidade: string | null; uf: string | null; cep: string | null; sindico: string | null };

// Lê a Base de Clientes do sistema interno com o token do próprio usuário (respeita as regras do Supabase).
async function lerBaseClientes(token: string): Promise<ClienteBase[]> {
  const r = await fetch(
    `${SUPABASE_URL}/rest/v1/clientes?select=nome,cnpj,email,email_financeiro,telefone,whatsapp,telefone_financeiro,endereco,bairro,cidade,uf,cep,sindico&limit=5000`,
    { headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` } },
  );
  if (!r.ok) throw new Error("base de clientes indisponível");
  return (await r.json()) as ClienteBase[];
}
const separar = (v: string | null) => (v ?? "").split(/[;,\s]+/).map((s) => s.trim()).filter(Boolean);

// Cadastro que o cliente vê em "Meus dados" (espelho do sistema interno).
const itemCadastro = (c: ClienteBase) => ({
  cnpj: c.cnpj ?? "",
  endereco: c.endereco, bairro: c.bairro, cidade: c.cidade, uf: c.uf, cep: c.cep, sindico: c.sindico,
  emails: [...new Set([...separar(c.email), ...separar(c.email_financeiro)].map((e) => e.toLowerCase()))],
  telefones: [...new Set([c.telefone, c.whatsapp, c.telefone_financeiro].filter(Boolean) as string[])],
});


// ── Aplica uma alteração aprovada na Base de Clientes (Supabase), com o token do próprio admin ──
type Alteracao = { id: string; cnpj: string; tipo: string; valor: string; detalhe: string | null };
const soDigitos = (v: string | null) => (v ?? "").replace(/\D/g, "");
const fmtTel = (d: string) => {
  const n = d.replace(/^55(?=\d{10,11}$)/, "");
  return n.length === 11 ? `(${n.slice(0, 2)}) ${n.slice(2, 7)}-${n.slice(7)}` : n.length === 10 ? `(${n.slice(0, 2)}) ${n.slice(2, 6)}-${n.slice(6)}` : d;
};

async function aplicarNaBase(token: string, a: Alteracao): Promise<string | null> {
  const h = { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const r = await fetch(`${SUPABASE_URL}/rest/v1/clientes?select=id,cnpj,email,telefone,whatsapp,sindico,observacoes&limit=5000`, { headers: h });
  if (!r.ok) return "Base de Clientes indisponível";
  const todos = (await r.json()) as { id: string | number; cnpj: string | null; email: string | null; telefone: string | null; whatsapp: string | null; sindico: string | null; observacoes: string | null }[];
  const achados = todos.filter((c) => soDigitos(c.cnpj) === a.cnpj);
  if (achados.length === 0) return "Nenhum cliente com esse CNPJ na Base de Clientes";
  if (achados.length > 1) return "Há mais de um cadastro com esse CNPJ na Base de Clientes. Una os duplicados antes de aprovar";
  const c = achados[0];
  const data = new Date().toLocaleDateString("pt-BR");
  const patch: Record<string, string> = {};
  if (a.tipo === "email") {
    const atuais = (c.email ?? "").split(/[;,\s]+/).map((x) => x.trim().toLowerCase()).filter(Boolean);
    if (!atuais.includes(a.valor)) patch.email = [...atuais, a.valor].join("; ");
  } else if (a.tipo === "telefone") {
    const tel = fmtTel(a.valor);
    const ja = [c.telefone, c.whatsapp].some((t) => soDigitos(t).includes(a.valor.replace(/^55/, "")));
    if (!ja) {
      if (!c.telefone) patch.telefone = tel;
      else if (!c.whatsapp) patch.whatsapp = tel;
      else patch.telefone = `${c.telefone} / ${tel}`;
    }
  } else if (a.tipo === "sindico") {
    patch.sindico = a.valor;
    const antes = c.sindico ? ` (antes: ${c.sindico})` : "";
    const contato = a.detalhe ? ` Contato: ${a.detalhe}.` : "";
    patch.observacoes = `${c.observacoes ? c.observacoes + "\n" : ""}[Portal ${data}] Síndico alterado pelo cliente para ${a.valor}${antes}.${contato}`;
  }
  if (Object.keys(patch).length === 0) return null; // já constava; só marca como aprovado
  const u = await fetch(`${SUPABASE_URL}/rest/v1/clientes?id=eq.${encodeURIComponent(String(c.id))}`, { method: "PATCH", headers: { ...h, Prefer: "return=minimal" }, body: JSON.stringify(patch) });
  return u.ok ? null : "A Base de Clientes recusou a gravação (verifique a permissão do seu usuário)";
}

// ── Andamento dos serviços em aberto (kanban da Logística) → percentual mostrado ao cliente ──
const semAcento = (v: string | null) => (v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const ETAPA_CLIENTE: Record<string, { rotulo: string; base: number }> = {
  tratamento: { rotulo: "Em análise", base: 10 },
  aguard_material: { rotulo: "Separando material", base: 35 },
  aguard_cobranca: { rotulo: "Aguardando aprovação", base: 50 },
  aguard_execucao: { rotulo: "Aguardando execução do serviço", base: 60 },
  em_execucao: { rotulo: "Em execução", base: 75 },
};

async function montarAndamento(token: string, base: ClienteBase[]) {
  const h = { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` };
  const colsPedido = "id,cliente_nome,cliente_empresa,tipo_servico,etapa,is_ticket";
  const buscarPedidos = (cols: string) => fetch(`${SUPABASE_URL}/rest/v1/logistica_pedidos?select=${cols}&etapa=not.in.(concluido,cancelado)&limit=2000`, { headers: h });
  let usaCnpj = true;
  let pedidosResp = await buscarPedidos(`${colsPedido},cnpj`);
  if (!pedidosResp.ok) { usaCnpj = false; pedidosResp = await buscarPedidos(colsPedido); } // coluna cnpj ainda não existe no sistema interno
  const [rp, rt] = await Promise.all([
    Promise.resolve(pedidosResp),
    fetch(`${SUPABASE_URL}/rest/v1/logistica_tarefas?select=pedido_id,concluida&limit=50000`, { headers: h }),
  ]);
  if (!rp.ok || !rt.ok) return null;
  const pedidos = (await rp.json()) as { id: string; cliente_nome: string | null; cliente_empresa: string | null; tipo_servico: string | null; etapa: string; is_ticket: boolean | null; cnpj?: string | null }[];
  const tarefas = (await rt.json()) as { pedido_id: string; concluida: boolean | null }[];
  // nome -> CNPJ só quando o nome é único na Base de Clientes
  const porNome = new Map<string, string | null>();
  for (const c of base) {
    const n = semAcento(c.nome), d = soDigitos(c.cnpj);
    if (!n || d.length !== 14) continue;
    porNome.set(n, porNome.has(n) && porNome.get(n) !== d ? null : d);
  }
  const cont = new Map<string, { t: number; c: number }>();
  for (const t of tarefas) { const x = cont.get(t.pedido_id) ?? { t: 0, c: 0 }; x.t++; if (t.concluida) x.c++; cont.set(t.pedido_id, x); }
  const itens: { cnpj: string; pedido_id: string; titulo: string; etapa: string; percentual: number }[] = [];
  const semCnpj: string[] = [];
  for (const p of pedidos) {
    const e = ETAPA_CLIENTE[p.etapa];
    const direto = usaCnpj ? soDigitos(p.cnpj ?? "") : "";
    const cnpj = direto.length === 14 ? direto : (porNome.get(semAcento(p.cliente_empresa)) ?? porNome.get(semAcento(p.cliente_nome)));
    if (!e) continue;
    if (!cnpj) { semCnpj.push(p.cliente_empresa || p.cliente_nome || "(sem nome)"); continue; }
    const k = cont.get(p.id);
    const pct = k && k.t > 0 ? Math.round((k.c / k.t) * 100) : e.base;
    itens.push({ cnpj, pedido_id: p.id, titulo: p.is_ticket ? "Retorno de serviço" : (p.tipo_servico ?? "Serviço"), etapa: e.rotulo, percentual: pct });
  }
  return { itens, semCnpj: semCnpj.slice(0, 50), pedidosComCnpjDireto: usaCnpj };
}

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
      case "alteracoes":
        return res.status(200).json({ dados: await sql`select * from public.ponte_listar_alteracoes()` });
      case "decidir_alteracao": {
        const id = texto(body.id, 40);
        if (!UUID.test(id) || typeof body.aprovar !== "boolean") return res.status(400).json({ erro: "dados inválidos" });
        if (body.aprovar) {
          const pedido = (await sql`select * from public.ponte_obter_alteracao(${id}::uuid)`)[0] as Alteracao | undefined;
          if (!pedido) return res.status(409).json({ erro: "Pedido não está mais pendente" });
          const falha = await aplicarNaBase(token, pedido);
          if (falha) return res.status(422).json({ erro: falha });
          try {
            const atual = (await lerBaseClientes(token)).filter((c) => soDigitos(c.cnpj) === pedido.cnpj).map(itemCadastro);
            if (atual.length === 1) await sql`select public.ponte_atualizar_cadastros(${JSON.stringify(atual)}::jsonb)`;
          } catch { /* o cadastro é atualizado de novo na próxima sincronização */ }
        }
        const ok = (await sql`select public.ponte_decidir_alteracao(${id}::uuid, ${body.aprovar}::boolean, ${por}) as r`)[0]?.r;
        return ok ? res.status(200).json({ ok: true }) : res.status(409).json({ erro: "Pedido não está mais pendente" });
      }
      case "caixa": {
        const c = texto(body.cnpj, 30).replace(/\D/g, "");
        return res.status(200).json({ dados: await sql`select * from public.ponte_caixa(${c || null}::text)` });
      }
      case "mensagens": {
        const id = texto(body.id, 40);
        if (!UUID.test(id)) return res.status(400).json({ erro: "dados inválidos" });
        return res.status(200).json({ dados: await sql`select * from public.ponte_mensagens(${id}::uuid)` });
      }
      case "evoluir": {
        const id = texto(body.id, 40);
        const tipo = texto(body.tipo, 20);
        if (!UUID.test(id) || !["chamado", "solicitacao"].includes(tipo)) return res.status(400).json({ erro: "dados inválidos" });
        const prot = (await sql`select public.ponte_evoluir(${id}::uuid, ${tipo}, ${por}) as p`)[0]?.p;
        return prot ? res.status(200).json({ dados: { protocolo: prot } }) : res.status(404).json({ erro: "conversa não encontrada" });
      }
      case "inbox": {
        const c = texto(body.cnpj, 30).replace(/\D/g, "");
        return res.status(200).json({ dados: await sql`select * from public.ponte_inbox(${c || null}::text)` });
      }
      case "thread": {
        const id = texto(body.id, 40);
        if (!UUID.test(id)) return res.status(400).json({ erro: "dados inválidos" });
        return res.status(200).json({ dados: await sql`select * from public.ponte_thread(${id}::uuid)` });
      }
      case "responder": {
        const id = texto(body.id, 40);
        const msg = texto(body.texto, 4000).trim();
        if (!UUID.test(id) || !msg) return res.status(400).json({ erro: "dados inválidos" });
        const ok = (await sql`select public.ponte_responder(${id}::uuid, ${msg}, ${por}) as r`)[0]?.r;
        return ok ? res.status(200).json({ ok: true }) : res.status(404).json({ erro: "conversa não encontrada" });
      }
      case "status_conversa": {
        const id = texto(body.id, 40);
        const st = texto(body.status, 20);
        if (!UUID.test(id) || !["aguardando", "em_atendimento", "encerrada"].includes(st)) return res.status(400).json({ erro: "dados inválidos" });
        await sql`select public.ponte_status_conversa(${id}::uuid, ${st})`;
        return res.status(200).json({ ok: true });
      }
      case "vincular_card": {
        const id = texto(body.id, 40);
        if (!UUID.test(id)) return res.status(400).json({ erro: "dados inválidos" });
        await sql`select public.ponte_vincular_card(${id}::uuid, ${texto(body.card, 80)})`;
        return res.status(200).json({ ok: true });
      }
      case "clientes":
        return res.status(200).json({ dados: await sql`select * from public.ponte_clientes()` });
      case "atividade":
        return res.status(200).json({ dados: await sql`select * from public.ponte_atividade(150)` });
      case "conversas":
        return res.status(200).json({ dados: await sql`select * from public.ponte_conversas(100)` });
      case "sincronizar": {
        const apenas = soDigitos(texto(body.cnpj, 30));
        const base = (await lerBaseClientes(token)).filter((c) => !apenas || soDigitos(c.cnpj) === apenas);
        const itens = base.map((c) => ({
          cnpj: c.cnpj ?? "",
          nome: c.nome ?? "",
          emails: [...separar(c.email), ...separar(c.email_financeiro)].slice(0, 10),
          telefones: [c.telefone, c.whatsapp, c.telefone_financeiro].filter(Boolean),
        }));
        const out = await sql`select public.ponte_sincronizar_clientes(${JSON.stringify(itens)}::jsonb) as r`;
        const unicos = new Map<string, ReturnType<typeof itemCadastro>>();
        const vistos = new Set<string>();
        for (const c of base) { const d = soDigitos(c.cnpj); if (vistos.has(d)) unicos.delete(d); else { vistos.add(d); unicos.set(d, itemCadastro(c)); } }
        await sql`select public.ponte_atualizar_cadastros(${JSON.stringify([...unicos.values()])}::jsonb)`;
        let andamento: { ligados: number; sem_cnpj: string[]; coluna_cnpj: boolean } | null = null;
        if (!apenas) {
          try {
            const and = await montarAndamento(token, base);
            if (and) {
              await sql`select public.ponte_atualizar_andamento(${JSON.stringify(and.itens)}::jsonb)`;
              andamento = { ligados: and.itens.length, sem_cnpj: and.semCnpj, coluna_cnpj: and.pedidosComCnpjDireto };
            }
          } catch (e) { console.error("portal-admin andamento", e instanceof Error ? e.message : ""); }
        }
        return res.status(200).json({ dados: { ...(out[0]?.r as object), total_base: base.length, andamento } });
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
