import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Check, GitMerge, Loader2, Trash2, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

// ── Tipos ────────────────────────────────────────────────────────────────────
export interface ClienteDup {
  id: string;
  nome: string;
  cnpj: string | null;
  status: string;
  bairro: string | null;
  cidade: string;
  criado_em: string;
  ca_cliente_id?: string | null;
  [k: string]: unknown;
}

export interface InfoDuplicado {
  grupo: string;            // id do grupo (para ordenar/agrupar)
  motivos: ("nome" | "cnpj")[];
  membros: ClienteDup[];
}

// ── Detecção ─────────────────────────────────────────────────────────────────
const SUFIXOS = new Set(["ltda", "eireli", "epp", "me", "sa", "s", "a"]);

export function chaveNome(nome: string): string {
  const tokens = nome
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()
    .split(" ").filter((t) => t && !SUFIXOS.has(t));
  return tokens.join("");
}

export function chaveCnpj(cnpj: string | null): string | null {
  const d = (cnpj ?? "").replace(/\D/g, "");
  if (d.length !== 14 || /^(\d)\1+$/.test(d)) return null;
  return d;
}

/** Agrupa clientes que repetem nome (normalizado) ou CNPJ. Devolve id do cliente -> info do grupo. */
export function detectarDuplicados<T extends ClienteDup>(clientes: T[]): Map<string, InfoDuplicado> {
  const pai = new Map<string, string>();
  const achar = (x: string): string => {
    let r = x;
    while (pai.get(r) !== r) r = pai.get(r)!;
    let c = x;
    while (pai.get(c) !== r) { const n = pai.get(c)!; pai.set(c, r); c = n; }
    return r;
  };
  const unir = (a: string, b: string) => { const ra = achar(a), rb = achar(b); if (ra !== rb) pai.set(ra, rb); };

  const porNome = new Map<string, string[]>();
  const porCnpj = new Map<string, string[]>();
  for (const c of clientes) {
    pai.set(c.id, c.id);
    const n = chaveNome(c.nome);
    if (n) porNome.set(n, [...(porNome.get(n) ?? []), c.id]);
    const j = chaveCnpj(c.cnpj);
    if (j) porCnpj.set(j, [...(porCnpj.get(j) ?? []), c.id]);
  }
  const motivosPorId = new Map<string, Set<"nome" | "cnpj">>();
  const marca = (ids: string[], m: "nome" | "cnpj") => {
    if (ids.length < 2) return;
    for (let i = 1; i < ids.length; i++) unir(ids[0], ids[i]);
    ids.forEach((id) => motivosPorId.set(id, (motivosPorId.get(id) ?? new Set()).add(m)));
  };
  porNome.forEach((ids) => marca(ids, "nome"));
  porCnpj.forEach((ids) => marca(ids, "cnpj"));

  const grupos = new Map<string, T[]>();
  for (const c of clientes) {
    if (!motivosPorId.has(c.id)) continue;
    const r = achar(c.id);
    grupos.set(r, [...(grupos.get(r) ?? []), c]);
  }
  const resultado = new Map<string, InfoDuplicado>();
  grupos.forEach((membros, g) => {
    const motivos = new Set<"nome" | "cnpj">();
    membros.forEach((m) => motivosPorId.get(m.id)?.forEach((x) => motivos.add(x)));
    const info: InfoDuplicado = { grupo: g, motivos: [...motivos], membros };
    membros.forEach((m) => resultado.set(m.id, info));
  });
  return resultado;
}

// ── Vínculos (cards) de cada cliente ────────────────────────────────────────
type TipoVinculo = "lead" | "proposta" | "atendimento" | "contrato" | "pedido" | "vistoria";
interface Vinculo {
  chave: string;           // tipo:id
  tipo: TipoVinculo;
  id: string;
  titulo: string;
  detalhe: string;
  clienteId: string;       // dono atual (por id ou por nome)
  campo?: string;          // pedidos: coluna que casa com o nome
  compartilhado: boolean;  // ligado só pelo nome e o nome é igual em mais de um duplicado
}

