import { ponte } from "@/lib/portalPonte";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { supabase } from "@/lib/supabase";
import {
  Building2, Plus, Search, Phone, Mail, MapPin, Users,
  ChevronRight, X, Check, Pencil, Trash2, AlertCircle,
  FileText, Wrench, ChevronDown, ChevronUp, History, Loader2,
  ExternalLink, Upload, Download, CheckCircle2, AlertTriangle, GitMerge, TrendingUp, ClipboardCheck,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { AbaLtv, RankingLtv } from "@/components/painel/LtvClientes";
import { inserirLeadComOrigem } from "@/lib/origemLead";
import { MapaCliente } from "@/components/painel/MapaCliente";
import { ServicosDoCliente } from "@/components/painel/ServicosDoCliente";
import { PastaDriveCliente, SeloDrive } from "@/components/painel/PastaDriveCliente";
import { garantirPastaDrive } from "@/lib/campoRelatorio";
import { carregarRankingLtv } from "@/lib/ltv";
import { detectarDuplicados, ModalDuplicados, type InfoDuplicado, type ClienteDup } from "@/components/painel/DuplicadosClientes";

export const Route = createFileRoute("/painel/clientes")({
  // ?cliente=<id> abre o cadastro; &editar=1 já abre direto no formulário de edição (usado pela Máquina de Clientes)
  validateSearch: (s: Record<string, unknown>) => ({
    cliente: typeof s.cliente === "string" ? s.cliente : undefined,
    editar: s.editar === "1" || s.editar === 1 ? "1" : undefined,
  }),
  component: ClientesPage,
});

// ── Tipos ─────────────────────────────────────────────────────────────────────

interface Cliente {
  id: string;
  nome: string;
  cnpj: string | null;
  endereco: string | null;
  bairro: string | null;
  cidade: string;
  uf: string;
  cep: string | null;
  sindico: string | null;
  telefone: string | null;
  whatsapp: string | null;
  email: string | null;
  email_financeiro: string | null;
  telefone_financeiro: string | null;
  tipo_edificio: string | null;
  qtd_andares: number | null;
  qtd_portas_cf: number | null;
  perfil_tecnico: string | null;
  status: "ativo" | "inativo" | "prospect";
  data_ultima_vistoria: string | null;
  observacoes: string | null;
  criado_em: string;
  atualizado_em: string;
  drive_pasta_id?: string | null;
}

interface PropostaResumida {
  id: string;
  titulo: string;
  status: string;
  tipo_orcamento: string | null;
  valor_total: number | null;
  criado_em: string;
  enviado_logistica: boolean;
}

interface AtendimentoResumido {
  id: string;
  titulo: string;
  classificacao: string;
  status: string;
  data_agendada: string | null;
  responsaveis: string[];
}

const STATUS_CLIENTE: Record<string, { label: string; cor: string }> = {
  ativo:    { label: "Ativo",    cor: "bg-green-50 text-green-700 border-green-200" },
  prospect: { label: "Prospect", cor: "bg-blue-50 text-blue-700 border-blue-200" },
  inativo:  { label: "Inativo",  cor: "bg-gray-100 text-gray-500 border-gray-200" },
};

const STATUS_PROPOSTA: Record<string, string> = {
  criado:        "bg-gray-100 text-gray-500",
  enviado:       "bg-blue-50 text-blue-700",
  fechado:       "bg-green-50 text-green-700",
  descontinuado: "bg-red-50 text-red-600",
};

const STATUS_ATEND: Record<string, string> = {
  "Programado":    "bg-blue-50 text-blue-700",
  "Em andamento":  "bg-yellow-50 text-yellow-700",
  "Concluído":     "bg-green-50 text-green-700",
  "Cancelado":     "bg-red-50 text-red-600",
};

const TIPO_EDIFICIO = [
  "Residencial","Comercial","Hotel","Shopping","Hospital","Industrial","Escola","Condomínio Misto","Outro"
];

// ── Formulário de cliente ──────────────────────────────────────────────────────

const EMPTY_FORM = {
  nome: "", cnpj: "", endereco: "", bairro: "", cidade: "Rio de Janeiro", uf: "RJ",
  cep: "", sindico: "", telefone: "", whatsapp: "", email: "",
  email_financeiro: "", telefone_financeiro: "", tipo_edificio: "",
  qtd_andares: "", qtd_portas_cf: "", perfil_tecnico: "", status: "ativo" as const, data_ultima_vistoria: "", observacoes: "", status_manual: false,
};

type FormData = typeof EMPTY_FORM;

// ── Busca CNPJ ────────────────────────────────────────────────────────────────

function formatarCnpj(valor: string) {
  const n = valor.replace(/\D/g, "").slice(0, 14);
  return n
    .replace(/^(\d{2})(\d)/, "$1.$2")
    .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1/$2")
    .replace(/(\d{4})(\d)/, "$1-$2");
}

function FormCliente({
  inicial, onSalvar, onCancelar, salvando,
}: {
  inicial?: Partial<FormData>;
  onSalvar: (d: FormData) => void;
  onCancelar: () => void;
  salvando: boolean;
}) {
  const [form, setForm] = useState<FormData>({ ...EMPTY_FORM, ...inicial });
  const set = (k: keyof FormData, v: string) => setForm(f => ({ ...f, [k]: v, ...(k === "status" ? { status_manual: true } : {}) }));
  const [buscandoCnpj, setBuscandoCnpj] = useState(false);
  const [erroCnpj, setErroCnpj] = useState<string | null>(null);
  const cnpjRef = useRef<HTMLInputElement>(null);

  async function buscarCnpj(cnpjRaw: string) {
    const digits = cnpjRaw.replace(/\D/g, "");
    if (digits.length !== 14) return;
    setBuscandoCnpj(true);
    setErroCnpj(null);
    try {
      const res = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${digits}`);
      if (!res.ok) { setErroCnpj("CNPJ não encontrado na Receita Federal"); return; }
      const d = await res.json();

      // Monta endereço
      const logradouro = [d.logradouro, d.numero].filter(Boolean).join(", ");
      const complemento = d.complemento ? ` ${d.complemento}` : "";

      setForm(f => ({
        ...f,
        nome: f.nome || (d.razao_social ?? ""),
        cnpj: formatarCnpj(digits),
        endereco: logradouro + complemento || f.endereco,
        bairro: d.bairro || f.bairro,
        cep: d.cep ? d.cep.replace(/\D/g, "").replace(/(\d{5})(\d{3})/, "$1-$2") : f.cep,
        cidade: d.municipio || f.cidade,
        uf: d.uf || f.uf,
        email: f.email || (d.email ?? ""),
      }));
    } catch {
      setErroCnpj("Erro ao consultar Receita Federal");
    } finally {
      setBuscandoCnpj(false);
    }
  }

  function handleCnpjChange(e: React.ChangeEvent<HTMLInputElement>) {
    const formatado = formatarCnpj(e.target.value);
    set("cnpj", formatado);
    if (formatado.replace(/\D/g, "").length === 14) buscarCnpj(formatado);
  }

  return (
    <div className="space-y-5">
      {/* Dados principais */}
      <div>
        <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-gray-400">Dados do Condomínio / Cliente</p>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2">
            <label className="label-field">Nome / Razão Social *</label>
            <input className="input-field" value={form.nome} onChange={e => set("nome", e.target.value)} placeholder="Ex: Condomínio Edifício Alpha" />
          </div>
          <div>
            <label className="label-field flex items-center gap-1.5">
              CNPJ
              {buscandoCnpj && <Loader2 className="h-3 w-3 animate-spin text-[#1a6b2f]" />}
              {!buscandoCnpj && erroCnpj && <span className="text-xs font-normal text-red-500">{erroCnpj}</span>}
              {!buscandoCnpj && !erroCnpj && form.cnpj.replace(/\D/g, "").length === 14 && (
                <span className="text-xs font-normal text-green-600 flex items-center gap-0.5"><Check className="h-3 w-3" />preenchido</span>
              )}
            </label>
            <input
              ref={cnpjRef}
              className="input-field"
              value={form.cnpj}
              onChange={handleCnpjChange}
              placeholder="00.000.000/0001-00"
              maxLength={18}
            />
          </div>
          <div>
            <label className="label-field">Tipo de Edificação</label>
            <select className="input-field" value={form.tipo_edificio} onChange={e => set("tipo_edificio", e.target.value)}>
              <option value="">Selecione...</option>
              {TIPO_EDIFICIO.map(t => <option key={t}>{t}</option>)}
            </select>
          </div>
          <div>
            <label className="label-field">Andares</label>
            <input className="input-field" type="number" value={form.qtd_andares} onChange={e => set("qtd_andares", e.target.value)} placeholder="0" />
          </div>
          <div>
            <label className="label-field">Portas Corta-Fogo</label>
            <input className="input-field" type="number" value={form.qtd_portas_cf} onChange={e => set("qtd_portas_cf", e.target.value)} placeholder="0" />
          </div>
        </div>
      </div>

      {/* Endereço */}
      <div>
        <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-gray-400">Endereço</p>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2">
            <label className="label-field">Logradouro</label>
            <input className="input-field" value={form.endereco} onChange={e => set("endereco", e.target.value)} placeholder="Rua, Av., número" />
          </div>
          <div>
            <label className="label-field">Bairro</label>
            <input className="input-field" value={form.bairro} onChange={e => set("bairro", e.target.value)} placeholder="Bairro" />
          </div>
          <div>
            <label className="label-field">CEP</label>
            <input className="input-field" value={form.cep} onChange={e => set("cep", e.target.value)} placeholder="00000-000" />
          </div>
          <div>
            <label className="label-field">Cidade</label>
            <input className="input-field" value={form.cidade} onChange={e => set("cidade", e.target.value)} />
          </div>
          <div>
            <label className="label-field">UF</label>
            <input className="input-field" value={form.uf} onChange={e => set("uf", e.target.value)} maxLength={2} />
          </div>
        </div>
      </div>

      {/* Contatos */}
      <div>
        <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-gray-400">Contato Principal</p>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2">
            <label className="label-field">Síndico / Responsável</label>
            <input className="input-field" value={form.sindico} onChange={e => set("sindico", e.target.value)} placeholder="Nome do síndico" />
          </div>
          <div>
            <label className="label-field">Telefone</label>
            <input className="input-field" value={form.telefone} onChange={e => set("telefone", e.target.value)} placeholder="(21) 9 9999-9999" />
          </div>
          <div>
            <label className="label-field">WhatsApp</label>
            <input className="input-field" value={form.whatsapp} onChange={e => set("whatsapp", e.target.value)} placeholder="(21) 9 9999-9999" />
          </div>
          <div className="col-span-2">
            <label className="label-field">E-mail</label>
            <input className="input-field" type="email" value={form.email} onChange={e => set("email", e.target.value)} placeholder="email@condominio.com.br" />
          </div>
        </div>
      </div>

      {/* Contato financeiro */}
      <div>
        <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-gray-400">Contato Financeiro</p>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label-field">Telefone Financeiro</label>
            <input className="input-field" value={form.telefone_financeiro} onChange={e => set("telefone_financeiro", e.target.value)} placeholder="(21) 9 9999-9999" />
          </div>
          <div>
            <label className="label-field">E-mail Financeiro</label>
            <input className="input-field" type="email" value={form.email_financeiro} onChange={e => set("email_financeiro", e.target.value)} placeholder="financeiro@..." />
          </div>
        </div>
      </div>

      {/* Perfil técnico */}
      <div>
        <label className="label-field">Perfil Técnico</label>
        <input className="input-field" value={form.perfil_tecnico} onChange={e => set("perfil_tecnico", e.target.value)} placeholder="Ex: Alta pressão, hidrante, sprinkler..." />
      </div>

      {/* Status e última vistoria */}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label-field">Status</label>
          <select className="input-field" value={form.status} onChange={e => set("status", e.target.value as "ativo"|"inativo"|"prospect")}>
            <option value="ativo">Ativo</option>
            <option value="prospect">Prospect</option>
            <option value="inativo">Inativo</option>
          </select>
        </div>
        <div className="col-span-2 -mt-1">
          <label className="flex items-start gap-2 text-xs text-gray-600">
            <input type="checkbox" className="mt-0.5" checked={form.status_manual} onChange={e => setForm(f => ({ ...f, status_manual: e.target.checked }))} />
            <span><strong>Manter este status</strong> — o sistema não muda sozinho para inativo. Desmarcado, o status segue a atividade dos últimos 6 meses.</span>
          </label>
        </div>
        <div>
          <label className="label-field">Última Vistoria</label>
          <input className="input-field" type="date" value={form.data_ultima_vistoria} onChange={e => set("data_ultima_vistoria", e.target.value)} />
        </div>
      </div>

      <div>
        <label className="label-field">Observações</label>
        <textarea className="input-field min-h-[72px] resize-none" value={form.observacoes} onChange={e => set("observacoes", e.target.value)} placeholder="Notas internas sobre o cliente..." />
      </div>

      <div className="flex gap-2 pt-1">
        <button
          onClick={() => onSalvar(form)}
          disabled={salvando || !form.nome.trim()}
          className="flex-1 rounded-lg bg-[#1a6b2f] py-2.5 text-sm font-semibold text-white disabled:opacity-50 hover:bg-[#155a27] transition-colors"
        >
          {salvando ? "Salvando..." : "Salvar Cliente"}
        </button>
        <button onClick={onCancelar} className="rounded-lg border border-gray-200 px-4 py-2.5 text-sm font-medium text-gray-600 hover:bg-gray-50 transition-colors">
          Cancelar
        </button>
      </div>
    </div>
  );
}

// ── Card de Cliente (linha na lista) ──────────────────────────────────────────

function ClienteRow({ cliente, onEdit, onDelete, onClick, duplicado, onResolver, classe, ultima, ltvCarregado }: {
  cliente: Cliente;
  duplicado?: InfoDuplicado;
  onResolver?: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onClick: () => void;
  classe?: "A" | "B" | "C" | "-";
  ultima?: string | null;
  ltvCarregado?: boolean;
}) {
  // Tempo sem serviço: pela data do último serviço (nota fiscal / Conta Azul / serviços anteriores)
  const semServico = (() => {
    if (!ltvCarregado) return null;
    if (!ultima) return { txt: "Sem serviço registrado", cor: "text-gray-400" };
    const d = new Date(ultima.slice(0, 10) + "T12:00:00");
    const hoje = new Date();
    let meses = (hoje.getFullYear() - d.getFullYear()) * 12 + (hoje.getMonth() - d.getMonth());
    if (hoje.getDate() < d.getDate()) meses -= 1;
    const dias = Math.floor((hoje.getTime() - d.getTime()) / 86400000);
    const txt = meses < 1 ? `Último serviço há ${Math.max(dias, 0)} dia${dias === 1 ? "" : "s"}`
      : meses < 12 ? `Sem serviço há ${meses} ${meses === 1 ? "mês" : "meses"}`
      : `Sem serviço há ${Math.floor(meses / 12)} ano${Math.floor(meses / 12) > 1 ? "s" : ""}${meses % 12 ? ` e ${meses % 12} ${meses % 12 === 1 ? "mês" : "meses"}` : ""}`;
    return { txt: `${txt} · ${d.toLocaleDateString("pt-BR")}`, cor: meses < 6 ? "text-emerald-700" : meses < 12 ? "text-amber-700" : "text-red-600" };
  })();
  const st = STATUS_CLIENTE[cliente.status];
  const seloLtv = classe && classe !== "-" ? (
    <span title={`Classe ${classe} no LTV (curva ABC por receita)`}
      className={cn("inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[10px] font-bold sm:h-6 sm:px-2.5 sm:text-xs leading-none",
        classe === "A" ? "bg-emerald-100 text-emerald-700" : classe === "B" ? "bg-amber-100 text-amber-700" : "bg-gray-100 text-gray-500")}>LTV {classe}</span>
  ) : null;
  return (
    <div
      onClick={onClick}
      className="flex cursor-pointer items-center gap-3 rounded-xl border border-gray-100 bg-white px-3 py-3 shadow-sm sm:gap-4 sm:px-4 hover:border-[#1a6b2f]/30 hover:shadow-md transition-all"
    >
      <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-[#1a6b2f]/10 text-[#1a6b2f]">
        <Building2 className="h-5 w-5" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="truncate font-semibold text-gray-900">{cliente.nome}</p>
        <p className="truncate text-xs text-gray-500">
          {[cliente.bairro, cliente.cidade].filter(Boolean).join(" · ")}
          {cliente.tipo_edificio && ` · ${cliente.tipo_edificio}`}
        </p>
        {semServico && <p className={cn("truncate text-[11px] font-medium", semServico.cor)}>{semServico.txt}</p>}
        <span className="mt-1 flex flex-wrap items-center gap-1 sm:hidden">
          <span className={cn("inline-block rounded-full border px-2 py-0.5 text-[10px] font-medium", st.cor)}>{st.label}</span>
          <SeloDrive vinculado={!!cliente.drive_pasta_id} pasta={cliente.drive_pasta_id} />
          {seloLtv}
        </span>
        {duplicado && (
          <p className="mt-1 text-[11px] font-semibold text-amber-700">
            ⚠ Duplicado ({duplicado.motivos.map(m => m === "nome" ? "nome" : "CNPJ").join(" e ")}) · {duplicado.membros.length} cadastros
          </p>
        )}
      </div>
      <div className="flex flex-shrink-0 items-center gap-2">
        {duplicado && onResolver && (
          <button onClick={e => { e.stopPropagation(); onResolver(); }}
            className="flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-800 hover:bg-amber-100">
            <GitMerge className="h-3.5 w-3.5" /> Resolver
          </button>
        )}
        {cliente.sindico && (
          <span className="hidden text-xs text-gray-400 sm:block"><Users className="inline h-3 w-3 mr-1" />{cliente.sindico}</span>
        )}
        <span className={cn("hidden h-6 items-center rounded-full border px-2.5 text-xs font-medium leading-none sm:inline-flex", st.cor)}>{st.label}</span>
        <span className="hidden sm:inline-flex"><SeloDrive vinculado={!!cliente.drive_pasta_id} pasta={cliente.drive_pasta_id} className="h-6 !px-2.5 !py-0 !text-xs font-medium leading-none" /></span>
        {seloLtv && <span className="hidden sm:inline-flex">{seloLtv}</span>}
        <button onClick={e => { e.stopPropagation(); onEdit(); }} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700 transition-colors">
          <Pencil className="h-3.5 w-3.5" />
        </button>
        <button onClick={e => { e.stopPropagation(); onDelete(); }} className="rounded-lg p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-600 transition-colors">
          <Trash2 className="h-3.5 w-3.5" />
        </button>
        <ChevronRight className="hidden h-4 w-4 text-gray-300 sm:block" />
      </div>
    </div>
  );
}

type VendaCA = { id: string; numero: string | number | null; valor_total: number | string | null; status: string | null; data_emissao: string | null; data_vencimento: string | null; observacao: string | null };

// O status da venda vem do Conta Azul como JSON: {"nome":"FATURADO","descricao":"Faturado"}
function statusVenda(raw: string | null): string {
  if (!raw) return "";
  try { const o = JSON.parse(raw); return String(o?.nome ?? raw).toUpperCase(); } catch { return String(raw).toUpperCase(); }
}

// ── Painel lateral (detalhe do cliente) ───────────────────────────────────────

function PainelDetalhe({ cliente, onClose, onEdit, abaInicial }: {
  cliente: Cliente;
  onClose: () => void;
  onEdit: () => void;
  abaInicial?: "dados" | "crm" | "atendimentos" | "ltv" | "visitas" | "mapa";
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    const antes = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = antes; };
  }, [onClose]);
  const [propostas, setPropostas] = useState<PropostaResumida[]>([]);
  const [atendimentos, setAtendimentos] = useState<AtendimentoResumido[]>([]);
  const [aba, setAba] = useState<"dados"|"crm"|"atendimentos"|"ltv"|"visitas"|"mapa">(abaInicial ?? "dados");
  const [vendas, setVendas] = useState<VendaCA[]>([]);
  const [custos, setCustos] = useState<{ dia: string; valor: number; total_dia: number; n_clientes: number }[]>([]);
  const [criandoLead, setCriandoLead] = useState(false);
  const navigate = useNavigate();
  const st = STATUS_CLIENTE[cliente.status];

  async function criarCardCRM() {
    setCriandoLead(true);
    try {
      const endereco = [cliente.endereco, cliente.bairro, cliente.cidade && cliente.uf ? `${cliente.cidade} - ${cliente.uf}` : cliente.cidade, cliente.cep].filter(Boolean).join(", ");

      // Um cliente = um card em aberto: se já existe, abre o existente em vez de criar outro
      const cnpjLimpo = cliente.cnpj?.replace(/\D/g, "") || "";
      const { data: existentes } = cnpjLimpo
        ? await supabase.from("crm_leads").select("*").eq("cnpj", cnpjLimpo)
        : await supabase.from("crm_leads").select("*").ilike("empresa", cliente.nome);
      const aberto = ((existentes ?? []) as { id: string; etapa: string; arquivado?: boolean | null }[])
        .find((l) => !l.arquivado && l.etapa !== "fechado" && l.etapa !== "perdido");
      if (aberto) {
        navigate({ to: "/painel/crm", search: { lead: aberto.id } as never });
        return;
      }

      // Primeiro insert sem cliente_id (caso a coluna ainda não exista no banco)
      const { data: novoLead, error } = await inserirLeadComOrigem({
        origem: "base_clientes",
        nome: cliente.sindico || cliente.nome,
        empresa: cliente.nome,
        cnpj: cliente.cnpj?.replace(/\D/g, "") || "",
        telefone: cliente.telefone || cliente.whatsapp || "",
        email: cliente.email || "",
        etapa: "prospecto",
        endereco_fiscal: endereco,
        endereco_atendimento: endereco,
        observacoes: "",
      });

      if (error) {
        alert(`Erro ao criar card: ${error.message}`);
        return;
      }

      // Tenta vincular cliente_id se a coluna existir
      if (novoLead?.id) {
        await supabase.from("crm_leads").update({ cliente_id: cliente.id }).eq("id", novoLead.id);
      }

      navigate({ to: "/painel/crm" });
    } catch (e) {
      console.error("Erro ao criar lead:", e);
      alert("Erro inesperado ao criar card.");
    } finally {
      setCriandoLead(false);
    }
  }

  useEffect(() => {
    supabase.from("crm_propostas").select("id,titulo,status,tipo_orcamento,valor_total,criado_em,enviado_logistica")
      .eq("cliente_id", cliente.id).order("criado_em", { ascending: false })
      .then(({ data }) => setPropostas(data || []));

    supabase.from("atendimentos").select("id,titulo,classificacao,status,data_agendada,responsaveis")
      .eq("cliente_id", cliente.id).order("data_agendada", { ascending: false })
      .then(({ data }) => setAtendimentos(data || []));

    // Custo de deslocamento rateado (combustível, alimentação, pedágio) dos dias em que o cliente foi atendido
    supabase.from("custo_atendimento_dia").select("dia,valor,total_dia,n_clientes").eq("cliente_id", cliente.id)
      .order("dia", { ascending: false })
      .then(({ data }) => setCustos(((data ?? []) as { dia: string; valor: number | string; total_dia: number | string; n_clientes: number }[])
        .map(c => ({ ...c, valor: Number(c.valor), total_dia: Number(c.total_dia) }))));

    // Vendas do Conta Azul: casa por ID do CA, CNPJ (com ou sem máscara) ou nome exato
    (async () => {
      const cols = "id,numero,valor_total,status,data_emissao,data_vencimento,observacao";
      const digitos = (cliente.cnpj || "").replace(/\D/g, "");
      const consultas: PromiseLike<{ data: VendaCA[] | null }>[] = [];
      const cc = (cliente as unknown as { ca_cliente_id?: string | null }).ca_cliente_id;
      if (cc) consultas.push(supabase.from("ca_vendas").select(cols).eq("ca_cliente_id", cc) as never);
      if (digitos.length >= 11) consultas.push(supabase.from("ca_vendas").select(cols).in("cliente_documento", [digitos, cliente.cnpj || digitos]) as never);
      if (cliente.nome) consultas.push(supabase.from("ca_vendas").select(cols).ilike("cliente_nome", cliente.nome.replace(/[%_]/g, "")) as never);
      const res = await Promise.all(consultas);
      const mapa = new Map<string, VendaCA>();
      res.forEach(r => (r.data || []).forEach(v => mapa.set(v.id, v)));
      setVendas([...mapa.values()].sort((a, b) => (b.data_emissao || "").localeCompare(a.data_emissao || "")));
    })().catch(() => setVendas([]));
  }, [cliente.id, cliente.cnpj, cliente.nome]);

  const enderecoCompleto = [cliente.endereco, cliente.bairro, `${cliente.cidade}/${cliente.uf}`].filter(Boolean).join(", ");

  return (
    <div className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-gray-50">
      {/* Cabeçalho + abas (fixos no topo; o conteúdo rola embaixo) */}
      <div className="shrink-0 border-b border-gray-200 bg-white">
      <div className="mx-auto w-full max-w-5xl px-4 sm:px-6">
      <div className="flex items-start justify-between gap-3 py-4 sm:py-5">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <span className={cn("rounded-full border px-2 py-0.5 text-xs font-medium", st.cor)}>{st.label}</span>
            <SeloDrive vinculado={!!cliente.drive_pasta_id} pasta={cliente.drive_pasta_id} />
            {cliente.tipo_edificio && <span className="text-xs text-gray-400">{cliente.tipo_edificio}</span>}
          </div>
          <h2 className="text-xl font-bold leading-tight text-gray-900 sm:text-2xl">{cliente.nome}</h2>
          {enderecoCompleto && <p className="mt-1.5 text-sm text-gray-500"><MapPin className="mr-1 inline h-3.5 w-3.5" />{enderecoCompleto}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button onClick={onEdit} className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-50"><Pencil className="h-4 w-4" /><span className="hidden sm:inline">Editar</span></button>
          <button onClick={onClose} className="flex items-center gap-1.5 rounded-lg bg-[#1a6b2f] px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#15592a]"><X className="h-4 w-4" /><span className="hidden sm:inline">Fechar</span></button>
        </div>
      </div>

      {/* Abas */}
      <div className="-mx-4 flex overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden">
        {([["dados","Dados",FileText],["crm","CRM",ChevronRight],["atendimentos","Atend.",Wrench],["visitas","Visitas",ClipboardCheck],["mapa","Mapa",MapPin],["ltv","LTV",TrendingUp]] as const).map(([id, label, Icon]) => (
          <button key={id} onClick={() => setAba(id)}
            className={cn("flex shrink-0 items-center justify-center gap-1.5 px-4 py-3 text-sm font-medium transition-colors sm:px-5",
              aba === id ? "border-b-2 border-[#1a6b2f] text-[#1a6b2f]" : "text-gray-500 hover:text-gray-700"
            )}>
            <Icon className="h-3.5 w-3.5" />
            {label}
            {id === "crm" && propostas.length > 0 && <span className="rounded-full bg-blue-100 px-1.5 py-0.5 text-[10px] text-blue-700">{propostas.length}</span>}
            {id === "atendimentos" && atendimentos.length + vendas.length > 0 && <span className="rounded-full bg-green-100 px-1.5 py-0.5 text-[10px] text-green-700">{atendimentos.length + vendas.length}</span>}
          </button>
        ))}
      </div>

      </div>
      </div>

      {/* Conteúdo (centralizado, com largura confortável em qualquer tela) */}
      <div className="flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-5xl px-4 py-4 sm:px-6 sm:py-6">
      <div className={aba === "dados" ? "" : "rounded-xl border border-gray-100 bg-white p-4 shadow-sm sm:p-6"}>
        {aba === "dados" && (
          <div className="grid gap-4 md:grid-cols-2">
            {/* Contato */}
            {(cliente.sindico || cliente.telefone || cliente.whatsapp || cliente.email) && (
              <section className="rounded-xl border border-gray-100 bg-white p-4 shadow-sm">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-400">Contato Principal</p>
                <div className="space-y-1.5">
                  {cliente.sindico && <Row icon={<Users className="h-3.5 w-3.5" />} label="Síndico" value={cliente.sindico} />}
                  {cliente.telefone && <Row icon={<Phone className="h-3.5 w-3.5" />} label="Telefone" value={cliente.telefone} />}
                  {cliente.whatsapp && <Row icon={<Phone className="h-3.5 w-3.5" />} label="WhatsApp" value={cliente.whatsapp} />}
                  {cliente.email && <Row icon={<Mail className="h-3.5 w-3.5" />} label="E-mail" value={cliente.email} />}
                </div>
              </section>
            )}
            {(cliente.email_financeiro || cliente.telefone_financeiro) && (
              <section className="rounded-xl border border-gray-100 bg-white p-4 shadow-sm">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-400">Financeiro</p>
                <div className="space-y-1.5">
                  {cliente.telefone_financeiro && <Row icon={<Phone className="h-3.5 w-3.5" />} label="Tel. Financeiro" value={cliente.telefone_financeiro} />}
                  {cliente.email_financeiro && <Row icon={<Mail className="h-3.5 w-3.5" />} label="E-mail Financeiro" value={cliente.email_financeiro} />}
                </div>
              </section>
            )}
            {/* Técnico */}
            {(cliente.qtd_andares || cliente.qtd_portas_cf || cliente.data_ultima_vistoria || cliente.perfil_tecnico) && (
              <section className="rounded-xl border border-gray-100 bg-white p-4 shadow-sm">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-400">Dados Técnicos</p>
                <div className="space-y-1.5">
                  {cliente.perfil_tecnico && <Row icon={<Wrench className="h-3.5 w-3.5" />} label="Perfil Técnico" value={cliente.perfil_tecnico} />}
                  {cliente.qtd_andares && <Row icon={<Building2 className="h-3.5 w-3.5" />} label="Andares" value={String(cliente.qtd_andares)} />}
                  {cliente.qtd_portas_cf && <Row icon={<Wrench className="h-3.5 w-3.5" />} label="Portas CF" value={String(cliente.qtd_portas_cf)} />}
                  {cliente.data_ultima_vistoria && <Row icon={<History className="h-3.5 w-3.5" />} label="Última Vistoria" value={new Date(cliente.data_ultima_vistoria).toLocaleDateString("pt-BR")} />}
                </div>
              </section>
            )}
            {cliente.cnpj && (
              <section className="rounded-xl border border-gray-100 bg-white p-4 shadow-sm">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-400">Fiscal</p>
                <Row icon={<FileText className="h-3.5 w-3.5" />} label="CNPJ" value={cliente.cnpj} />
              </section>
            )}
            <section className="rounded-xl border border-gray-100 bg-white p-4 shadow-sm md:col-span-2">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-400">Backup no Google Drive</p>
              <PastaDriveCliente clienteId={cliente.id} />
            </section>
            {cliente.observacoes && (
              <section className="rounded-xl border border-gray-100 bg-white p-4 shadow-sm md:col-span-2">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-400">Observações</p>
                <p className="rounded-lg bg-gray-50 px-3 py-2.5 text-sm text-gray-600">{cliente.observacoes}</p>
              </section>
            )}
          </div>
        )}

        {aba === "crm" && (
          <div className="space-y-2">
            <button onClick={criarCardCRM} disabled={criandoLead}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-[#1a6b2f] px-4 py-2.5 text-sm font-medium text-[#1a6b2f] hover:bg-[#1a6b2f]/5 disabled:opacity-50 transition-colors">
              {criandoLead ? <Loader2 className="h-4 w-4 animate-spin" /> : <ExternalLink className="h-4 w-4" />}
              Criar card no CRM
            </button>
            {propostas.length === 0 && <p className="py-6 text-center text-sm text-gray-400">Nenhuma proposta vinculada</p>}
            {propostas.map(p => (
              <div key={p.id} className="rounded-lg border border-gray-100 bg-gray-50 px-3 py-2.5">
                <div className="flex items-start justify-between gap-2">
                  <p className="flex-1 text-sm font-medium text-gray-800">{p.titulo}</p>
                  <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs font-medium", STATUS_PROPOSTA[p.status] || "bg-gray-100 text-gray-500")}>{p.status}</span>
                </div>
                <div className="mt-1 flex items-center gap-3 text-xs text-gray-500">
                  {p.tipo_orcamento && <span>{p.tipo_orcamento}</span>}
                  {p.valor_total && <span className="font-medium text-gray-700">R$ {p.valor_total.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</span>}
                  {p.enviado_logistica && <span className="text-[#1a6b2f] font-medium">✓ Na logística</span>}
                </div>
                <p className="mt-1 text-[11px] text-gray-400">{new Date(p.criado_em).toLocaleDateString("pt-BR")}</p>
              </div>
            ))}
          </div>
        )}

        {aba === "ltv" && (
          <AbaLtv cliente={{ id: cliente.id, nome: cliente.nome, cnpj: cliente.cnpj, status: cliente.status, tipo_edificio: cliente.tipo_edificio, ca_cliente_id: (cliente as unknown as { ca_cliente_id?: string | null }).ca_cliente_id }}
            vendas={vendas} custoDeslocamento={custos.reduce((t, c) => t + c.valor, 0)} />
        )}

        {aba === "visitas" && <ServicosDoCliente clienteId={cliente.id} clienteNome={cliente.nome} />}

        {aba === "mapa" && <MapaCliente clienteId={cliente.id} clienteNome={cliente.nome} />}

        {aba === "atendimentos" && (
          <div className="space-y-2">
            {atendimentos.length === 0 && vendas.length === 0 && <p className="py-8 text-center text-sm text-gray-400">Nenhum atendimento registrado</p>}
            {custos.length > 0 && (
              <div className="rounded-lg border border-amber-100 bg-amber-50/60 px-3 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">Custo de deslocamento</p>
                  <p className="text-sm font-bold text-amber-800">{custos.reduce((t, c) => t + c.valor, 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</p>
                </div>
                <p className="mt-0.5 text-[11px] text-amber-700/80">Combustível, alimentação e pedágio do dia, divididos igualmente entre os clientes atendidos.</p>
                <div className="mt-1.5 space-y-0.5 text-xs text-gray-600">
                  {custos.slice(0, 6).map(c => (
                    <div key={c.dia} className="flex justify-between"><span>{new Date(c.dia + "T00:00:00").toLocaleDateString("pt-BR")} · {c.n_clientes} cliente{c.n_clientes !== 1 ? "s" : ""}</span><span className="tabular-nums">{c.valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</span></div>
                  ))}
                </div>
              </div>
            )}
            {vendas.length > 0 && (
              <p className="px-1 pt-1 text-[11px] font-semibold uppercase tracking-wide text-gray-400">
                Faturado no Conta Azul · {vendas.filter(v => statusVenda(v.status) === "FATURADO").length} vendas · {vendas.filter(v => statusVenda(v.status) === "FATURADO").reduce((t, v) => t + (Number(v.valor_total) || 0), 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
              </p>
            )}
            {vendas.map(v => (
              <div key={v.id} className={cn("rounded-lg border px-3 py-2.5", statusVenda(v.status) === "FATURADO" ? "border-emerald-100 bg-emerald-50/50" : "border-gray-100 bg-gray-50 opacity-80")}>
                <div className="flex items-start justify-between gap-2">
                  <p className="flex-1 text-sm font-medium text-gray-800">Venda {v.numero ?? ""}</p>
                  <span className="shrink-0 text-sm font-semibold text-emerald-700">{(Number(v.valor_total) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-gray-500">
                  <span className={cn("rounded-full px-2 py-0.5 font-medium", statusVenda(v.status) === "FATURADO" ? "bg-emerald-100 text-emerald-700" : statusVenda(v.status).includes("CANCEL") ? "bg-red-100 text-red-600" : "bg-amber-100 text-amber-700")}>{statusVenda(v.status) === "FATURADO" ? "Faturado" : statusVenda(v.status).includes("ORCAMENTO") ? "Orçamento (não conta como ativo)" : statusVenda(v.status) || "Venda"}</span>
                  {v.data_emissao && <span>{new Date(String(v.data_emissao).slice(0, 10) + "T00:00:00").toLocaleDateString("pt-BR")}</span>}
                </div>
                {v.observacao && !String(v.observacao).startsWith("{") && <p className="mt-1 line-clamp-2 text-xs text-gray-500">{v.observacao}</p>}
              </div>
            ))}
            {vendas.length > 0 && atendimentos.length > 0 && <p className="px-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-gray-400">Atendimentos</p>}
            {atendimentos.map(a => (
              <div key={a.id} className="rounded-lg border border-gray-100 bg-gray-50 px-3 py-2.5">
                <div className="flex items-start justify-between gap-2">
                  <p className="flex-1 text-sm font-medium text-gray-800">{a.titulo}</p>
                  <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs font-medium", STATUS_ATEND[a.status] || "bg-gray-100 text-gray-500")}>{a.status}</span>
                </div>
                <div className="mt-1 flex items-center gap-3 text-xs text-gray-500">
                  <span className="rounded-full bg-gray-200 px-2 py-0.5">{a.classificacao}</span>
                  {a.data_agendada && <span>{new Date(a.data_agendada + "T00:00:00").toLocaleDateString("pt-BR")}</span>}
                  {a.responsaveis?.length > 0 && <span>{a.responsaveis.join(", ")}</span>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      </div>
      </div>
    </div>
  );
}

function Row({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="text-gray-400">{icon}</span>
      <span className="w-28 shrink-0 text-xs text-gray-400">{label}</span>
      <span className="min-w-0 truncate text-gray-700">{value}</span>
    </div>
  );
}

// ── Importação CSV ─────────────────────────────────────────────────────────────

interface ImportRow {
  nome: string;
  cnpj: string | null;
  email: string | null;
  telefone: string | null;
  cep: string | null;
  uf: string;
  cidade: string;
  endereco: string | null;
  bairro: string | null;
  sindico: string | null;
  status: "ativo" | "inativo" | "prospect";
}

function parseCSVContaAzul(text: string): { rows: ImportRow[]; erros: string[] } {
  const lines = text.split(/\r?\n/).filter(l => l.trim());
  if (lines.length < 2) return { rows: [], erros: ["Arquivo vazio ou sem dados."] };

  // Parse CSV respeitando aspas e ponto-e-vírgula como separador
  function parseLine(line: string): string[] {
    const cols: string[] = [];
    let cur = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') { cur += '"'; i++; }
        else inQuotes = !inQuotes;
      } else if (ch === ";" && !inQuotes) {
        cols.push(cur.trim()); cur = "";
      } else {
        cur += ch;
      }
    }
    cols.push(cur.trim());
    return cols;
  }

  const header = parseLine(lines[0]).map(h => h.toLowerCase().trim());
  const idx = (name: string) => header.findIndex(h => h.includes(name.toLowerCase()));

  // Mapeamento de colunas do Conta Azul
  const iNome        = idx("nome");
  const iRazao       = idx("razão social");
  const iCnpj        = idx("cnpj");
  const iEmail       = idx("email principal");
  const iTel         = idx("telefone principal");
  const iCep         = idx("cep");
  const iEstado      = idx("estado");
  const iCidade      = idx("cidade");
  const iEnd         = idx("endereço");
  const iNum         = idx("número");
  const iBairro      = idx("bairro");
  const iContato     = idx("nome contato");
  const iStatus      = idx("status");

  const rows: ImportRow[] = [];
  const erros: string[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = parseLine(lines[i]);
    if (cols.every(c => !c)) continue; // linha vazia

    const nome = (cols[iNome] || cols[iRazao] || "").replace(/^"|"$/g, "").trim();
    if (!nome) { erros.push(`Linha ${i + 1}: nome vazio, ignorada.`); continue; }

    const cnpjRaw = iCnpj >= 0 ? (cols[iCnpj] || "").trim() : "";
    // Normaliza CNPJ: mantém só dígitos e reformata
    const cnpjDigits = cnpjRaw.replace(/\D/g, "");
    const cnpj = cnpjDigits.length === 14
      ? cnpjDigits.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5")
      : (cnpjRaw || null);

    const enderecoParts = [
      iEnd >= 0 ? (cols[iEnd] || "").trim() : "",
      iNum >= 0 ? (cols[iNum] || "").trim() : "",
    ].filter(Boolean);

    const statusRaw = (iStatus >= 0 ? cols[iStatus] || "" : "").toLowerCase();
    const status: "ativo" | "inativo" | "prospect" =
      statusRaw === "inativado" || statusRaw === "inativo" ? "inativo" :
      statusRaw === "prospect" ? "prospect" : "ativo";

    rows.push({
      nome,
      cnpj,
      email: iEmail >= 0 ? (cols[iEmail] || null) : null,
      telefone: iTel >= 0 ? (cols[iTel] || null) : null,
      cep: iCep >= 0 ? (cols[iCep] || null) : null,
      uf: iEstado >= 0 ? (cols[iEstado] || "RJ") : "RJ",
      cidade: iCidade >= 0 ? (cols[iCidade] || "Rio de Janeiro") : "Rio de Janeiro",
      endereco: enderecoParts.join(", ") || null,
      bairro: iBairro >= 0 ? (cols[iBairro] || null) : null,
      sindico: iContato >= 0 ? (cols[iContato] || null) : null,
      status,
    });
  }

  return { rows, erros };
}

function ModalImportacao({ onFechar, onImportado }: { onFechar: () => void; onImportado: () => void }) {
  const [etapa, setEtapa] = useState<"upload" | "preview" | "importando" | "concluido">("upload");
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [errosCSV, setErrosCSV] = useState<string[]>([]);
  const [progresso, setProgresso] = useState(0);
  const [importados, setImportados] = useState(0);
  const [falhas, setFalhas] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  function handleArquivo(file: File) {
    const reader = new FileReader();
    reader.onload = e => {
      const text = e.target?.result as string;
      const { rows: r, erros } = parseCSVContaAzul(text);
      setRows(r);
      setErrosCSV(erros);
      setEtapa("preview");
    };
    reader.readAsText(file, "UTF-8");
  }

  async function importar() {
    setEtapa("importando");
    setProgresso(0);
    setFalhas([]);
    let ok = 0;
    const errs: string[] = [];
    const BATCH = 50;

    for (let i = 0; i < rows.length; i += BATCH) {
      const lote = rows.slice(i, i + BATCH).map(r => ({
        nome: r.nome,
        cnpj: r.cnpj,
        email: r.email,
        telefone: r.telefone,
        cep: r.cep,
        uf: r.uf,
        cidade: r.cidade,
        endereco: r.endereco,
        bairro: r.bairro,
        sindico: r.sindico,
        status: r.status,
        whatsapp: null,
        email_financeiro: null,
        telefone_financeiro: null,
        tipo_edificio: null,
        qtd_andares: null,
        qtd_portas_cf: null,
        data_ultima_vistoria: null,
        observacoes: null,
      }));

      const { error } = await supabase.from("clientes").insert(lote);
      if (error) {
        // Tenta inserir um a um para identificar o problemático
        for (const row of lote) {
          const { error: e2 } = await supabase.from("clientes").insert(row);
          if (e2) errs.push(`"${row.nome}": ${e2.message}`);
          else ok++;
        }
      } else {
        ok += lote.length;
      }
      setProgresso(Math.min(i + BATCH, rows.length));
      setImportados(ok);
    }

    setFalhas(errs);
    setEtapa("concluido");
    onImportado();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-2xl rounded-2xl bg-white shadow-xl flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-gray-100 px-6 py-4">
          <div className="flex items-center gap-3">
            <Upload className="h-5 w-5 text-[#1a6b2f]" />
            <h2 className="text-base font-semibold text-gray-900">Importar Clientes (CSV)</h2>
          </div>
          <button onClick={onFechar} className="rounded-lg p-1.5 hover:bg-gray-100">
            <X className="h-5 w-5 text-gray-500" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {/* ETAPA: Upload */}
          {etapa === "upload" && (
            <div className="flex flex-col items-center gap-6">
              <div className="rounded-xl border-2 border-dashed border-gray-200 bg-gray-50 p-10 text-center w-full"
                onDragOver={e => e.preventDefault()}
                onDrop={e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) handleArquivo(f); }}>
                <Upload className="mx-auto h-10 w-10 text-gray-300 mb-3" />
                <p className="text-sm font-medium text-gray-700">Arraste o arquivo CSV ou clique para selecionar</p>
                <p className="text-xs text-gray-400 mt-1">Formato exportado do Conta Azul (separador ponto-e-vírgula)</p>
                <button
                  onClick={() => inputRef.current?.click()}
                  className="mt-4 rounded-lg bg-[#1a6b2f] px-5 py-2 text-sm font-medium text-white hover:bg-[#155a27]">
                  Selecionar arquivo
                </button>
                <input ref={inputRef} type="file" accept=".csv,.txt" className="hidden"
                  onChange={e => { const f = e.target.files?.[0]; if (f) handleArquivo(f); }} />
              </div>

              <div className="w-full rounded-xl border border-amber-100 bg-amber-50 p-4">
                <p className="text-xs font-semibold text-amber-800 mb-2">Colunas esperadas do Conta Azul:</p>
                <p className="text-xs text-amber-700 leading-relaxed">
                  Nome, Razão Social, CNPJ, Email principal, Telefone principal, CEP, Estado, Cidade, Endereço, Número, Bairro, Nome Contato, Status
                </p>
              </div>
            </div>
          )}

          {/* ETAPA: Preview */}
          {etapa === "preview" && (
            <div className="flex flex-col gap-4">
              <div className="flex items-center gap-3 rounded-xl border border-green-100 bg-green-50 p-4">
                <CheckCircle2 className="h-5 w-5 text-green-600 shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-green-800">{rows.length} cliente{rows.length !== 1 ? "s" : ""} identificado{rows.length !== 1 ? "s" : ""}</p>
                  {errosCSV.length > 0 && <p className="text-xs text-green-700 mt-0.5">{errosCSV.length} linha{errosCSV.length !== 1 ? "s" : ""} ignorada{errosCSV.length !== 1 ? "s" : ""}</p>}
                </div>
              </div>

              {errosCSV.length > 0 && (
                <div className="rounded-xl border border-amber-100 bg-amber-50 p-3">
                  <p className="text-xs font-semibold text-amber-800 mb-1">Linhas ignoradas:</p>
                  {errosCSV.slice(0, 5).map((e, i) => <p key={i} className="text-xs text-amber-700">{e}</p>)}
                  {errosCSV.length > 5 && <p className="text-xs text-amber-600">… e mais {errosCSV.length - 5}</p>}
                </div>
              )}

              {/* Tabela preview */}
              <div className="overflow-x-auto rounded-xl border border-gray-200">
                <table className="w-full text-xs">
                  <thead className="bg-gray-50">
                    <tr>
                      {["Nome", "CNPJ", "Cidade/UF", "Email", "Status"].map(h => (
                        <th key={h} className="px-3 py-2 text-left font-medium text-gray-500">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {rows.slice(0, 20).map((r, i) => (
                      <tr key={i} className="hover:bg-gray-50">
                        <td className="px-3 py-2 font-medium text-gray-800 max-w-[180px] truncate">{r.nome}</td>
                        <td className="px-3 py-2 text-gray-500">{r.cnpj || "—"}</td>
                        <td className="px-3 py-2 text-gray-500">{[r.cidade, r.uf].filter(Boolean).join(" - ")}</td>
                        <td className="px-3 py-2 text-gray-500 max-w-[160px] truncate">{r.email || "—"}</td>
                        <td className="px-3 py-2">
                          <span className={cn("rounded-full px-2 py-0.5 text-xs",
                            r.status === "ativo" ? "bg-green-50 text-green-700" :
                            r.status === "inativo" ? "bg-gray-100 text-gray-500" :
                            "bg-blue-50 text-blue-700")}>
                            {r.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {rows.length > 20 && (
                  <div className="px-3 py-2 text-center text-xs text-gray-400 border-t border-gray-100">
                    … e mais {rows.length - 20} cliente{rows.length - 20 !== 1 ? "s" : ""}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ETAPA: Importando */}
          {etapa === "importando" && (
            <div className="flex flex-col items-center gap-6 py-8">
              <Loader2 className="h-10 w-10 animate-spin text-[#1a6b2f]" />
              <div className="text-center">
                <p className="text-sm font-semibold text-gray-800">Importando clientes...</p>
                <p className="text-xs text-gray-500 mt-1">{progresso} de {rows.length} processados</p>
              </div>
              <div className="w-full max-w-sm rounded-full bg-gray-100 h-2">
                <div className="h-2 rounded-full bg-[#1a6b2f] transition-all"
                  style={{ width: `${rows.length ? (progresso / rows.length) * 100 : 0}%` }} />
              </div>
            </div>
          )}

          {/* ETAPA: Concluído */}
          {etapa === "concluido" && (
            <div className="flex flex-col items-center gap-4 py-6">
              <CheckCircle2 className="h-12 w-12 text-green-500" />
              <div className="text-center">
                <p className="text-base font-semibold text-gray-900">Importação concluída!</p>
                <p className="text-sm text-gray-500 mt-1">
                  <span className="text-green-700 font-medium">{importados}</span> cliente{importados !== 1 ? "s" : ""} importado{importados !== 1 ? "s" : ""}
                  {falhas.length > 0 && <span className="text-red-600"> · {falhas.length} com erro</span>}
                </p>
              </div>
              {falhas.length > 0 && (
                <div className="w-full rounded-xl border border-red-100 bg-red-50 p-3">
                  <p className="text-xs font-semibold text-red-800 mb-1 flex items-center gap-1">
                    <AlertTriangle className="h-3.5 w-3.5" /> Erros:
                  </p>
                  {falhas.slice(0, 8).map((e, i) => <p key={i} className="text-xs text-red-700">{e}</p>)}
                  {falhas.length > 8 && <p className="text-xs text-red-500">… e mais {falhas.length - 8}</p>}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-3 border-t border-gray-100 px-6 py-4">
          {etapa === "upload" && (
            <button onClick={onFechar} className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">
              Cancelar
            </button>
          )}
          {etapa === "preview" && (
            <>
              <button onClick={() => setEtapa("upload")} className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">
                Voltar
              </button>
              <button
                onClick={importar}
                disabled={rows.length === 0}
                className="flex items-center gap-2 rounded-lg bg-[#1a6b2f] px-5 py-2 text-sm font-semibold text-white hover:bg-[#155a27] disabled:opacity-50">
                <Upload className="h-4 w-4" />
                Importar {rows.length} cliente{rows.length !== 1 ? "s" : ""}
              </button>
            </>
          )}
          {etapa === "concluido" && (
            <button onClick={onFechar} className="rounded-lg bg-[#1a6b2f] px-5 py-2 text-sm font-semibold text-white hover:bg-[#155a27]">
              Fechar
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Página principal ───────────────────────────────────────────────────────────

function ClientesPage() {
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [busca, setBusca] = useState("");
  const [filtroStatus, setFiltroStatus] = useState<string>("todos");
  // Clientes com contrato ativo: ids (contratos do sistema) e nomes normalizados (contratos do Conta Azul)
  const [classeLtv, setClasseLtv] = useState<Record<string, { classe: "A" | "B" | "C" | "-"; ultima: string | null }>>({});
  const [contrAtivos, setContrAtivos] = useState<{ ids: Set<string>; nomes: Set<string> }>({ ids: new Set(), nomes: new Set() });

  const [modalAberto, setModalAberto] = useState(false);
  const [editando, setEditando] = useState<Cliente | null>(null);
  const [salvando, setSalvando] = useState(false);

  const [clienteSelecionado, setClienteSelecionado] = useState<Cliente | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [modalImportacao, setModalImportacao] = useState(false);
  const [resolvendo, setResolvendo] = useState<InfoDuplicado | null>(null);
  const [visao, setVisao] = useState<"lista" | "ltv">("lista");
  const [abaInicial, setAbaInicial] = useState<"dados" | "ltv">("dados");

  const carregar = useCallback(async () => {
    setCarregando(true);
    const { data, error } = await supabase
      .from("clientes")
      .select("*")
      .order("nome");
    if (error) setErro(error.message);
    else setClientes(data || []);
    setCarregando(false);
    // Classe LTV (A/B/C) de cada cliente, em segundo plano
    if (data?.length) carregarRankingLtv(data as never).then(r => {
      const m: Record<string, { classe: "A" | "B" | "C" | "-"; ultima: string | null }> = {};
      r.linhas.forEach(l => { m[l.cliente_id] = { classe: l.classe, ultima: l.ultima }; });
      setClasseLtv(m);
    }).catch(() => {});
    // Contratos ativos (mesma regra da aba Contratos da Logística: não desativado e não encerrado/cancelado)
    try {
      const norm = (t: string) => (t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
      const encerrado = (st: string) => /cancel|encerr|inativ|rescind|finaliz|expir/i.test(st || "");
      const [ca, ct, op] = await Promise.all([
        supabase.from("ca_contratos").select("id, cliente_nome, status").limit(2000),
        supabase.from("contratos").select("id, cliente_id, status").limit(2000),
        supabase.from("logistica_contratos").select("ref, em_atividade"),
      ]);
      const desativado = new Set((op.data ?? []).filter((o: any) => o.em_atividade === false).map((o: any) => o.ref));
      const ids = new Set<string>(); const nomes = new Set<string>();
      (ct.data ?? []).forEach((c: any) => { if (c.cliente_id && c.status === "ativo" && !desativado.has(`ct:${c.id}`)) ids.add(c.cliente_id); });
      (ca.data ?? []).forEach((c: any) => { if (c.cliente_nome && !encerrado(String(c.status ?? "")) && !desativado.has(`ca:${c.id}`)) nomes.add(norm(c.cliente_nome)); });
      setContrAtivos({ ids, nomes });
    } catch { /* sem acesso aos contratos: o filtro fica vazio */ }
  }, []);

  useEffect(() => { carregar(); }, [carregar]);

  const salvar = async (form: FormData) => {
    if (!form.nome.trim()) return;
    setSalvando(true);
    setErro(null);
    const payload = {
      nome: form.nome.trim(),
      cnpj: form.cnpj || null,
      endereco: form.endereco || null,
      bairro: form.bairro || null,
      cidade: form.cidade || "Rio de Janeiro",
      uf: form.uf || "RJ",
      cep: form.cep || null,
      sindico: form.sindico || null,
      telefone: form.telefone || null,
      whatsapp: form.whatsapp || null,
      email: form.email || null,
      email_financeiro: form.email_financeiro || null,
      telefone_financeiro: form.telefone_financeiro || null,
      tipo_edificio: form.tipo_edificio || null,
      qtd_andares: form.qtd_andares ? parseInt(form.qtd_andares) : null,
      qtd_portas_cf: form.qtd_portas_cf ? parseInt(form.qtd_portas_cf) : null,
      perfil_tecnico: form.perfil_tecnico || null,
      status: form.status,
      data_ultima_vistoria: form.data_ultima_vistoria || null,
      observacoes: form.observacoes || null,
    };

    // status_manual só existe depois da migration 20261216; sem ela, salva sem o campo
    const salvarCom = (p: Record<string, unknown>) => editando
      ? supabase.from("clientes").update(p).eq("id", editando.id).select("id")
      : supabase.from("clientes").insert(p).select("id");
    let { data: salvos, error } = await salvarCom({ ...payload, status_manual: form.status_manual });
    if (error && /status_manual/i.test(error.message)) ({ data: salvos, error } = await salvarCom(payload));

    if (error) {
      setErro(error.message);
    } else {
      // espelha no portal do cliente (só admin tem permissão; os demais ficam para a sincronização automática)
      const cnpjSalvo = (form.cnpj ?? "").replace(/\D/g, "");
      if (cnpjSalvo) void ponte("sincronizar", { cnpj: cnpjSalvo });
      // backup no Drive: com CNPJ válido, localiza a pasta do cliente ou cria uma (o resultado aparece no card do cliente)
      const idSalvo = editando?.id ?? (salvos as { id: string }[] | null)?.[0]?.id;
      if (cnpjSalvo.length === 14 && idSalvo) void garantirPastaDrive(idSalvo);
      setModalAberto(false);
      setEditando(null);
      await carregar();
    }
    setSalvando(false);
  };

  const excluir = async (id: string) => {
    if (!confirm("Excluir este cliente? Propostas e atendimentos vinculados não serão excluídos.")) return;
    const { error } = await supabase.from("clientes").delete().eq("id", id);
    if (error) setErro(error.message);
    else {
      if (clienteSelecionado?.id === id) setClienteSelecionado(null);
      await carregar();
    }
  };

  const exportarCsv = () => {
    const cols: [string, (c: Cliente) => string | null | undefined][] = [
      ["id", c => c.id], ["nome", c => c.nome], ["cnpj", c => c.cnpj], ["endereco", c => c.endereco], ["bairro", c => c.bairro],
      ["cidade", c => c.cidade], ["uf", c => c.uf], ["cep", c => c.cep], ["status", c => c.status], ["drive_pasta_id", c => c.drive_pasta_id],
    ];
    const celula = (v: string | null | undefined) => `"${(v ?? "").replace(/"/g, '""')}"`;
    const csv = [cols.map(([n]) => n).join(";"), ...clientes.map(c => cols.map(([, f]) => celula(f(c))).join(";"))].join("\n");
    const url = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = `clientes-portibras-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  const duplicados = useMemo(() => detectarDuplicados(clientes as unknown as ClienteDup[]), [clientes]);
  const gruposDup = useMemo(() => new Set([...duplicados.values()].map(i => i.grupo)).size, [duplicados]);

  const normNome = (t: string) => (t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  const temContrato = (c: Cliente) => contrAtivos.ids.has(c.id) || contrAtivos.nomes.has(normNome(c.nome));
  const qtdContrato = useMemo(() => clientes.filter(temContrato).length, [clientes, contrAtivos]); // eslint-disable-line react-hooks/exhaustive-deps

  const filtrados = clientes.filter(c => {
    const ok = filtroStatus === "todos"
      || (filtroStatus === "duplicados" ? duplicados.has(c.id)
        : filtroStatus === "contrato" ? temContrato(c) : c.status === filtroStatus);
    const buscarEm = [c.nome, c.bairro, c.cidade, c.sindico, c.cnpj].join(" ").toLowerCase();
    return ok && buscarEm.includes(busca.toLowerCase());
  }).sort((a, b) => filtroStatus === "duplicados"
    ? (duplicados.get(a.id)!.grupo).localeCompare(duplicados.get(b.id)!.grupo) || a.nome.localeCompare(b.nome)
    : 0);

  const abrirNovo = () => { setEditando(null); setModalAberto(true); };
  const abrirEditar = (c: Cliente) => { setEditando(c); setModalAberto(true); };

  // Chegou por link da Máquina de Clientes: abre o cliente indicado (uma vez)
  const busca0 = Route.useSearch();
  const abriuLink = useRef<string | null>(null);
  useEffect(() => {
    if (!busca0.cliente || abriuLink.current === busca0.cliente || clientes.length === 0) return;
    const c = clientes.find((x) => x.id === busca0.cliente);
    abriuLink.current = busca0.cliente;
    if (!c) return;
    setAbaInicial("dados");
    setClienteSelecionado(c);
    if (busca0.editar) abrirEditar(c);
  }, [busca0.cliente, busca0.editar, clientes]);
  const fecharModal = () => { setModalAberto(false); setEditando(null); };

  return (
    <div className="flex h-screen overflow-hidden bg-gray-50">
      {/* Lista */}
      <div className="flex flex-1 flex-col overflow-hidden">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 bg-white px-4 py-4 sm:gap-4 sm:px-6">
          <div>
            <h1 className="text-lg font-bold text-gray-900">Banco de Clientes</h1>
            <p className="text-xs text-gray-500">{clientes.length} cliente{clientes.length !== 1 ? "s" : ""} cadastrado{clientes.length !== 1 ? "s" : ""}{gruposDup > 0 && <span className="font-semibold text-amber-700"> · {gruposDup} grupo{gruposDup !== 1 ? "s" : ""} de duplicados</span>}</p>
          </div>
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <div className="flex w-full rounded-lg border border-gray-200 bg-gray-50 p-0.5 sm:w-auto">
              {([["lista", "Clientes"], ["ltv", "LTV"]] as const).map(([k, rot]) => (
                <button key={k} onClick={() => setVisao(k)} className={cn("flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition-colors sm:flex-none", visao === k ? "bg-white text-[#1a6b2f] shadow-sm" : "text-gray-500 hover:text-gray-700")}>{rot}</button>
              ))}
            </div>
            <button
              onClick={() => setModalImportacao(true)}
              className="flex items-center gap-2 whitespace-nowrap rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors sm:px-4"
            >
              <Upload className="h-4 w-4 text-gray-500" />
              <span><span className="hidden sm:inline">Importar </span>CSV</span>
            </button>
            <button
              onClick={exportarCsv}
              className="flex items-center gap-2 whitespace-nowrap rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors sm:px-4"
              title="Baixar a lista de clientes (nome, CNPJ, endereço, status, pasta do Drive)"
            >
              <Download className="h-4 w-4 text-gray-500" />
              <span><span className="hidden sm:inline">Exportar </span>CSV</span>
            </button>
            <button
              onClick={abrirNovo}
              className="flex items-center gap-2 whitespace-nowrap rounded-lg bg-[#1a6b2f] px-3 py-2.5 text-sm font-semibold text-white hover:bg-[#155a27] transition-colors sm:px-4"
            >
              <Plus className="h-4 w-4" />
              Novo Cliente
            </button>
          </div>
        </div>

        {visao === "lista" && (<>
        {/* Filtros */}
        <div className="flex flex-wrap items-center gap-2 border-b border-gray-100 bg-white px-4 py-3 sm:flex-nowrap sm:gap-3 sm:px-6">
          <div className="relative w-full sm:max-w-sm sm:flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              className="w-full rounded-lg border border-gray-200 bg-gray-50 py-2 pl-9 pr-3 text-sm focus:border-[#1a6b2f] focus:bg-white focus:outline-none"
              placeholder="Buscar cliente, bairro, síndico..."
              value={busca}
              onChange={e => setBusca(e.target.value)}
            />
          </div>
          <div className="-mx-4 flex min-w-0 gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {(["todos","ativo","prospect","inativo"] as const).map(s => (
            <button key={s} onClick={() => setFiltroStatus(s)}
              className={cn("shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition-colors capitalize",
                filtroStatus === s ? "bg-[#1a6b2f] text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
              )}>
              {s === "todos" ? "Todos" : STATUS_CLIENTE[s]?.label || s}
              <span className={cn("ml-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums", filtroStatus === s ? "bg-white/25 text-white" : "bg-white text-gray-700")}>
                {s === "todos" ? clientes.length : clientes.filter(c => c.status === s).length}
              </span>
            </button>
          ))}
          <button onClick={() => setFiltroStatus("contrato")}
            title="Clientes com contrato ativo (sistema + Conta Azul)"
            className={cn("flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
              filtroStatus === "contrato" ? "bg-blue-600 text-white" : "bg-blue-50 text-blue-700 hover:bg-blue-100")}>
            <FileText className="h-3 w-3" /> Contrato
            <span className={cn("ml-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums", filtroStatus === "contrato" ? "bg-white/25 text-white" : "bg-white text-gray-700")}>{qtdContrato}</span>
          </button>
          <button onClick={() => setFiltroStatus("duplicados")}
            className={cn("flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
              filtroStatus === "duplicados" ? "bg-amber-500 text-white"
                : duplicados.size > 0 ? "bg-amber-100 text-amber-800 hover:bg-amber-200" : "bg-gray-100 text-gray-600 hover:bg-gray-200")}>
            <AlertTriangle className="h-3 w-3" /> Duplicados
            <span className={cn("ml-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums", filtroStatus === "duplicados" ? "bg-white/25 text-white" : "bg-white text-gray-700")}>{duplicados.size}</span>
          </button>
          </div>
        </div>

        </>)}

        {/* Erro */}
        {erro && (
          <div className="mx-4 mt-3 flex items-center gap-2 rounded-lg border border-red-200 sm:mx-6 bg-red-50 px-3 py-2.5 text-sm text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{erro}</span>
            <button onClick={() => setErro(null)} className="ml-auto"><X className="h-4 w-4" /></button>
          </div>
        )}

        {visao === "ltv" ? (
          <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6">
            <RankingLtv clientes={clientes as never} onAbrir={(id) => { const c = clientes.find(x => x.id === id); if (c) { setAbaInicial("ltv"); setClienteSelecionado(c); } }} />
          </div>
        ) : (
        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6">
          {carregando ? (
            <div className="flex items-center justify-center py-16 text-sm text-gray-400">Carregando...</div>
          ) : filtrados.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-gray-400">
              <Building2 className="h-12 w-12 mb-3 opacity-30" />
              <p className="text-sm font-medium">{filtroStatus === "duplicados" ? "Nenhum duplicado encontrado 🎉" : filtroStatus === "contrato" ? "Nenhum cliente com contrato ativo" : "Nenhum cliente encontrado"}</p>
              <p className="text-xs mt-1">{filtroStatus === "duplicados" ? "Comparamos nome (sem acentos, LTDA, S.A.) e CNPJ." : 'Clique em "Novo Cliente" para cadastrar'}</p>
            </div>
          ) : (
            <div className="space-y-2">
              {filtrados.map(c => (
                <ClienteRow
                  key={c.id}
                  cliente={c}
                  onEdit={() => abrirEditar(c)}
                  onDelete={() => excluir(c.id)}
                  duplicado={duplicados.get(c.id)}
                  classe={classeLtv[c.id]?.classe}
                  ultima={classeLtv[c.id]?.ultima}
                  ltvCarregado={c.id in classeLtv}
                  onResolver={() => setResolvendo(duplicados.get(c.id)!)}
                  onClick={() => { setAbaInicial("dados"); setClienteSelecionado(clienteSelecionado?.id === c.id ? null : c); }}
                />
              ))}
            </div>
          )}
        </div>
        )}
      </div>

      {/* Painel detalhe */}
      {clienteSelecionado && (
        <PainelDetalhe
          key={clienteSelecionado.id + abaInicial}
          abaInicial={abaInicial}
          cliente={clienteSelecionado}
          onClose={() => setClienteSelecionado(null)}
          onEdit={() => abrirEditar(clienteSelecionado)}
        />
      )}

      {/* Modal novo/editar */}
      {modalAberto && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 pt-16">
          <div className="w-full max-w-xl rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-gray-100 px-6 py-4">
              <h2 className="font-bold text-gray-900">{editando ? "Editar Cliente" : "Novo Cliente"}</h2>
              <button onClick={fecharModal} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100"><X className="h-4 w-4" /></button>
            </div>
            <div className="px-6 py-5">
              <FormCliente
                inicial={editando ? {
                  status_manual: (editando as unknown as { status_manual?: boolean }).status_manual ?? false,
                  nome: editando.nome,
                  cnpj: editando.cnpj || "",
                  endereco: editando.endereco || "",
                  bairro: editando.bairro || "",
                  cidade: editando.cidade,
                  uf: editando.uf,
                  cep: editando.cep || "",
                  sindico: editando.sindico || "",
                  telefone: editando.telefone || "",
                  whatsapp: editando.whatsapp || "",
                  email: editando.email || "",
                  email_financeiro: editando.email_financeiro || "",
                  telefone_financeiro: editando.telefone_financeiro || "",
                  tipo_edificio: editando.tipo_edificio || "",
                  qtd_andares: editando.qtd_andares ? String(editando.qtd_andares) : "",
                  qtd_portas_cf: editando.qtd_portas_cf ? String(editando.qtd_portas_cf) : "",
                  perfil_tecnico: editando.perfil_tecnico || "",
                  status: editando.status,
                  data_ultima_vistoria: editando.data_ultima_vistoria || "",
                  observacoes: editando.observacoes || "",
                } : undefined}
                onSalvar={salvar}
                onCancelar={fecharModal}
                salvando={salvando}
              />
            </div>
          </div>
        </div>
      )}

      {resolvendo && (
        <ModalDuplicados
          info={resolvendo}
          todos={clientes as unknown as ClienteDup[]}
          onFechar={() => setResolvendo(null)}
          onMudou={() => { void carregar(); }}
        />
      )}

      {/* Modal importação CSV */}
      {modalImportacao && (
        <ModalImportacao
          onFechar={() => setModalImportacao(false)}
          onImportado={() => { carregar(); }}
        />
      )}
    </div>
  );
}
