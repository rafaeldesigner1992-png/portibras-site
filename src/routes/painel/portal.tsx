import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BadgeCheck, Building2, CheckCircle2, Clock, Globe, Loader2, MessageSquare,
  RefreshCw, ShieldAlert, ShieldCheck, Users, XCircle, Activity, Plus, Mail, UserCog,
} from "lucide-react";
import { ponte, enviarAvisosPendentes } from "@/lib/portalPonte";
import { ConversaPainel } from "@/components/painel/ConversaPainel";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/painel/portal")({
  validateSearch: (s: Record<string, unknown>): { aba?: string } => ({ aba: typeof s.aba === "string" ? s.aba : undefined }),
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
  conversas_aguardando: number; conversas_abertas: number; alteracoes_pendentes?: number;
};
type ClienteRow = {
  cnpj: string; nome: string; ativo: boolean; usuarios: number; ultimo_acesso: string | null;
  acessos_30d: number; servicos: number; vistorias_aprovadas: number; vistorias_total: number; contatos: number;
};
type AtividadeRow = { criado_em: string; email: string | null; cnpj: string | null; cliente_nome: string | null; acao: string };
type ConversaRow = { id: string; assunto?: string; evolucao?: string | null; protocolo?: string | null; cnpj: string; cliente_nome: string | null; status: string; card_origem_id: string | null; criado_em: string; atualizado_em: string; aberta_por_email: string | null; ultima_msg: string | null; ultimo_autor: string | null; total: number };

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
type Estado = "carregando" | "sem_ponte" | "sem_permissao" | "erro" | "ok";
type Aba = "vinculos" | "alteracoes" | "clientes" | "atividade" | "conversas";