const ROTULO: Record<TipoVinculo, string> = {
  lead: "CRM · card", proposta: "CRM · proposta", atendimento: "Agenda · atendimento",
  contrato: "Contrato", pedido: "Logística · pedido", vistoria: "Logística · vistoria",
};
const ordem = (s: string) => s.trim().toLowerCase();

async function carregarVinculos(membros: ClienteDup[]): Promise<Vinculo[]> {
  const ids = membros.map((m) => m.id);
  const lista: Vinculo[] = [];
  const [leads, props, atend, contr, pedidos, vist] = await Promise.all([
    supabase.from("crm_leads").select("id,nome,empresa,etapa,cliente_id").in("cliente_id", ids),
    supabase.from("crm_propostas").select("id,titulo,status,cliente_id").in("cliente_id", ids),
    supabase.from("atendimentos").select("id,titulo,status,data_agendada,cliente_id").in("cliente_id", ids),
    supabase.from("contratos").select("id,numero,status,cliente_id").in("cliente_id", ids),
    supabase.from("logistica_pedidos").select("id,etapa,cliente_nome,cliente_empresa"),
    supabase.from("vistorias").select("id,status,cliente_nome,data_agendada"),
  ]);

  (leads.data ?? []).forEach((r: any) => lista.push({ chave: `lead:${r.id}`, tipo: "lead", id: r.id, titulo: r.empresa || r.nome || "Lead", detalhe: r.etapa ?? "", clienteId: r.cliente_id, compartilhado: false }));
  (props.data ?? []).forEach((r: any) => lista.push({ chave: `proposta:${r.id}`, tipo: "proposta", id: r.id, titulo: r.titulo || "Proposta", detalhe: r.status ?? "", clienteId: r.cliente_id, compartilhado: false }));
  (atend.data ?? []).forEach((r: any) => lista.push({ chave: `atendimento:${r.id}`, tipo: "atendimento", id: r.id, titulo: r.titulo || "Atendimento", detalhe: [r.status, r.data_agendada].filter(Boolean).join(" · "), clienteId: r.cliente_id, compartilhado: false }));
  (contr.data ?? []).forEach((r: any) => lista.push({ chave: `contrato:${r.id}`, tipo: "contrato", id: r.id, titulo: r.numero ? `Contrato ${r.numero}` : "Contrato", detalhe: r.status ?? "", clienteId: r.cliente_id, compartilhado: false }));

  // Pedidos e vistorias são ligados pelo NOME do cliente (não por id).
  const donos = (nome: string | null) => membros.filter((m) => nome && ordem(m.nome) === ordem(nome));
  (pedidos.data ?? []).forEach((r: any) => {
    const pelaEmpresa = donos(r.cliente_empresa).length > 0;
    const d = pelaEmpresa ? donos(r.cliente_empresa) : donos(r.cliente_nome);
    if (!d.length) return;
    lista.push({ campo: pelaEmpresa ? "cliente_empresa" : "cliente_nome", chave: `pedido:${r.id}`, tipo: "pedido", id: r.id, titulo: r.cliente_empresa || r.cliente_nome || "Pedido", detalhe: r.etapa ?? "", clienteId: d[0].id, compartilhado: d.length > 1 });
  });
  (vist.data ?? []).forEach((r: any) => {
    const d = donos(r.cliente_nome);
    if (!d.length) return;
    lista.push({ chave: `vistoria:${r.id}`, tipo: "vistoria", id: r.id, titulo: r.cliente_nome || "Vistoria", detalhe: [r.status, r.data_agendada].filter(Boolean).join(" · "), clienteId: d[0].id, compartilhado: d.length > 1 });
  });
  return lista;
}

