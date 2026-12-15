import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BadgeCheck, Building2, CheckCircle2, Clock, Globe, Loader2, LogIn, MessageSquare,
  RefreshCw, ShieldAlert, ShieldCheck, Users, XCircle, Activity, Plus, Mail,
} from "lucide-react";
import { portal, portalConfigurado } from "@/lib/portalClient";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/painel/portal")({
  component: PortalGestaoPage,
});

// ─── Tipos ───────────────────────────────────────────────────────────────────
type VinculoRow = {
  id: string; cnpj: string; cliente_nome: string | null; cliente_na_base: boolean;
  status: "pendente" | "aprovado" | "recusado" | "revogado"; metodo: string | null;
  email_login: string; email_verificado: boolean; email_informado: string | null;
  telefone_informado: string | null; email_confere: boolean; criado_em: string; decidido_em: string | null;
};
type Resumo = {
  clientes: number; vinculos_pendentes: number; vinculos_aprovados: number; vinculos_recusados: number;
  cnpjs_com_acesso: number; usuarios: number; ativos_30d: number; ativos_7d: number; acessos_7d: number;
  conversas_aguardando: number; conversas_abertas: number;
};
type ClienteRow = {
  cnpj: string; nome: string; ativo: boolean; usuarios: number; ultimo_acesso: string | null;
  acessos_30d: number; servicos: number; vistorias_aprovadas: number; vistorias_total: number; contatos: number;
};
type AtividadeRow = { criado_em: string; email: string | null; cnpj: string | null; cliente_nome: string | null; acao: string };
type ConversaRow = { id: string; cnpj: string; status: string; card_origem_id: string | null; criado_em: string; atualizado_em: string };

// ─── Utilidades ──────────────────────────────────────────────────────────────
const fmtCnpj = (c: string) => c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
const fmtData = (d: string | null) =>
  d ? new Date(d).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—";
const msgErro = (e: unknown) => (e && typeof e === "object" && "message" in e ? String((e as { message: unknown }).message) : "Erro inesperado");

const STATUS_COR: Record<string, string> = {
  pendente: "bg-amber-100 text-amber-800",
  aprovado: "bg-green-100 text-green-800",
  recusado: "bg-red-100 text-red-800",
  revogado: "bg-gray-200 text-gray-700",
};

// ─── Página ──────────────────────────────────────────────────────────────────
type Estado = "carregando" | "sem_banco" | "sem_login" | "sem_permissao" | "ok";
type Aba = "vinculos" | "clientes" | "atividade" | "conversas";

function PortalGestaoPage() {
  const [estado, setEstado] = useState<Estado>("carregando");
  const [email, setEmail] = useState("");

  const verificar = useCallback(async () => {
    if (!portalConfigurado || !portal) { setEstado("sem_banco"); return; }
    try {
      const { data } = await Promise.race([
        portal.auth.getSession(),
        new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), 8000)),
      ]);
      const u = data?.user;
      if (!u?.id) { setEstado("sem_login"); return; }
      setEmail(u.email ?? "");
      const { data: eq } = await portal.rpc("eh_equipe");
      setEstado(eq === true ? "ok" : "sem_permissao");
    } catch {
      setEstado("sem_login");
    }
  }, []);

  useEffect(() => { void verificar(); }, [verificar]);

  return (
    <div className="mx-auto max-w-6xl p-4 md:p-6">
      <header className="mb-5 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1a6b2f] text-white"><Globe className="h-5 w-5" /></div>
        <div>
          <h1 className="text-xl font-bold text-gray-900">Portal do Cliente</h1>
          <p className="text-sm text-gray-500">Aprovação de vínculos por CNPJ e visão geral do portal</p>
        </div>
      </header>

      {estado === "carregando" && <p className="flex items-center gap-2 text-sm text-gray-500"><Loader2 className="h-4 w-4 animate-spin" /> Conectando ao portal…</p>}
      {estado === "sem_banco" && (
        <Aviso icone={<ShieldAlert className="h-5 w-5" />} titulo="Banco do portal não configurado">
          As variáveis <code>VITE_PORTAL_AUTH_URL</code> e <code>VITE_PORTAL_DATA_API_URL</code> não estão neste ambiente.
        </Aviso>
      )}
      {estado === "sem_login" && <EntrarEquipe />}
      {estado === "sem_permissao" && (
        <Aviso icone={<ShieldAlert className="h-5 w-5" />} titulo="Esta conta ainda não é da equipe do portal">
          Você entrou como <b>{email}</b>, mas esse e-mail não está cadastrado como equipe. Peça o cadastro e atualize a página.
          <button onClick={() => portal?.auth.signOut().then(verificar)} className="mt-3 block text-sm font-semibold text-[#1a6b2f] underline">
            Entrar com outra conta
          </button>
        </Aviso>
      )}
      {estado === "ok" && <Gestao email={email} onSair={() => portal?.auth.signOut().then(verificar)} />}
    </div>
  );
}