function PortalGestaoPage() {
  const [estado, setEstado] = useState<Estado>("carregando");
  const [resumoInicial, setResumoInicial] = useState<Resumo | null>(null);

  const verificar = useCallback(async () => {
    setEstado("carregando");
    const r = await ponte("resumo");
    if (!r.error) { setResumoInicial(r.data as Resumo); setEstado("ok"); return; }
    if (r.status === 503) setEstado("sem_ponte");
    else if (r.status === 401 || r.status === 403) setEstado("sem_permissao");
    else setEstado("erro");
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
      {estado === "sem_ponte" && (
        <Aviso icone={<ShieldAlert className="h-5 w-5" />} titulo="Conexão segura com o portal ainda não ativada">
          Falta cadastrar a variável <code>PORTAL_BRIDGE_DATABASE_URL</code> na Vercel (somente servidor) e publicar de novo.
        </Aviso>
      )}
      {estado === "sem_permissao" && (
        <Aviso icone={<ShieldAlert className="h-5 w-5" />} titulo="Acesso restrito a administradores">
          Sua conta no sistema não tem perfil de administrador (ou a sessão expirou). Saia e entre novamente.
        </Aviso>
      )}
      {estado === "erro" && (
        <Aviso icone={<ShieldAlert className="h-5 w-5" />} titulo="Não foi possível falar com o portal">
          Tente novamente em instantes.
          <button onClick={verificar} className="mt-3 block text-sm font-semibold text-[#1a6b2f] underline">Tentar de novo</button>
        </Aviso>
      )}
      {estado === "ok" && <Gestao resumoInicial={resumoInicial} />}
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

// ─── Gestão ──────────────────────────────────────────────────────────────────
function Gestao({ resumoInicial }: { resumoInicial: Resumo | null }) {
  const { aba: abaUrl } = Route.useSearch();
  const [aba, setAba] = useState<Aba>(abaUrl === "conversas" ? "conversas" : "vinculos");
  useEffect(() => { if (abaUrl === "conversas") setAba("conversas"); }, [abaUrl]);
  const [resumo, setResumo] = useState<Resumo | null>(resumoInicial);
  const [versao, setVersao] = useState(0);
  const [sync, setSync] = useState<{ total_base: number; clientes: number; contatos: number; ignorados: number; nomes_ignorados: string[]; andamento?: { ligados: number; sem_cnpj: string[]; coluna_cnpj: boolean } | null } | null>(null);
  const [sincronizando, setSincronizando] = useState(false);
  const [erroSync, setErroSync] = useState<string | null>(null);

  const carregarResumo = useCallback(async () => {
    const { data } = await ponte("resumo");
    if (data) setResumo(data as Resumo);
  }, []);

  const sincronizar = useCallback(async () => {
    setSincronizando(true); setErroSync(null);
    const { data, error } = await ponte("sincronizar");
    setSincronizando(false);
    if (error) { setErroSync(msgErro(error)); return; }
    setSync(data as NonNullable<typeof sync>);
    setVersao((v) => v + 1);
    await carregarResumo();
  }, [carregarResumo]);
  // Ao abrir o Portal, traz os clientes da Base de Clientes do sistema (só cria/atualiza, nunca apaga).
  useEffect(() => { void sincronizar(); }, [sincronizar]);
  // Enquanto o Portal está aberto: confere o resumo e dispara o e-mail de aviso da fila a cada minuto.
  useEffect(() => {
    enviarAvisosPendentes();
    const t = setInterval(() => { if (document.visibilityState === "visible") { enviarAvisosPendentes(); void carregarResumo(); } }, 60000);
    return () => clearInterval(t);
  }, [carregarResumo]);

  const abas: { id: Aba; label: string; icon: typeof Users; badge?: number }[] = [
    { id: "vinculos", label: "Vínculos", icon: ShieldCheck, badge: resumo?.vinculos_pendentes },
    { id: "alteracoes", label: "Alterações de dados", icon: UserCog, badge: resumo?.alteracoes_pendentes },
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
      </div>

      <div className="mb-4 rounded-2xl border border-gray-100 bg-white p-3 text-sm text-gray-600 shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          {sincronizando
            ? <span className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> Sincronizando com a Base de Clientes…</span>
            : sync
              ? <span><b className="text-gray-900">{sync.clientes}</b> de {sync.total_base} clientes da Base de Clientes estão no portal
                  {sync.ignorados > 0 && <> · <b className="text-amber-700">{sync.ignorados} sem CNPJ válido</b> (não entram no portal)</>}</span>
              : <span>Base de Clientes ainda não sincronizada.</span>}
          <button onClick={() => void sincronizar()} disabled={sincronizando}
            className="ml-auto flex items-center gap-2 rounded-xl border border-gray-100 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-60">
            <RefreshCw className={cn("h-3.5 w-3.5", sincronizando && "animate-spin")} /> Sincronizar agora
          </button>
        </div>
        {erroSync && <p className="mt-2 text-red-600">{erroSync}</p>}
        {sync && sync.ignorados > 0 && (
          <details className="mt-2">
            <summary className="cursor-pointer text-xs font-semibold text-amber-700">Ver clientes sem CNPJ válido{sync.ignorados > sync.nomes_ignorados.length ? ` (mostrando ${sync.nomes_ignorados.length})` : ""}</summary>
            <p className="mt-1 max-h-40 overflow-y-auto text-xs text-gray-500">{sync.nomes_ignorados.join(" · ")}</p>
          </details>
        )}
        {sync?.andamento && (
          <p className="mt-2 text-xs text-gray-500">
            Serviços em aberto ligados ao cliente: <b>{sync.andamento.ligados}</b>
            {!sync.andamento.coluna_cnpj && <span className="ml-1 text-amber-700"> · a coluna CNPJ ainda não existe nos pedidos (rode a migração no Supabase)</span>}
          </p>
        )}
        {!!sync?.andamento?.sem_cnpj.length && (
          <details className="mt-1">
            <summary className="cursor-pointer text-xs font-semibold text-amber-700">Pedidos em aberto sem CNPJ ({sync.andamento.sem_cnpj.length}) — não aparecem para o cliente</summary>
            <p className="mt-1 max-h-40 overflow-y-auto text-xs text-gray-500">{sync.andamento.sem_cnpj.join(" · ")}</p>
          </details>
        )}
      </div>

      {aba === "vinculos" && <AbaVinculos key={versao} onMudou={carregarResumo} />}
      {aba === "alteracoes" && <AbaAlteracoes onMudou={carregarResumo} />}
      {aba === "clientes" && <AbaClientes key={versao} />}
      {aba === "atividade" && <AbaAtividade />}
      {aba === "conversas" && <AbaConversas onMudou={carregarResumo} />}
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

// ─── Alterações de dados pedidas pelo cliente ───────────────────────────────
type AlteracaoRow = {
  id: string; cnpj: string; cliente_nome: string | null; tipo: "email" | "telefone" | "sindico"; valor: string;
  detalhe: string | null; status: "pendente" | "aprovado" | "recusado"; email_login: string | null; criado_em: string; decidido_em: string | null;
};
const ROTULO_TIPO = { email: "Adicionar e-mail", telefone: "Adicionar telefone", sindico: "Trocar síndico" } as const;
const fmtTelBR = (d: string) => {
  const n = d.replace(/^55(?=\d{10,11}$)/, "");
  return n.length === 11 ? `(${n.slice(0, 2)}) ${n.slice(2, 7)}-${n.slice(7)}` : n.length === 10 ? `(${n.slice(0, 2)}) ${n.slice(2, 6)}-${n.slice(6)}` : d;
};

function AbaAlteracoes({ onMudou }: { onMudou: () => void }) {
  const [filtro, setFiltro] = useState<"pendente" | "todos">("pendente");
  const buscar = useCallback(() => ponte("alteracoes"), []);
  const { dados, carregando, erro, recarregar } = useLista<AlteracaoRow>(buscar);
  const [agindo, setAgindo] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const lista = useMemo(() => dados.filter((a) => filtro === "todos" || a.status === "pendente"), [dados, filtro]);

  async function decidir(a: AlteracaoRow, aprovar: boolean) {
    const o = a.tipo === "telefone" ? fmtTelBR(a.valor) : a.valor;
    const txt = aprovar
      ? `Aprovar e gravar na Base de Clientes?\n\n${ROTULO_TIPO[a.tipo]}: ${o}\nCliente: ${a.cliente_nome ?? fmtCnpj(a.cnpj)}`
      : `Recusar este pedido?\n\n${ROTULO_TIPO[a.tipo]}: ${o}`;
    if (!window.confirm(txt)) return;
    setAgindo(a.id); setAviso(null);
    const { error } = await ponte("decidir_alteracao", { id: a.id, aprovar });
    setAgindo(null);
    if (error) setAviso(`Não foi possível ${aprovar ? "aprovar" : "recusar"}: ${msgErro(error)}`);
    await recarregar(); onMudou();
  }

  return (
    <>
      <Topo carregando={carregando} onRecarregar={() => { void recarregar(); onMudou(); }}>
        {(["pendente", "todos"] as const).map((f) => (
          <button key={f} onClick={() => setFiltro(f)}
            className={cn("rounded-full px-3 py-1 text-xs font-semibold",
              filtro === f ? "bg-gray-900 text-white" : "bg-white border border-gray-100 text-gray-600 hover:bg-gray-50")}>
            {f === "pendente" ? `Pendentes (${dados.filter((a) => a.status === "pendente").length})` : "Todos"}
          </button>
        ))}
      </Topo>
      <p className="mb-3 text-xs text-gray-500">Ao aprovar, a alteração é gravada na Base de Clientes do sistema e o contato passa a valer também para o acesso ao portal.</p>
      {erro && <p className="mb-3 text-sm text-red-600">{erro}</p>}
      {aviso && <p className="mb-3 text-sm text-red-600">{aviso}</p>}
      {!carregando && lista.length === 0 && (
        <p className="rounded-2xl border border-gray-100 bg-white p-6 text-center text-sm text-gray-500">Nenhum pedido de alteração.</p>
      )}
      <div className="space-y-3">
        {lista.map((a) => (
          <div key={a.id} className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-start gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-gray-900">{a.cliente_nome ?? "Cliente"}</span>
                  <span className="font-mono text-xs text-gray-500">{fmtCnpj(a.cnpj)}</span>
                  <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold capitalize", STATUS_COR[a.status])}>{a.status}</span>
                </div>
                <p className="mt-1.5 text-sm text-gray-900"><b>{ROTULO_TIPO[a.tipo]}:</b> {a.tipo === "telefone" ? fmtTelBR(a.valor) : a.valor}</p>
                {a.detalhe && <p className="text-sm text-gray-600">Contato do síndico: {a.detalhe}</p>}
                <p className="mt-1 text-xs text-gray-500">Pedido por {a.email_login ?? "—"} em {fmtData(a.criado_em)}{a.decidido_em && ` · decidido em ${fmtData(a.decidido_em)}`}</p>
              </div>
              {a.status === "pendente" && (
                <div className="flex gap-2">
                  <button disabled={agindo === a.id} onClick={() => decidir(a, true)}
                    className="flex items-center gap-1.5 rounded-xl bg-[#1a6b2f] px-4 py-2 text-sm font-bold text-white hover:opacity-90 disabled:opacity-60">
                    <CheckCircle2 className="h-4 w-4" /> Aprovar
                  </button>
                  <button disabled={agindo === a.id} onClick={() => decidir(a, false)}
                    className="flex items-center gap-1.5 rounded-xl border border-red-200 px-4 py-2 text-sm font-bold text-red-600 hover:bg-red-50 disabled:opacity-60">
                    <XCircle className="h-4 w-4" /> Recusar
                  </button>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

// ─── Vínculos ────────────────────────────────────────────────────────────────
function AbaVinculos({ onMudou }: { onMudou: () => void }) {
  const [filtro, setFiltro] = useState<"pendente" | "aprovado" | "recusado" | "todos">("pendente");
  const buscar = useCallback(() => ponte("vinculos"), []);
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
    const { error } = await ponte("decidir", { id: v.id, aprovar });
    setAgindo(null);
    if (error) setAviso(`Não foi possível ${acao}: ${msgErro(error)}`);
    await recarregar(); onMudou();
  }
  async function revogar(v: VinculoRow) {
    if (!window.confirm(`Revogar o acesso de ${v.email_login} ao CNPJ ${fmtCnpj(v.cnpj)}? Ele perde o acesso na hora.`)) return;
    setAgindo(v.id); setAviso(null);
    const { error } = await ponte("revogar", { id: v.id });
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
  const buscar = useCallback(() => ponte("clientes"), []);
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
    const { error } = await ponte("salvar_cliente", { cnpj, nome, emails: lista });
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
  const buscar = useCallback(() => ponte("atividade"), []);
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
function AbaConversas({ onMudou }: { onMudou: () => void }) {
  const buscar = useCallback(() => ponte("caixa"), []);
  const { dados, carregando, erro, recarregar } = useLista<ConversaRow>(buscar);
  const [aberta, setAberta] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<"abertas" | "aguardando" | "chamados" | "todas">("abertas");

  // atualiza a lista sozinha enquanto a aba está aberta
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === "visible") void recarregar(); }, 15000);
    return () => clearInterval(t);
  }, [recarregar]);

  const lista = dados.filter((c) => filtro === "todas" || (filtro === "aguardando" ? c.status === "aguardando" : filtro === "chamados" ? !!c.evolucao : c.status !== "encerrada"));
  const aguardando = dados.filter((c) => c.status === "aguardando").length;

  return (
    <>
      <Topo carregando={carregando} onRecarregar={() => { void recarregar(); onMudou(); }}>
        {([["abertas", "Abertas"], ["aguardando", `Aguardando (${aguardando})`], ["chamados", `Chamados e solicitações (${dados.filter((c) => c.evolucao).length})`], ["todas", "Todas"]] as const).map(([f, rot]) => (
          <button key={f} onClick={() => setFiltro(f)}
            className={cn("rounded-full px-3 py-1 text-xs font-semibold", filtro === f ? "bg-gray-900 text-white" : "bg-white border border-gray-100 text-gray-600 hover:bg-gray-50")}>{rot}</button>
        ))}
      </Topo>
      {erro && <p className="mb-3 text-sm text-red-600">{erro}</p>}
      {!carregando && lista.length === 0 && (
        <p className="rounded-2xl border border-gray-100 bg-white p-6 text-center text-sm text-gray-500">Nenhuma conversa {filtro === "aguardando" ? "aguardando resposta" : "por aqui"}.</p>
      )}
      <div className="space-y-3">
        {lista.map((c) => (
          <div key={c.id} className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
            <button className="flex w-full flex-wrap items-start gap-3 text-left" onClick={() => setAberta(aberta === c.id ? null : c.id)}>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-gray-900">{c.cliente_nome ?? "Cliente"}</span>
                  <span className="font-mono text-xs text-gray-500">{fmtCnpj(c.cnpj)}</span>
                  <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold",
                    c.status === "aguardando" ? "bg-amber-100 text-amber-800" : c.status === "em_atendimento" ? "bg-blue-100 text-blue-800" : "bg-gray-200 text-gray-700")}>
                    {c.status === "aguardando" ? "Aguardando" : c.status === "em_atendimento" ? "Em atendimento" : "Encerrada"}
                  </span>
                  {c.protocolo && <span className="rounded-full bg-purple-100 px-2 py-0.5 text-[11px] font-bold text-purple-800">{c.protocolo}</span>}
                  {c.assunto && c.assunto !== "Conversa com a equipe" && <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-semibold text-gray-600">{c.assunto}</span>}
                  {c.card_origem_id && <span className="rounded-full bg-green-100 px-2 py-0.5 text-[11px] font-bold text-green-800">com card da logística</span>}
                </div>
                {c.ultima_msg && <p className="mt-1 truncate text-sm text-gray-600">{c.ultimo_autor === "equipe" ? "Você: " : c.ultimo_autor === "bot" ? "Bot: " : ""}{c.ultima_msg}</p>}
                <p className="mt-0.5 text-xs text-gray-400">{c.aberta_por_email ?? "—"} · {c.total} mensagens · atualizada {fmtData(c.atualizado_em)}</p>
              </div>
            </button>
            {aberta === c.id && <div className="mt-3"><ConversaPainel id={c.id} status={c.status} evolucao={c.evolucao} protocolo={c.protocolo} onMudou={() => { void recarregar(); onMudou(); }} /></div>}
          </div>
        ))}
      </div>
    </>
  );
}