async function moverVinculo(v: Vinculo, destino: ClienteDup): Promise<string | null> {
  let q;
  switch (v.tipo) {
    case "lead": q = supabase.from("crm_leads").update({ cliente_id: destino.id }).eq("id", v.id); break;
    case "proposta": q = supabase.from("crm_propostas").update({ cliente_id: destino.id }).eq("id", v.id); break;
    case "atendimento": q = supabase.from("atendimentos").update({ cliente_id: destino.id }).eq("id", v.id); break;
    case "contrato": q = supabase.from("contratos").update({ cliente_id: destino.id }).eq("id", v.id); break;
    case "pedido": {
      // Pedido liga pelo nome: troca o campo que casava com o nome do cliente de origem.
      q = supabase.from("logistica_pedidos").update({ [v.campo ?? "cliente_empresa"]: destino.nome }).eq("id", v.id);
      break;
    }
    case "vistoria": q = supabase.from("vistorias").update({ cliente_nome: destino.nome }).eq("id", v.id); break;
  }
  const { error } = await q;
  return error ? error.message : null;
}

// ── Pop-up ───────────────────────────────────────────────────────────────────
const CAMPOS_COMPLETAR = [
  "cnpj", "endereco", "bairro", "cep", "sindico", "telefone", "whatsapp", "email", "email_financeiro",
  "telefone_financeiro", "tipo_edificio", "qtd_andares", "qtd_portas_cf", "perfil_tecnico",
  "data_ultima_vistoria", "ca_cliente_id",
] as const;
const vazio = (x: unknown) => x === null || x === undefined || x === "" || x === 0;