function Aviso({ icone, titulo, children }: { icone: React.ReactNode; titulo: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
      <div className="mb-2 flex items-center gap-2 font-bold text-gray-900">{icone}{titulo}</div>
      <div className="text-sm text-gray-600">{children}</div>
    </div>
  );
}

// ─── Login da equipe no portal (conta separada do painel, de propósito) ─────
function EntrarEquipe() {
  const [mail, setMail] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const callbackURL = typeof window !== "undefined" ? `${window.location.origin}/painel/portal` : "/painel/portal";

  async function google() {
    setMsg(null);
    const { error } = await portal!.auth.signIn.social({ provider: "google", callbackURL });
    if (error) setMsg(msgErro(error));
  }
  async function link(e: React.FormEvent) {
    e.preventDefault();
    setEnviando(true); setMsg(null);
    const { error } = await portal!.auth.signIn.magicLink({ email: mail.trim(), callbackURL });
    setEnviando(false);
    setMsg(error ? msgErro(error) : "Enviamos um link de acesso para o seu e-mail.");
  }

  return (
    <div className="mx-auto max-w-md rounded-2xl border border-gray-100 bg-white p-6 shadow-sm">
      <div className="mb-1 flex items-center gap-2 font-bold text-gray-900"><LogIn className="h-5 w-5" /> Entrar como equipe</div>
      <p className="mb-4 text-sm text-gray-500">
        O portal tem login próprio, separado do painel, para manter os dados dos clientes isolados. Entre uma vez com o e-mail da equipe.
      </p>
      <button onClick={google} className="mb-3 w-full rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-semibold text-gray-800 hover:bg-gray-50">
        Entrar com Google
      </button>
      <form onSubmit={link} className="space-y-2">
        <input
          type="email" required value={mail} onChange={(e) => setMail(e.target.value)} placeholder="seu@email.com"
          className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-[#1a6b2f]"
        />
        <button disabled={enviando} className="w-full rounded-xl bg-[#1a6b2f] px-4 py-2.5 text-sm font-bold text-white hover:opacity-90 disabled:opacity-60">
          {enviando ? "Enviando…" : "Receber link por e-mail"}
        </button>
      </form>
      {msg && <p className="mt-3 text-sm text-gray-600">{msg}</p>}
    </div>
  );
}

// ─── Gestão ──────────────────────────────────────────────────────────────────
function Gestao({ email, onSair }: { email: string; onSair: () => void }) {
  const [aba, setAba] = useState<Aba>("vinculos");
  const [resumo, setResumo] = useState<Resumo | null>(null);

  const carregarResumo = useCallback(async () => {
    const { data } = await portal!.rpc("equipe_resumo");
    if (data) setResumo(data as Resumo);
  }, []);
  useEffect(() => { void carregarResumo(); }, [carregarResumo]);

  const abas: { id: Aba; label: string; icon: typeof Users; badge?: number }[] = [
    { id: "vinculos", label: "Vínculos", icon: ShieldCheck, badge: resumo?.vinculos_pendentes },
    { id: "clientes", label: "Clientes", icon: Building2 },
    { id: "atividade", label: "Atividade", icon: Activity },
    { id: "conversas", label: "Conversas", icon: MessageSquare, badge: resumo?.conversas_aguardando },
  ];

  return (
    <>
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Card titulo="Vínculos pendentes" valor={resumo?.vinculos_pendentes} cor="text-amber-600" icon={Clock} />
        <Card titulo="CNPJs com acesso" valor={resumo?.cnpjs_com_acesso} sub={`${resumo?.usuarios ?? 0} usuário(s)`} icon={BadgeCheck} />
        <Card titulo="Clientes ativos (30 dias)" valor={resumo?.ativos_30d} sub={`${resumo?.ativos_7d ?? 0} na última semana`} cor="text-[#1a6b2f]" icon={Activity} />
        <Card titulo="Conversas aguardando" valor={resumo?.conversas_aguardando} sub={`${resumo?.conversas_abertas ?? 0} abertas`} icon={MessageSquare} />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {abas.map((a) => (
          <button
            key={a.id} onClick={() => setAba(a.id)}
            className={cn("flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors",
              aba === a.id ? "bg-[#1a6b2f] text-white" : "bg-white text-gray-700 hover:bg-gray-100 border border-gray-100")}
          >
            <a.icon className="h-4 w-4" /> {a.label}
            {!!a.badge && <span className="rounded-full bg-red-500 px-1.5 text-[11px] font-bold text-white">{a.badge}</span>}
          </button>
        ))}
        <span className="ml-auto flex items-center gap-3 text-xs text-gray-500">
          {email}
          <button onClick={onSair} className="font-semibold text-gray-600 underline">sair do portal</button>
        </span>
      </div>

      {aba === "vinculos" && <AbaVinculos onMudou={carregarResumo} />}
      {aba === "clientes" && <AbaClientes />}
      {aba === "atividade" && <AbaAtividade />}
      {aba === "conversas" && <AbaConversas />}
    </>
  );
}

function Card({ titulo, valor, sub, cor, icon: Icon }: { titulo: string; valor?: number; sub?: string; cor?: string; icon: typeof Users }) {
  return (
    <div className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">{titulo}</p>
        <Icon className="h-4 w-4 text-gray-400" />
      </div>
      <p className={cn("mt-1 text-2xl font-bold text-gray-900", cor)}>{valor ?? "—"}</p>
      {sub && <p className="text-xs text-gray-400">{sub}</p>}
    </div>
  );
}

function useLista<T>(fn: () => PromiseLike<{ data: unknown; error: unknown }>) {
  const [dados, setDados] = useState<T[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const recarregar = useCallback(async () => {
    setCarregando(true);
    const { data, error } = await fn();
    if (error) setErro(msgErro(error)); else { setErro(null); setDados((data as T[]) ?? []); }
    setCarregando(false);
  }, [fn]);
  useEffect(() => { void recarregar(); }, [recarregar]);
  return { dados, carregando, erro, recarregar };
}

function Topo({ carregando, onRecarregar, children }: { carregando: boolean; onRecarregar: () => void; children?: React.ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2">
      {children}
      <button onClick={onRecarregar} className="ml-auto flex items-center gap-2 rounded-xl border border-gray-100 bg-white px-3 py-1.5 text-xs font-semibold text-gray-600 hover:bg-gray-50">
        <RefreshCw className={cn("h-3.5 w-3.5", carregando && "animate-spin")} /> Atualizar
      </button>
    </div>
  );
}

// ─── Vínculos ────────────────────────────────────────────────────────────────
function AbaVinculos({ onMudou }: { onMudou: () => void }) {
  const [filtro, setFiltro] = useState<"pendente" | "aprovado" | "recusado" | "todos">("pendente");
  const buscar = useCallback(() => portal!.rpc("equipe_listar_vinculos"), []);
  const { dados, carregando, erro, recarregar } = useLista<VinculoRow>(buscar);
  const [agindo, setAgindo] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const lista = useMemo(
    () => dados.filter((v) => filtro === "todos" || (filtro === "recusado" ? v.status === "recusado" || v.status === "revogado" : v.status === filtro)),
    [dados, filtro],
  );

  async function decidir(v: VinculoRow, aprovar: boolean) {
    const acao = aprovar ? "aprovar" : "recusar";
    if (!window.confirm(`${aprovar ? "Aprovar" : "Recusar"} o acesso de ${v.email_login} ao CNPJ ${fmtCnpj(v.cnpj)}?`)) return;
    setAgindo(v.id); setAviso(null);
    const { error } = await portal!.rpc("decidir_vinculo", { p_id: v.id, p_aprovar: aprovar });
    setAgindo(null);
    if (error) setAviso(`Não foi possível ${acao}: ${msgErro(error)}`);
    await recarregar(); onMudou();
  }
  async function revogar(v: VinculoRow) {
    if (!window.confirm(`Revogar o acesso de ${v.email_login} ao CNPJ ${fmtCnpj(v.cnpj)}? Ele perde o acesso na hora.`)) return;
    setAgindo(v.id); setAviso(null);
    const { error } = await portal!.rpc("equipe_revogar_vinculo", { p_id: v.id });
    setAgindo(null);
    if (error) setAviso(`Não foi possível revogar: ${msgErro(error)}`);
    await recarregar(); onMudou();
  }

  const contagem = (f: string) => dados.filter((v) => (f === "recusado" ? v.status === "recusado" || v.status === "revogado" : v.status === f)).length;

  return (
    <>
      <Topo carregando={carregando} onRecarregar={() => { void recarregar(); onMudou(); }}>
        {(["pendente", "aprovado", "recusado", "todos"] as const).map((f) => (
          <button
            key={f} onClick={() => setFiltro(f)}
            className={cn("rounded-full px-3 py-1 text-xs font-semibold capitalize",
              filtro === f ? "bg-gray-900 text-white" : "bg-white border border-gray-100 text-gray-600 hover:bg-gray-50")}
          >
            {f === "pendente" ? "Pendentes" : f === "aprovado" ? "Aprovados" : f === "recusado" ? "Recusados" : "Todos"}
            {f !== "todos" && ` (${contagem(f)})`}
          </button>
        ))}
      </Topo>
      {erro && <p className="mb-3 text-sm text-red-600">{erro}</p>}
      {aviso && <p className="mb-3 text-sm text-red-600">{aviso}</p>}
      {!carregando && lista.length === 0 && (
        <p className="rounded-2xl border border-gray-100 bg-white p-6 text-center text-sm text-gray-500">
          {filtro === "pendente" ? "Nenhum pedido pendente. 🎉" : "Nada por aqui."}
        </p>
      )}
      <div className="space-y-3">
        {lista.map((v) => (
          <div key={v.id} className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-start gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-gray-900">{v.cliente_nome ?? "CNPJ fora da base de clientes"}</span>
                  <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold capitalize", STATUS_COR[v.status])}>{v.status}</span>
                  {v.metodo === "automatico_email" && <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-bold text-blue-800">auto · e-mail conhecido</span>}
                </div>
                <p className="font-mono text-sm text-gray-600">{fmtCnpj(v.cnpj)}</p>
                <div className="mt-2 grid gap-1 text-sm text-gray-600 md:grid-cols-2">
                  <p className="flex items-center gap-1.5"><Mail className="h-3.5 w-3.5 text-gray-400" /> {v.email_login}
                    {v.email_verificado ? <span className="text-green-600">· verificado</span> : <span className="text-amber-600">· não verificado</span>}
                  </p>
                  <p>Telefone: {v.telefone_informado || "—"}</p>
                  <p>Pedido em {fmtData(v.criado_em)}</p>
                  {v.decidido_em && <p>Decidido em {fmtData(v.decidido_em)}</p>}
                </div>
                <div className="mt-2 flex flex-wrap gap-2 text-xs">
                  <Sinal ok={v.cliente_na_base} sim="CNPJ está na base de clientes" nao="CNPJ não está na base de clientes" />
                  <Sinal ok={v.email_confere} sim="E-mail é contato conhecido deste CNPJ" nao="E-mail não consta nos contatos do CNPJ" />
                </div>
              </div>
              <div className="flex gap-2">
                {v.status === "pendente" && (
                  <>
                    <button disabled={agindo === v.id} onClick={() => decidir(v, true)}
                      className="flex items-center gap-1.5 rounded-xl bg-[#1a6b2f] px-4 py-2 text-sm font-bold text-white hover:opacity-90 disabled:opacity-60">
                      <CheckCircle2 className="h-4 w-4" /> Aprovar
                    </button>
                    <button disabled={agindo === v.id} onClick={() => decidir(v, false)}
                      className="flex items-center gap-1.5 rounded-xl border border-red-200 px-4 py-2 text-sm font-bold text-red-600 hover:bg-red-50 disabled:opacity-60">
                      <XCircle className="h-4 w-4" /> Recusar
                    </button>
                  </>
                )}
                {v.status === "aprovado" && (
                  <button disabled={agindo === v.id} onClick={() => revogar(v)}
                    className="rounded-xl border border-red-200 px-4 py-2 text-sm font-bold text-red-600 hover:bg-red-50 disabled:opacity-60">
                    Revogar acesso
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

function Sinal({ ok, sim, nao }: { ok: boolean; sim: string; nao: string }) {
  return (
    <span className={cn("rounded-full px-2 py-1 font-semibold", ok ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-800")}>
      {ok ? "✓ " + sim : "⚠ " + nao}
    </span>
  );
}

// ─── Clientes ────────────────────────────────────────────────────────────────
function AbaClientes() {
  const buscar = useCallback(() => portal!.rpc("equipe_clientes"), []);
  const { dados, carregando, erro, recarregar } = useLista<ClienteRow>(buscar);
  const [cnpj, setCnpj] = useState("");
  const [nome, setNome] = useState("");
  const [emails, setEmails] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setSalvando(true); setMsg(null);
    const lista = emails.split(/[,;\s]+/).map((s) => s.trim()).filter(Boolean);
    const { error } = await portal!.rpc("equipe_salvar_cliente", { p_cnpj: cnpj, p_nome: nome, p_emails: lista });
    setSalvando(false);
    if (error) { setMsg(msgErro(error)); return; }
    setCnpj(""); setNome(""); setEmails(""); setMsg("Cliente salvo.");
    await recarregar();
  }

  return (
    <>
      <form onSubmit={salvar} className="mb-4 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
        <p className="mb-2 flex items-center gap-2 text-sm font-bold text-gray-900"><Plus className="h-4 w-4" /> Cadastrar ou atualizar cliente no portal</p>
        <p className="mb-3 text-xs text-gray-500">
          Os e-mails informados valem como contatos conhecidos: quem entrar com um deles e pedir este CNPJ é aprovado automaticamente.
        </p>
        <div className="grid gap-2 md:grid-cols-[180px_1fr_1fr_auto]">
          <input value={cnpj} onChange={(e) => setCnpj(e.target.value)} placeholder="CNPJ" required className="rounded-xl border border-gray-200 px-3 py-2 text-sm" />
          <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome do cliente" required className="rounded-xl border border-gray-200 px-3 py-2 text-sm" />
          <input value={emails} onChange={(e) => setEmails(e.target.value)} placeholder="E-mails conhecidos (separe por vírgula)" className="rounded-xl border border-gray-200 px-3 py-2 text-sm" />
          <button disabled={salvando} className="rounded-xl bg-[#1a6b2f] px-4 py-2 text-sm font-bold text-white disabled:opacity-60">{salvando ? "Salvando…" : "Salvar"}</button>
        </div>
        {msg && <p className="mt-2 text-sm text-gray-600">{msg}</p>}
      </form>

      <Topo carregando={carregando} onRecarregar={recarregar} />
      {erro && <p className="mb-3 text-sm text-red-600">{erro}</p>}
      <div className="overflow-x-auto rounded-2xl border border-gray-100 bg-white shadow-sm">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="text-xs uppercase tracking-wide text-gray-500">
            <tr><th className="p-3">Cliente</th><th className="p-3">CNPJ</th><th className="p-3">Usuários</th><th className="p-3">Contatos</th><th className="p-3">Acessos 30d</th><th className="p-3">Último acesso</th><th className="p-3">Serviços</th><th className="p-3">DTS aprovadas</th></tr>
          </thead>
          <tbody>
            {dados.map((c) => (
              <tr key={c.cnpj} className="border-t border-gray-50">
                <td className="p-3 font-semibold text-gray-900">{c.nome}</td>
                <td className="p-3 font-mono text-gray-600">{fmtCnpj(c.cnpj)}</td>
                <td className="p-3">{c.usuarios}</td>
                <td className="p-3">{c.contatos}</td>
                <td className="p-3">{c.acessos_30d}</td>
                <td className="p-3 text-gray-600">{fmtData(c.ultimo_acesso)}</td>
                <td className="p-3">{c.servicos}</td>
                <td className="p-3">{c.vistorias_aprovadas}/{c.vistorias_total}</td>
              </tr>
            ))}
            {!carregando && dados.length === 0 && <tr><td colSpan={8} className="p-6 text-center text-gray-500">Nenhum cliente no portal ainda.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

// ─── Atividade ───────────────────────────────────────────────────────────────
function AbaAtividade() {
  const buscar = useCallback(() => portal!.rpc("equipe_atividade", { p_limite: 150 }), []);
  const { dados, carregando, erro, recarregar } = useLista<AtividadeRow>(buscar);
  return (
    <>
      <Topo carregando={carregando} onRecarregar={recarregar} />
      {erro && <p className="mb-3 text-sm text-red-600">{erro}</p>}
      <div className="overflow-x-auto rounded-2xl border border-gray-100 bg-white shadow-sm">
        <table className="w-full min-w-[620px] text-left text-sm">
          <thead className="text-xs uppercase tracking-wide text-gray-500">
            <tr><th className="p-3">Quando</th><th className="p-3">Usuário</th><th className="p-3">Cliente</th><th className="p-3">Ação</th></tr>
          </thead>
          <tbody>
            {dados.map((a, i) => (
              <tr key={i} className="border-t border-gray-50">
                <td className="p-3 text-gray-600">{fmtData(a.criado_em)}</td>
                <td className="p-3">{a.email ?? "—"}</td>
                <td className="p-3">{a.cliente_nome ?? (a.cnpj ? fmtCnpj(a.cnpj) : "—")}</td>
                <td className="p-3 font-mono text-xs text-gray-600">{a.acao}</td>
              </tr>
            ))}
            {!carregando && dados.length === 0 && <tr><td colSpan={4} className="p-6 text-center text-gray-500">Sem atividade registrada ainda.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

// ─── Conversas (somente leitura por enquanto) ───────────────────────────────
function AbaConversas() {
  const buscar = useCallback(
    () => portal!.from("conversas").select("id,cnpj,status,card_origem_id,criado_em,atualizado_em").order("atualizado_em", { ascending: false }).limit(100),
    [],
  );
  const { dados, carregando, erro, recarregar } = useLista<ConversaRow>(buscar);
  return (
    <>
      <Topo carregando={carregando} onRecarregar={recarregar} />
      {erro && <p className="mb-3 text-sm text-red-600">{erro}</p>}
      <div className="overflow-x-auto rounded-2xl border border-gray-100 bg-white shadow-sm">
        <table className="w-full min-w-[560px] text-left text-sm">
          <thead className="text-xs uppercase tracking-wide text-gray-500">
            <tr><th className="p-3">CNPJ</th><th className="p-3">Status</th><th className="p-3">Card da logística</th><th className="p-3">Atualizada</th></tr>
          </thead>
          <tbody>
            {dados.map((c) => (
              <tr key={c.id} className="border-t border-gray-50">
                <td className="p-3 font-mono text-gray-700">{fmtCnpj(c.cnpj)}</td>
                <td className="p-3 capitalize">{c.status.replace("_", " ")}</td>
                <td className="p-3">{c.card_origem_id ?? "—"}</td>
                <td className="p-3 text-gray-600">{fmtData(c.atualizado_em)}</td>
              </tr>
            ))}
            {!carregando && dados.length === 0 && <tr><td colSpan={4} className="p-6 text-center text-gray-500">Nenhuma conversa ainda. O chat do portal será ligado nas próximas etapas.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