export function ModalDuplicados({
  info, todos, onFechar, onMudou,
}: {
  info: InfoDuplicado; todos: ClienteDup[]; onFechar: () => void; onMudou: () => void;
}) {
  const [membros, setMembros] = useState<ClienteDup[]>(info.membros);
  const [vinculos, setVinculos] = useState<Vinculo[] | null>(null);
  const [manterId, setManterId] = useState<string>("");
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tipo: "erro" | "ok"; texto: string } | null>(null);

  const recarregar = useCallback(async () => {
    setVinculos(null);
    setVinculos(await carregarVinculos(membros));
  }, [membros]);
  useEffect(() => { void recarregar(); }, [recarregar]);

  // Sugestão de qual manter: o que tem mais cards; empate → o mais completo.
  useEffect(() => {
    if (manterId || !vinculos) return;
    const pontos = (m: ClienteDup) =>
      vinculos.filter((v) => v.clienteId === m.id).length * 100 + CAMPOS_COMPLETAR.filter((c) => !vazio(m[c])).length;
    setManterId([...membros].sort((a, b) => pontos(b) - pontos(a))[0].id);
  }, [vinculos, membros, manterId]);

  const manter = membros.find((m) => m.id === manterId);
  const outrosClientes = useMemo(
    () => todos.filter((c) => !membros.some((m) => m.id === c.id)).sort((a, b) => a.nome.localeCompare(b.nome)),
    [todos, membros],
  );
  const doCliente = (id: string) => (vinculos ?? []).filter((v) => v.clienteId === id);
  const fecharSeResolvido = (restantes: ClienteDup[]) => { if (restantes.length < 2) { onMudou(); onFechar(); } };

  async function mover(v: Vinculo, destinoId: string) {
    const destino = membros.find((m) => m.id === destinoId) ?? todos.find((c) => c.id === destinoId);
    if (!destino || destino.id === v.clienteId) return;
    setOcupado(v.chave); setMsg(null);
    const erro = await moverVinculo(v, destino);
    setOcupado(null);
    if (erro) { setMsg({ tipo: "erro", texto: `Não foi possível mover: ${erro}` }); return; }
    setMsg({ tipo: "ok", texto: `"${v.titulo}" agora pertence a ${destino.nome}.` });
    onMudou();
    await recarregar();
  }

  async function unirNoMantido(origem: ClienteDup) {
    if (!manter || origem.id === manter.id) return;
    const meus = doCliente(origem.id).filter((v) => !v.compartilhado);
    if (!window.confirm(
      `Unir "${origem.nome}" em "${manter.nome}"?\n\n• ${meus.length} card(s) serão movidos para o cliente mantido\n• dados em branco do mantido serão completados\n• "${origem.nome}" será excluído\n\nNão dá para desfazer.`,
    )) return;
    setOcupado(origem.id); setMsg(null);
    for (const v of meus) {
      const erro = await moverVinculo(v, manter);
      if (erro) { setOcupado(null); setMsg({ tipo: "erro", texto: `Parou ao mover "${v.titulo}": ${erro}. Nada foi excluído.` }); await recarregar(); return; }
    }
    // Pedidos/vistorias que só casavam pelo nome compartilhado continuam válidos (o nome do mantido é igual).
    const { error: errDel } = await supabase.from("clientes").delete().eq("id", origem.id);
    if (errDel) { setOcupado(null); setMsg({ tipo: "erro", texto: `Os cards foram movidos, mas não consegui excluir o duplicado: ${errDel.message}` }); await recarregar(); return; }

    const completar: Record<string, unknown> = {};
    for (const c of CAMPOS_COMPLETAR) if (vazio(manter[c]) && !vazio(origem[c])) completar[c] = origem[c];
    const obsM = String(manter.observacoes ?? ""), obsO = String(origem.observacoes ?? "");
    if (obsO && !obsM.includes(obsO)) completar.observacoes = [obsM, obsO].filter(Boolean).join("\n---\n");
    let aviso = "";
    if (Object.keys(completar).length) {
      const { error } = await supabase.from("clientes").update(completar).eq("id", manter.id);
      if (error) aviso = ` (não consegui completar os dados em branco: ${error.message})`;
      else Object.assign(manter, completar);
    }
    setOcupado(null);
    const restantes = membros.filter((m) => m.id !== origem.id);
    setMembros(restantes);
    setMsg({ tipo: "ok", texto: `"${origem.nome}" foi unido em "${manter.nome}".${aviso}` });
    onMudou();
    fecharSeResolvido(restantes);
  }

  async function excluir(c: ClienteDup) {
    const ligados = doCliente(c.id).filter((v) => !v.compartilhado);
    if (ligados.length) { setMsg({ tipo: "erro", texto: `"${c.nome}" ainda tem ${ligados.length} card(s). Mova-os para outro cliente (ou use "Unir") antes de excluir.` }); return; }
    if (!window.confirm(`Excluir "${c.nome}"? Não dá para desfazer.`)) return;
    setOcupado(c.id); setMsg(null);
    const { error } = await supabase.from("clientes").delete().eq("id", c.id);
    setOcupado(null);
    if (error) { setMsg({ tipo: "erro", texto: `Não foi possível excluir: ${error.message}` }); return; }
    const restantes = membros.filter((m) => m.id !== c.id);
    if (manterId === c.id) setManterId("");
    setMembros(restantes);
    setMsg({ tipo: "ok", texto: `"${c.nome}" excluído.` });
    onMudou();
    fecharSeResolvido(restantes);
  }

  const motivoTxt = info.motivos.map((m) => (m === "nome" ? "mesmo nome" : "mesmo CNPJ")).join(" e ");

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-3 pt-10 sm:p-4 sm:pt-14">
      <div className="w-full max-w-4xl rounded-2xl bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-gray-100 px-5 py-4">
          <div>
            <h2 className="flex items-center gap-2 font-bold text-gray-900"><GitMerge className="h-4 w-4 text-[#1a6b2f]" /> Resolver duplicados</h2>
            <p className="text-xs text-gray-500">Encontrados por {motivoTxt}. Escolha qual cadastro manter; nos demais, una ou exclua.</p>
          </div>
          <button onClick={() => { onMudou(); onFechar(); }} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100"><X className="h-4 w-4" /></button>
        </div>

        {msg && (
          <div className={cn("mx-5 mt-4 flex items-start gap-2 rounded-lg border px-3 py-2 text-sm",
            msg.tipo === "erro" ? "border-red-200 bg-red-50 text-red-700" : "border-green-200 bg-green-50 text-green-700")}>
            {msg.tipo === "erro" ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> : <Check className="mt-0.5 h-4 w-4 shrink-0" />}
            <span>{msg.texto}</span>
          </div>
        )}

        <div className="grid gap-4 p-5 md:grid-cols-2">
          {membros.map((m) => {
            const eMantido = m.id === manterId;
            const meus = doCliente(m.id);
            const trabalhando = ocupado === m.id;
            return (
              <div key={m.id} className={cn("rounded-xl border p-4", eMantido ? "border-[#1a6b2f] bg-green-50/40" : "border-gray-200")}>
                <label className="flex cursor-pointer items-start gap-2">
                  <input type="radio" name="manter" checked={eMantido} onChange={() => setManterId(m.id)} className="mt-1 accent-[#1a6b2f]" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-gray-900">{m.nome}</p>
                    <p className="text-xs text-gray-500">
                      CNPJ: {m.cnpj || "—"} · {m.status}
                    </p>
                    <p className="truncate text-xs text-gray-400">
                      {[m.bairro, m.cidade].filter(Boolean).join(" · ")} · cadastrado em {new Date(m.criado_em).toLocaleDateString("pt-BR")}
                    </p>
                  </div>
                  {eMantido && <span className="rounded-full bg-[#1a6b2f] px-2 py-0.5 text-[10px] font-bold text-white">MANTER</span>}
                </label>

                <div className="mt-3">
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">
                    Cards vinculados {vinculos ? `(${meus.length})` : ""}
                  </p>
                  {!vinculos && <p className="flex items-center gap-2 text-xs text-gray-400"><Loader2 className="h-3 w-3 animate-spin" /> Procurando…</p>}
                  {vinculos && meus.length === 0 && <p className="text-xs text-gray-400">Nenhum card vinculado.</p>}
                  <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                    {meus.map((v) => (
                      <div key={v.chave} className="rounded-lg border border-gray-100 bg-white p-2">
                        <p className="text-[10px] font-semibold uppercase text-gray-400">{ROTULO[v.tipo]}</p>
                        <p className="truncate text-sm font-medium text-gray-800">{v.titulo}</p>
                        {v.detalhe && <p className="truncate text-xs text-gray-500">{v.detalhe}</p>}
                        {v.compartilhado ? (
                          <p className="mt-1 text-[11px] text-gray-500">Ligado pelo nome, que é igual nos duplicados: não precisa mover.</p>
                        ) : (
                          <div className="mt-1 flex items-center gap-2">
                            <span className="text-[11px] text-gray-500">Mover para</span>
                            <select
                              disabled={ocupado === v.chave} value={m.id}
                              onChange={(e) => void mover(v, e.target.value)}
                              className="min-w-0 flex-1 rounded-md border border-gray-200 bg-white px-1.5 py-1 text-xs"
                            >
                              <option value={m.id}>(manter em {m.nome.slice(0, 28)})</option>
                              {membros.filter((o) => o.id !== m.id).map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
                              <optgroup label="Outro cliente">
                                {outrosClientes.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
                              </optgroup>
                            </select>
                            {ocupado === v.chave && <Loader2 className="h-3.5 w-3.5 animate-spin text-gray-400" />}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {!eMantido && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button disabled={!manter || trabalhando || !vinculos} onClick={() => void unirNoMantido(m)}
                      className="flex items-center gap-1.5 rounded-lg bg-[#1a6b2f] px-3 py-1.5 text-xs font-bold text-white hover:opacity-90 disabled:opacity-50">
                      {trabalhando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <GitMerge className="h-3.5 w-3.5" />} Unir no mantido
                    </button>
                    <button disabled={trabalhando || !vinculos} onClick={() => void excluir(m)}
                      className="flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-bold text-red-600 hover:bg-red-50 disabled:opacity-50">
                      <Trash2 className="h-3.5 w-3.5" /> Excluir
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="border-t border-gray-100 px-5 py-3 text-right">
          <button onClick={() => { onMudou(); onFechar(); }} className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">Fechar</button>
        </div>
      </div>
    </div>
  );
}
