import { useCallback, useEffect, useMemo, useState } from "react";
import { Camera, CheckCircle2, ChevronLeft, FileDown, Loader2, Plus, Trash2, X, Circle, CheckCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  MATERIAIS, MANUT_K, calcularResumo, clientesLocais, comprimirFoto, guardarFoto, lerFotoLocal, urlFoto, lerServicoLocal,
  listarItensLocais, listarServicosLocais, removerItemLocal, salvarItemLocal, salvarServicoLocal, temFoto, uid,
  ITENS_NORMA, FOTOS_EXTRAS, resumoCondenacoes, exigenciasVistoria, listaDefeitos, TODOS_TIPOS_FOTO, faltamNorma, normaIncompleta,
  type CheckItem, type ClienteCache, type Item, type Qtds, type Servico, type TipoFoto,
} from "@/lib/campoOffline";
import { baixarPdfServico } from "@/lib/campoPdf";
import { buscarCnpjCliente, baixarArquivado, marcarParaArquivar, desmarcarArquivar } from "@/lib/campoRelatorio";
import { supabase } from "@/lib/supabase";
import { checklistPadrao } from "@/lib/campoChecklist";
import { fmtMedida, lerMedidas, valoresFaixa } from "@/lib/campoMedidas";
import { INFORMATIVO_PORTA, MOTIVOS_INVIABILIDADE, SITUACOES_VISTORIA, TESTES, TIPOS_REFERENCIA } from "@/lib/campoCatalogo";

const agoraHM = () => new Date().toTimeString().slice(0, 5);
const hojeISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const fmtData = (iso: string) => { const [y, m, d] = iso.slice(0, 10).split("-"); return `${d}/${m}/${y}`; };

// ── Aba "Em execução": serviços do aparelho + checklist + portas ─────────────
// Porta só de manutenção preventiva (sem peça condenada): não exige foto
const soManutencao = (it: Item) => (it.condenados?.[MANUT_K] ?? 0) > 0 && !Object.entries(it.condenados ?? {}).some(([k, v]) => v > 0 && k !== MANUT_K);

export function Execucao({ online, usuarioNome, abrirId, onAbrirConsumido, onMudou, onEnviar }: {
  online: boolean; usuarioNome: string | null; abrirId: string | null; onAbrirConsumido: () => void; onMudou: () => void; onEnviar: () => Promise<void>;
}) {
  const [servicos, setServicos] = useState<Servico[]>([]);
  const [aberto, setAberto] = useState<Servico | null>(null);
  const [novo, setNovo] = useState(false);
  const [filtro, setFiltro] = useState<"em_andamento" | "finalizado">("em_andamento");

  const recarregar = useCallback(async () => { setServicos(await listarServicosLocais()); onMudou(); }, [onMudou]);
  useEffect(() => { recarregar(); }, [recarregar]);
  useEffect(() => {
    if (!abrirId) return;
    (async () => { const s = await lerServicoLocal(abrirId); if (s) setAberto(s); onAbrirConsumido(); })();
  }, [abrirId, onAbrirConsumido]);

  const lista = servicos.filter(s => s.status === filtro);

  if (aberto) {
    return <ServicoView servico={aberto} online={online} onVoltar={async () => { setAberto(null); await recarregar(); }} onMudou={recarregar} onEnviar={onEnviar} />;
  }

  return (
    <div className="mx-auto max-w-3xl p-4">
      <div className="mb-3 flex items-center gap-2">
        {([["em_andamento", "Em andamento"], ["finalizado", "Finalizados"]] as const).map(([k, r]) => (
          <button key={k} onClick={() => setFiltro(k)} className={cn("rounded-full px-3 py-1.5 text-xs font-semibold", filtro === k ? "bg-[#1a6b2f] text-white" : "bg-gray-100 text-gray-600")}>{r}</button>
        ))}
        <button onClick={() => setNovo(true)} className="ml-auto flex items-center gap-1.5 rounded-lg bg-[#1a6b2f] px-3 py-2 text-sm font-bold text-white"><Plus className="h-4 w-4" />Serviço avulso</button>
      </div>
      <div className="space-y-2">
        {lista.length === 0 && <p className="rounded-xl border border-dashed border-gray-200 p-8 text-center text-sm text-gray-400">Nada {filtro === "em_andamento" ? "em andamento" : "finalizado"}. Inicie um serviço pela Agenda ou pelas OS em aberto.</p>}
        {lista.map(s => (
          <button key={s.id} onClick={() => setAberto(s)} className="flex w-full items-center gap-3 rounded-xl border border-gray-200 bg-white p-3 text-left shadow-sm">
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 truncate text-sm font-bold text-gray-900">{s.cliente_nome}<span className={cn("rounded px-1.5 py-0.5 text-[9px] font-bold uppercase", s.tipo === "vistoria" ? "bg-blue-100 text-blue-700" : "bg-emerald-100 text-emerald-700")}>{s.tipo === "vistoria" ? "Vistoria" : "Serviço"}</span></p>
              <p className="truncate text-xs text-gray-500">{s.endereco || "sem endereço"}</p>
              <p className="mt-0.5 truncate text-xs font-semibold text-emerald-800">{s.descricao || "Serviço"}</p>
              <p className="text-[11px] text-gray-400">{fmtData(s.data_servico)}</p>
            </div>
            {s._dirty && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-700">no aparelho</span>}
          </button>
        ))}
      </div>
      {novo && <NovoServico tecnico={usuarioNome} onFechar={() => setNovo(false)} onCriar={async s => { await salvarServicoLocal(s); setNovo(false); setAberto(s); await recarregar(); }} />}
    </div>
  );
}

// ── Novo serviço ─────────────────────────────────────────────────────────────
function NovoServico({ tecnico, onFechar, onCriar }: { tecnico: string | null; onFechar: () => void; onCriar: (s: Servico) => void }) {
  const [clientes, setClientes] = useState<ClienteCache[]>([]);
  const [busca, setBusca] = useState("");
  const [cli, setCli] = useState<ClienteCache | null>(null);
  const [descricao, setDescricao] = useState("Manutenção de portas corta-fogo");
  const [acomp, setAcomp] = useState("");
  useEffect(() => { clientesLocais().then(setClientes); }, []);
  const achados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return q.length < 2 ? [] : clientes.filter(c => c.nome.toLowerCase().includes(q)).slice(0, 8);
  }, [busca, clientes]);
  const enderecoDe = (c: ClienteCache) => [c.endereco, c.bairro, c.cidade && c.uf ? `${c.cidade} - ${c.uf}` : c.cidade, c.cep].filter(Boolean).join(", ");

  function criar() {
    const nome = cli?.nome ?? busca.trim();
    if (!nome) return;
    onCriar({
      id: uid(), cliente_id: cli?.id ?? null, cliente_nome: nome, endereco: cli ? enderecoDe(cli) : null, data_servico: hojeISO(),
      hora_inicio: agoraHM(), hora_termino: null, acompanhado: !!acomp.trim(), nome_acompanhante: acomp.trim() || null, descricao: descricao.trim() || null,
      tecnico_nome: tecnico, status: "em_andamento", resumo: null, observacoes: null,
      tipo: "servico", atendimento_id: null, vistoria_id: null, checklist: checklistPadrao("servico"),
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-4 sm:rounded-2xl">
        <div className="mb-3 flex items-center"><h2 className="mr-auto text-lg font-bold">Novo serviço</h2><button onClick={onFechar}><X className="h-5 w-5 text-gray-400" /></button></div>
        <label className="text-xs font-semibold text-gray-500">Cliente</label>
        {cli ? (
          <div className="mb-3 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-2.5">
            <div className="min-w-0 flex-1"><p className="truncate text-sm font-bold">{cli.nome}</p><p className="truncate text-xs text-gray-500">{enderecoDe(cli)}</p></div>
            <button onClick={() => setCli(null)} className="text-xs font-semibold text-[#1a6b2f]">Alterar</button>
          </div>
        ) : (
          <div className="relative mb-3">
            <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Digite o nome do condomínio…" className="w-full rounded-lg border border-gray-300 p-2.5 text-base" />
            {achados.length > 0 && (
              <div className="mt-1 max-h-56 overflow-y-auto rounded-lg border border-gray-200 bg-white shadow">
                {achados.map(c => <button key={c.id} onClick={() => setCli(c)} className="block w-full border-b border-gray-100 p-2.5 text-left text-sm last:border-0 hover:bg-gray-50">{c.nome}<span className="block text-[11px] text-gray-400">{c.endereco}</span></button>)}
              </div>
            )}
            {clientes.length === 0 && <p className="mt-1 text-[11px] text-amber-600">Lista de clientes ainda não baixada neste aparelho. Abra esta tela uma vez com internet.</p>}
          </div>
        )}
        <label className="text-xs font-semibold text-gray-500">Descrição do serviço</label>
        <input value={descricao} onChange={e => setDescricao(e.target.value)} className="mb-3 w-full rounded-lg border border-gray-300 p-2.5 text-base" />
        <label className="text-xs font-semibold text-gray-500">Acompanhante (opcional)</label>
        <input value={acomp} onChange={e => setAcomp(e.target.value)} placeholder="Nome de quem acompanha" className="mb-4 w-full rounded-lg border border-gray-300 p-2.5 text-base" />
        <button onClick={criar} disabled={!cli && busca.trim().length < 2} className="w-full rounded-xl bg-[#1a6b2f] py-3 text-sm font-bold text-white disabled:opacity-40">Iniciar serviço</button>
      </div>
    </div>
  );
}

// ── Serviço aberto ───────────────────────────────────────────────────────────
function ServicoView({ servico, online, onVoltar, onMudou, onEnviar }: { servico: Servico; online: boolean; onVoltar: () => void; onMudou: () => void; onEnviar: () => Promise<void> }) {
  const [s, setS] = useState(servico);
  const [itens, setItens] = useState<Item[]>([]);
  const [editando, setEditando] = useState<Item | null>(null);
  const [gerando, setGerando] = useState(false);
  // Bloco atual: vale para todas as portas novas até a pessoa abrir outro bloco
  // Blocos: cada bloco é uma caixa com as suas portas. Blocos vazios ficam guardados neste aparelho.
  const chaveBlocos = `campo_blocos_${servico.id}`;
  const [blocosSalvos, setBlocosSalvos] = useState<string[]>(() => { try { const l = JSON.parse(localStorage.getItem(chaveBlocos) ?? "[]"); return Array.isArray(l) ? l : []; } catch { return []; } });
  const [novoBloco, setNovoBloco] = useState<string | null>(null);   // null = formulário fechado
  const gravarBlocos = (l: string[]) => { setBlocosSalvos(l); try { localStorage.setItem(chaveBlocos, JSON.stringify(l)); } catch { /* ignora */ } };
  const resumo = useMemo(() => calcularResumo(itens), [itens]);
  const nomesBlocos = useMemo(() => Array.from(new Set([...blocosSalvos, ...itens.map(i => i.bloco_ala).filter((x): x is string => !!x)])), [blocosSalvos, itens]);
  const semBloco = itens.filter(i => !i.bloco_ala);
  const corPadrao = (s.checklist ?? []).find(c => c.tipo === "padrao")?.valor?.trim() ?? "";
  const vistoria = s.tipo === "vistoria";
  const sit = (v: string) => itens.filter(i => i.teste_funcionamento === v).length;

  const carregar = useCallback(async () => setItens(await listarItensLocais(s.id)), [s.id]);
  useEffect(() => { carregar(); }, [carregar]);

  function novaPorta(blocoNome: string | null) {
    setEditando({
      id: uid(), servico_id: s.id, ordem: Math.max(0, ...itens.map(x => x.ordem)) + 1, bloco_ala: blocoNome, andar_coluna: null, tipo_referencia: "Única", informativo_porta: null, execucao_possivel: true, motivo_inviabilidade: null,
      tipo_servico: vistoria ? null : "manutencao", teste_funcionamento: null, confirmacao_tecnica: false, qtd_manutencao: 1, materiais: {}, condenados: {}, motivo_falha: null, solucao_proposta: null,
      medida_largura: null, medida_altura: null, medida_espessura: null, cor: null, foto_antes: null, foto_depois: null, foto_inviabilidade: null, ts_antes: null, ts_depois: null,
    });
  }

  async function renomearBloco(atual: string) {
    const novo = (window.prompt("Novo nome do bloco / ala (vale para todas as portas dele):", atual) ?? "").trim();
    if (!novo || novo === atual) return;
    for (const it of itens.filter(x => x.bloco_ala === atual)) await salvarItemLocal({ ...it, bloco_ala: novo });
    gravarBlocos(Array.from(new Set(blocosSalvos.map(b => (b === atual ? novo : b)))));
    await salvarServicoLocal(s); await carregar(); onMudou();
  }

  const [erroFinal, setErroFinal] = useState("");
  const [avisos, setAvisos] = useState<string[]>([]);
  async function marcar(id: string) {
    if (s.status === "finalizado") return;
    const f: Servico = { ...s, checklist: (s.checklist ?? []).map(c => (c.id === id ? { ...c, feito: !c.feito } : c)) };
    await salvarServicoLocal(f); setS(f);
  }
  // atualiza o checklist de vistorias abertas antes desta versão (só chegada + acompanhamento)
  useEffect(() => {
    if (s.tipo === "vistoria" && s.status === "em_andamento") {
      const atual = s.checklist ?? [];
      const modelo = checklistPadrao("vistoria");
      const semTipo = !atual.some(c => c.tipo);
      const faltando = modelo.filter(m => !atual.some(c => c.tipo === m.tipo));
      if (semTipo || faltando.length) {
        const f: Servico = { ...s, checklist: semTipo ? modelo : [...faltando, ...atual] };
        setS(f); salvarServicoLocal(f);
      }
    }
  }, [s.id]); // eslint-disable-line react-hooks/exhaustive-deps
  async function preencher(id: string, mudanca: Partial<CheckItem>) {
    if (s.status === "finalizado") return;
    const lista = (s.checklist ?? []).map(c => {
      if (c.id !== id) return c;
      const n = { ...c, ...mudanca };
      n.feito = n.tipo === "chegada" || n.tipo === "padrao" ? !!n.valor?.trim() : n.valor === "nao" || (n.valor === "sim" && !!n.por?.trim());
      return n;
    });
    const ac = lista.find(c => c.tipo === "acomp");
    const f: Servico = { ...s, checklist: lista, ...(ac ? { acompanhado: ac.valor === "sim", nome_acompanhante: ac.valor === "sim" ? ac.por?.trim() || null : null } : {}) };
    await salvarServicoLocal(f); setS(f);
  }
  // itens aposentados do checklist padrão: somem também dos serviços já abertos
  const RETIRADOS = ["Sinalizar a área de trabalho", "Limpeza e retirada de resíduos", "Resumo apresentado ao acompanhante"];
  const check = (s.checklist ?? []).filter(c => !RETIRADOS.includes(c.texto));
  const checkFeitos = check.filter(c => c.feito).length;

  async function finalizar(forcar = false) {
    const faltam = check.filter(c => c.obrigatorio && !c.feito);
    if (faltam.length) { setErroFinal(`Faltam ${faltam.length} item(ns) obrigatório(s) no checklist: ${faltam.slice(0, 3).map(c => c.texto).join("; ")}${faltam.length > 3 ? "…" : ""}`); return; }
    setErroFinal("");
    if (!forcar) {
      // confere cada porta: fotos e resultado
      const av: string[] = [];
      for (const [n, it] of itens.entries()) {
        const nome = `Porta ${n + 1}`;
        if (!it.execucao_possivel) { if (!it.motivo_inviabilidade) av.push(`${nome}: falta o motivo da inviabilidade`); if (!(await temFoto(it.id, "inviabilidade")) && !it.foto_inviabilidade) av.push(`${nome}: falta a foto de evidência`); continue; }
        if (vistoria) {
          if (normaIncompleta(it.itens_norma)) av.push(`${nome}: falta conferir os itens obrigatórios da NBR`);
          else if (faltamNorma(it.itens_norma).length && it.teste_funcionamento === "Conforme") av.push(`${nome}: marcada como Conforme, mas há item não conforme: ${faltamNorma(it.itens_norma).join(", ")}`);
          if (it.teste_funcionamento && it.teste_funcionamento !== "Conforme" && !soManutencao(it) && !(await temFoto(it.id, "depois")) && !it.foto_depois) av.push(`${nome}: falta a foto do defeito`);
          const ex = exigenciasVistoria(it);
          if (ex.medidas === "lae" && !(it.medida_largura && it.medida_altura && it.medida_espessura)) av.push(`${nome}: porta condenada, faltam as medidas (largura, altura e espessura)`);
          if (ex.medidas === "la" && !(it.medida_largura && it.medida_altura)) av.push(`${nome}: contramarco condenado, faltam as medidas (largura e altura)`);
          if (ex.pintura && !it.cor) av.push(`${nome}: pintura marcada, falta a cor da porta`);
          if (ex.pintura && !(await temFoto(it.id, "cor")) && !it.fotos_extra?.cor) av.push(`${nome}: pintura marcada, falta a foto da cor da porta`);
        } else if (!(await temFoto(it.id, "antes")) && !it.foto_antes) av.push(`${nome}: falta a foto ANTES`);
        if (!vistoria && !(await temFoto(it.id, "depois")) && !it.foto_depois) av.push(`${nome}: falta a foto DEPOIS`);
        if (!it.teste_funcionamento) av.push(`${nome}: falta ${vistoria ? "a situação da porta" : "o teste de funcionamento"}`);
      }
      if (av.length) { setAvisos(av); return; }
    }
    setAvisos([]);
    const f: Servico = { ...s, status: "finalizado", hora_termino: agoraHM(), resumo: calcularResumo(itens) };
    await salvarServicoLocal(f); marcarParaArquivar(f.id); setS(f); onMudou(); if (online) await onEnviar();
  }
  async function reabrir() { const f: Servico = { ...s, status: "em_andamento", hora_termino: null }; desmarcarArquivar(f.id); await salvarServicoLocal(f); setS(f); onMudou(); }
  async function salvarObs(v: string) { const f = { ...s, observacoes: v || null }; await salvarServicoLocal(f); setS(f); }

  const linhaPorta = (i: Item) => (
          <button key={i.id} onClick={() => setEditando(i)} className="flex w-full items-center gap-3 rounded-xl border border-gray-200 bg-white p-3 text-left">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gray-100 text-xs font-bold text-gray-600">{itens.indexOf(i) + 1}</span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{[i.andar_coluna && `Andar ${i.andar_coluna}`, i.informativo_porta].filter(Boolean).join(" · ") || "Porta sem local"}</p>
              <p className="text-xs text-gray-500">{vistoria ? (i.teste_funcionamento ?? "Sem situação") : !i.execucao_possivel ? "Inviável" : i.tipo_servico === "instalacao" ? "Instalação" : "Manutenção"}{Object.values(i.condenados ?? {}).some(v => v > 0) ? " · com condenados" : ""}</p>
            </div>
            {i._dirty && <span className="h-2 w-2 rounded-full bg-amber-400" title="só neste aparelho" />}
          </button>
        );

  async function pdf() {
    setGerando(true);
    try {
      // serviço finalizado e já arquivado: entrega o arquivo idêntico ao guardado; senão gera na hora
      if (s.status === "finalizado" && !s._dirty && (await baixarArquivado(s.id).catch(() => false))) return;
      const cnpj = await buscarCnpjCliente(s);
      await baixarPdfServico({ ...s, resumo }, itens, { cnpj });
    } finally { setGerando(false); }
  }

  return (
    <div className="mx-auto max-w-3xl p-4 sm:p-6">
      <button onClick={onVoltar} className="mb-3 flex items-center gap-1 text-sm font-semibold text-[#1a6b2f]"><ChevronLeft className="h-4 w-4" />Serviços</button>
      <div className="mb-4 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        <p className="text-base font-bold text-gray-900">{s.cliente_nome}<span className={cn("ml-2 rounded px-1.5 py-0.5 align-middle text-[9px] font-bold uppercase", s.tipo === "vistoria" ? "bg-blue-100 text-blue-700" : "bg-emerald-100 text-emerald-700")}>{s.tipo === "vistoria" ? "Vistoria" : "Serviço"}</span></p>
        <p className="text-xs text-gray-500">{s.endereco}</p>
        <p className="mt-1 text-xs text-gray-400">{fmtData(s.data_servico)} · {s.hora_inicio || "—"}{s.hora_termino ? ` – ${s.hora_termino}` : ""} · {s.tecnico_nome || "—"}{s.nome_acompanhante ? ` · acomp.: ${s.nome_acompanhante}` : ""}</p>
        {s.descricao && <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-900"><span className="block text-[10px] font-bold uppercase tracking-wide text-emerald-700">Atividade</span>{s.descricao}</p>}
        <div className="mt-3 grid grid-cols-5 gap-1.5 text-center">
          {(vistoria
            ? [["Portas", resumo.portas], ["Conform.", sit("Conforme")], ["Ressalva", sit("Com ressalva")], ["Não conf.", sit("Não conforme")], ["Cond.", resumo.condenacoes]]
            : [["Portas", resumo.portas], ["Manut.", resumo.manutencao], ["Instal.", resumo.execucoes], ["Inviáv.", resumo.inviabilidades], ["Cond.", resumo.condenacoes]]
          ).map(([r, v]) => (
            <div key={r} className="rounded-lg bg-gray-50 py-1.5"><p className="text-base font-bold text-gray-900">{v}</p><p className="text-[10px] uppercase text-gray-400">{r}</p></div>
          ))}
        </div>
      </div>

      {check.length > 0 && (
        <details className="mb-4 rounded-xl border border-gray-200 bg-white shadow-sm" open={s.status === "em_andamento" && checkFeitos < check.length}>
          <summary className="flex cursor-pointer select-none items-center gap-2 p-3 text-sm font-bold text-gray-800">
            Checklist
            <span className="ml-auto text-xs font-semibold text-gray-500">{checkFeitos}/{check.length}</span>
            <span className="h-1.5 w-20 overflow-hidden rounded-full bg-gray-100"><span className="block h-full rounded-full bg-[#1a6b2f]" style={{ width: `${(checkFeitos / check.length) * 100}%` }} /></span>
          </summary>
          <div className="border-t border-gray-100 p-2">
            {Array.from(new Set(check.map(c => c.grupo))).map(g => (
              <div key={g} className="mb-2">
                <p className="px-2 pt-1 text-[10px] font-bold uppercase tracking-wide text-gray-400">{g}</p>
                {check.filter(c => c.grupo === g).map(c => c.tipo === "padrao" ? (
                  <div key={c.id} className="px-2 py-2">
                    <p className="mb-1 text-sm text-gray-800">Cor padrão das portas</p>
                    <input value={c.valor ?? ""} onChange={e => preencher(c.id, { valor: e.target.value })} disabled={s.status === "finalizado"} placeholder="Ex.: Cinza, Branca, Marrom…" className="h-11 w-full rounded-lg border border-gray-300 px-3 text-base" />
                    <p className="mt-1 text-[11px] text-gray-400">As portas novas já entram com essa cor; mude só nas que forem diferentes.</p>
                  </div>
                ) : c.tipo === "chegada" ? (
                  <div key={c.id} className="px-2 py-2">
                    <p className="mb-1 flex items-center gap-1.5 text-sm text-gray-800">{c.feito ? <CheckCircle className="h-5 w-5 text-[#1a6b2f]" /> : <Circle className="h-5 w-5 text-gray-300" />}Comunicou a chegada. Quem recebeu?{!c.feito && <span className="text-[10px] font-bold text-red-500">obrigatório</span>}</p>
                    <input value={c.valor ?? ""} onChange={e => preencher(c.id, { valor: e.target.value })} disabled={s.status === "finalizado"} placeholder="Nome de quem recebeu" className="h-11 w-full rounded-lg border border-gray-300 px-3 text-base" />
                  </div>
                ) : c.tipo === "acomp" ? (
                  <div key={c.id} className="px-2 py-2">
                    <p className="mb-1 flex items-center gap-1.5 text-sm text-gray-800">{c.feito ? <CheckCircle className="h-5 w-5 text-[#1a6b2f]" /> : <Circle className="h-5 w-5 text-gray-300" />}Houve acompanhamento?{!c.feito && <span className="text-[10px] font-bold text-red-500">obrigatório</span>}</p>
                    <div className="flex gap-2">{(["sim", "nao"] as const).map(v => (
                      <button key={v} onClick={() => preencher(c.id, { valor: v })} disabled={s.status === "finalizado"} className={cn("h-11 flex-1 rounded-full text-sm font-semibold", c.valor === v ? "bg-[#1a6b2f] text-white" : "bg-white text-gray-600 ring-1 ring-gray-200")}>{v === "sim" ? "Sim" : "Não"}</button>
                    ))}</div>
                    {c.valor === "sim" && <input value={c.por ?? ""} onChange={e => preencher(c.id, { por: e.target.value })} disabled={s.status === "finalizado"} placeholder="Acompanhado por quem? (obrigatório)" className="mt-2 h-11 w-full rounded-lg border border-gray-300 px-3 text-base" />}
                  </div>
                ) : (
                  <button key={c.id} onClick={() => marcar(c.id)} className="flex w-full items-start gap-2.5 rounded-lg px-2 py-2 text-left active:bg-gray-50">
                    {c.feito ? <CheckCircle className="mt-0.5 h-5 w-5 flex-shrink-0 text-[#1a6b2f]" /> : <Circle className="mt-0.5 h-5 w-5 flex-shrink-0 text-gray-300" />}
                    <span className={cn("text-sm", c.feito ? "text-gray-400 line-through" : "text-gray-800")}>{c.texto}{c.obrigatorio && !c.feito && <span className="ml-1 text-[10px] font-bold text-red-500">obrigatório</span>}</span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        </details>
      )}

      <div className="space-y-3">
        {nomesBlocos.length === 0 && semBloco.length === 0 && s.status !== "em_andamento" && <p className="rounded-xl border border-dashed border-gray-200 p-6 text-center text-sm text-gray-400">Nenhuma porta registrada.</p>}
        {nomesBlocos.map(nome => {
          const doBloco = itens.filter(i => i.bloco_ala === nome);
          return (
            <div key={nome} className="rounded-2xl border border-[#1a6b2f]/30 bg-[#1a6b2f]/5 p-3">
              <div className="mb-2 flex items-baseline gap-2"><h3 className="text-base font-bold text-[#1a6b2f]">{/^bloco\b/i.test(nome) ? nome : `Bloco ${nome}`}</h3><span className="text-xs text-gray-500">{doBloco.length} porta{doBloco.length !== 1 ? "s" : ""}</span>{s.status !== "finalizado" && <button type="button" onClick={() => renomearBloco(nome)} className="ml-auto rounded-full bg-white px-3 py-1 text-xs font-semibold text-[#1a6b2f] ring-1 ring-[#1a6b2f]/30">Renomear</button>}</div>
              <div className="space-y-2">{doBloco.map(linhaPorta)}</div>
              {s.status === "em_andamento" && <button onClick={() => novaPorta(nome)} className="mt-2 flex h-12 w-full items-center justify-center gap-1.5 rounded-xl bg-[#1a6b2f] text-sm font-bold text-white"><Plus className="h-4 w-4" />Adicionar porta</button>}
            </div>
          );
        })}
        {semBloco.length > 0 && (
          <div className="rounded-2xl border border-gray-200 bg-white p-3">
            <h3 className="mb-2 text-base font-bold text-gray-700">Sem bloco</h3>
            <div className="space-y-2">{semBloco.map(linhaPorta)}</div>
          </div>
        )}
        {s.status === "em_andamento" && (novoBloco !== null || nomesBlocos.length === 0 ? (
          <form className="rounded-2xl border border-dashed border-[#1a6b2f]/50 p-3" onSubmit={e => { e.preventDefault(); const t = (novoBloco ?? "").trim(); if (!t) return; if (!nomesBlocos.includes(t)) gravarBlocos([...blocosSalvos, t]); setNovoBloco(null); }}>
            <label className="text-xs font-semibold text-gray-500">{nomesBlocos.length === 0 ? "Qual é o primeiro bloco / ala?" : "Nome do novo bloco / ala"}</label>
            <div className="mt-1 flex gap-2">
              <input autoFocus={nomesBlocos.length > 0} value={novoBloco ?? ""} onChange={e => setNovoBloco(e.target.value)} placeholder="Ex.: A, B, Torre 1" className="h-11 min-w-0 flex-1 rounded-lg border border-gray-300 bg-white px-3 text-base" />
              <button type="submit" className="h-11 rounded-lg bg-[#1a6b2f] px-4 text-sm font-bold text-white">Criar</button>
              {nomesBlocos.length > 0 && <button type="button" onClick={() => setNovoBloco(null)} className="h-11 rounded-lg bg-white px-3 text-sm font-semibold text-gray-500 ring-1 ring-gray-200">Cancelar</button>}
            </div>
          </form>
        ) : (
          <button onClick={() => setNovoBloco("")} className="flex h-12 w-full items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-[#1a6b2f]/50 text-sm font-bold text-[#1a6b2f]"><Plus className="h-4 w-4" />Novo bloco</button>
        ))}
      </div>

      <label className="mt-4 block text-xs font-semibold text-gray-500">Observações gerais</label>
      <textarea defaultValue={s.observacoes ?? ""} onBlur={e => salvarObs(e.target.value)} rows={3} className="w-full rounded-lg border border-gray-300 p-2.5 text-base" />

      {(() => {
        const rc = resumoCondenacoes(itens);
        return (
          <div className="mt-4 rounded-xl border border-gray-200 bg-white p-3">
            <p className="text-xs font-bold uppercase tracking-wide text-gray-500">Resumo de condenações</p>
            {rc.length === 0 ? <p className="mt-2 text-sm text-gray-400">Nenhum material condenado até agora.</p> : (
              <ul className="mt-1 space-y-1 text-sm text-gray-800">
                {rc.map(r => <li key={r.k}><b>{r.total}</b> – {r.l} – <span className="text-gray-500">{r.portas.join(" ")}</span></li>)}
              </ul>
            )}
          </div>
        );
      })()}

      {erroFinal && <p className="mt-3 rounded-lg bg-amber-50 p-2.5 text-xs font-medium text-amber-800">{erroFinal}</p>}
      {avisos.length > 0 && (
        <div className="mt-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-900">
          <p className="mb-1 font-bold">Antes de finalizar, confira:</p>
          <ul className="list-disc space-y-0.5 pl-4">{avisos.slice(0, 8).map(a => <li key={a}>{a}</li>)}</ul>
          {avisos.length > 8 && <p className="mt-1">…e mais {avisos.length - 8}.</p>}
          <button onClick={() => finalizar(true)} className="mt-2 rounded-lg bg-amber-200 px-3 py-2 text-xs font-bold text-amber-950">Finalizar mesmo assim</button>
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <button onClick={pdf} disabled={gerando || itens.length === 0} className="flex items-center gap-1.5 rounded-xl border border-gray-300 bg-white px-4 py-3 text-sm font-bold text-gray-700 disabled:opacity-40">
          {gerando ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4" />}Gerar PDF
        </button>
        {s.status === "em_andamento"
          ? <button onClick={() => finalizar()} disabled={itens.length === 0} className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#1a6b2f] px-4 py-3 text-sm font-bold text-white disabled:opacity-40"><CheckCircle2 className="h-4 w-4" />Finalizar serviço</button>
          : <button onClick={reabrir} className="rounded-xl border border-gray-300 px-4 py-3 text-sm font-semibold text-gray-600">Reabrir</button>}
      </div>

      {editando && (
        <ItemForm
          vistoria={vistoria}
          corPadrao={corPadrao}
          item={editando}
          existe={itens.some(i => i.id === editando.id)}
          somenteLeitura={s.status === "finalizado"}
          onFechar={() => setEditando(null)}
          onSalvo={async it => { await salvarItemLocal(it); await salvarServicoLocal(s); setEditando(null); await carregar(); onMudou(); }}
          onExcluir={async id => { await removerItemLocal(id); await salvarServicoLocal(s); setEditando(null); await carregar(); onMudou(); }}
        />
      )}
    </div>
  );
}

// ── Formulário da porta ──────────────────────────────────────────────────────
function ItemForm({ vistoria, corPadrao, item, existe, somenteLeitura, onFechar, onSalvo, onExcluir }: {
  vistoria: boolean; corPadrao: string; item: Item; existe: boolean; somenteLeitura: boolean; onFechar: () => void; onSalvo: (i: Item) => void; onExcluir: (id: string) => void;
}) {
  const [i, setI] = useState<Item>(item);
  const set = <K extends keyof Item>(k: K, v: Item[K]) => setI(x => ({ ...x, [k]: v }));
  const [fotos, setFotos] = useState<Partial<Record<TipoFoto, string>>>({});
  const [extraAbertas, setExtraAbertas] = useState(0);
  const defeitos = useMemo(() => listaDefeitos(vistoria ? "vistoria" : "servico"), [vistoria]);
  const ex = exigenciasVistoria(i);
  const blocoNorma = (
    <div className="rounded-xl border border-gray-200 bg-white p-3">
      <p className="text-xs font-bold uppercase tracking-wide text-gray-500">Itens obrigatórios · NBR 11.742/26</p>
      {ITENS_NORMA.map(it => (
        <div key={it.k} className="mt-3 flex flex-wrap items-center gap-2">
          <span className="w-full text-sm font-medium text-gray-800 sm:w-auto sm:min-w-0 sm:flex-1">{it.l}</span>
          {([[true, "Conforme"], [false, "Não conforme"]] as const).map(([v, r]) => (
            <button key={r} type="button" disabled={somenteLeitura} onClick={() => setI(x => ({ ...x, itens_norma: { ...(x.itens_norma ?? {}), [it.k]: v } }))}
              className={cn("h-10 flex-1 rounded-full px-3 text-xs font-bold sm:flex-none", i.itens_norma?.[it.k] === v ? (v ? "bg-[#1a6b2f] text-white" : "bg-red-600 text-white") : "bg-gray-50 text-gray-500 ring-1 ring-gray-200")}>{r}</button>
          ))}
        </div>
      ))}
      {normaIncompleta(i.itens_norma)
        ? <p className="mt-2 text-xs font-medium text-amber-700">Confira os quatro itens.</p>
        : faltamNorma(i.itens_norma).length
          ? <p className="mt-2 text-xs font-semibold text-red-600">Não atende à norma. Não conforme: {faltamNorma(i.itens_norma).join(", ")}.</p>
          : <p className="mt-2 text-xs font-semibold text-[#1a6b2f]">Todos os itens obrigatórios conformes.</p>}
    </div>
  );
  // Condenação exige foto para fechar a porta
  const [tentou, setTentou] = useState(false);
  const temF = (t: TipoFoto) => !!fotos[t] || !!(t === "antes" ? i.foto_antes : t === "depois" ? i.foto_depois : i.fotos_extra?.[t]);
  const faltasCond: string[] = [];
  if (i.execucao_possivel && Object.entries(i.condenados ?? {}).some(([k, v]) => v > 0 && k !== MANUT_K) && !(vistoria && i.teste_funcionamento === "Conforme")) {
    if (vistoria && !i.teste_funcionamento) faltasCond.push("a situação da porta");
    if (!vistoria && !temF("antes")) faltasCond.push("a foto ANTES do condenado");
    if (vistoria && !temF("depois")) faltasCond.push("a foto do defeito");
  }
  if (vistoria && ex.pintura && !temF("cor")) faltasCond.push("a foto da cor da porta");

  useEffect(() => {
    let vivos: string[] = [], ativo = true;
    (async () => {
      const novo: Partial<Record<TipoFoto, string>> = {};
      for (const t of TODOS_TIPOS_FOTO) {
        const b = await lerFotoLocal(item.id, t);
        if (!ativo) return;
        if (b) { const u = URL.createObjectURL(b); vivos.push(u); novo[t] = u; continue; }
        // sem cópia neste aparelho (foto tirada em outro celular): mostra a que já está no servidor
        const path = t === "antes" ? item.foto_antes : t === "depois" ? item.foto_depois : t === "inviabilidade" ? item.foto_inviabilidade : item.fotos_extra?.[t];
        if (path && navigator.onLine) { const u = await urlFoto(path).catch(() => null); if (u) novo[t] = u; }
      }
      if (!ativo) return;
      setFotos(novo);
      setExtraAbertas(FOTOS_EXTRAS.filter(t => novo[t] || item.fotos_extra?.[t]).length);
    })();
    return () => { ativo = false; vivos.forEach(URL.revokeObjectURL); };
  }, [item.id]);

  async function tirarFoto(t: TipoFoto, f: File | undefined) {
    if (!f) return;
    let blob: Blob;
    try {
      blob = await comprimirFoto(f);
      await guardarFoto(i.id, t, blob);
    } catch (e) {
      window.alert(`Não consegui salvar a foto neste aparelho (${e instanceof Error ? e.message : "erro"}). Tire a foto de novo.`);
      return;
    }
    const nova = URL.createObjectURL(blob);
    setFotos(x => { if (x[t]?.startsWith("blob:")) URL.revokeObjectURL(x[t]!); return { ...x, [t]: nova }; });
    const agora = new Date().toISOString();
    if (t === "antes") set("ts_antes", agora); else if (t === "depois") set("ts_depois", agora);
  }

  const qtd = (campo: "materiais" | "condenados", k: string, d: number) =>
    setI(x => { const q: Qtds = { ...x[campo] }; q[k] = Math.max(0, (q[k] ?? 0) + d); if (!q[k]) delete q[k]; return { ...x, [campo]: q }; });

  const foto = (t: TipoFoto, rot: string) => (
    <label className="relative flex h-32 flex-1 cursor-pointer items-center justify-center overflow-hidden rounded-xl border-2 border-dashed border-gray-300 bg-gray-50">
      {fotos[t] ? <img src={fotos[t]} alt={rot} className="h-full w-full object-cover" /> : <span className="flex flex-col items-center text-xs font-semibold text-gray-400"><Camera className="mb-1 h-6 w-6" />{rot}</span>}
      {fotos[t] && <span className="absolute left-1 top-1 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-bold text-white">{rot}</span>}
      {!somenteLeitura && <input type="file" accept="image/*" capture="environment" className="hidden" onChange={e => tirarFoto(t, e.target.files?.[0])} />}
    </label>
  );

  const materiais = (campo: "materiais" | "condenados", titulo: string, cor: string) => {
    const total = Object.entries(i[campo] ?? {}).reduce((a, [k, b]) => a + (k === MANUT_K ? 0 : b), 0);
    return (
      <details className="rounded-xl border border-gray-200 bg-white" open={total > 0}>
        <summary className={cn("cursor-pointer select-none p-3 text-sm font-bold", cor)}>{titulo}{total > 0 && <span className="ml-2 rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600">{total}</span>}</summary>
        <div className="divide-y divide-gray-100 border-t border-gray-100">
          {MATERIAIS.map(m => (
            <div key={m.k} className="flex items-center gap-2 px-3 py-2">
              <span className="flex-1 text-sm text-gray-700">{m.l}</span>
              <button disabled={somenteLeitura} onClick={() => qtd(campo, m.k, -1)} className="h-10 w-10 rounded-full bg-gray-100 text-xl font-bold text-gray-600 active:bg-gray-200">−</button>
              <span className="w-6 text-center text-sm font-bold">{i[campo][m.k] ?? 0}</span>
              <button disabled={somenteLeitura} onClick={() => qtd(campo, m.k, 1)} className="h-10 w-10 rounded-full bg-[#1a6b2f] text-xl font-bold text-white active:opacity-80">+</button>
            </div>
          ))}
        </div>
      </details>
    );
  };

  const campoTxt = "w-full rounded-lg border border-gray-300 p-2.5 text-base";
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-gray-50">
      <div className="flex items-center gap-2 border-b border-gray-200 bg-white p-3">
        <button onClick={() => { if (somenteLeitura || JSON.stringify(i) === JSON.stringify(item) || window.confirm("Sair sem salvar as alterações desta porta?")) onFechar(); }} className="flex h-11 w-11 items-center justify-center"><ChevronLeft className="h-6 w-6 text-gray-600" /></button>
        <h2 className="mr-auto text-base font-bold">{vistoria ? "Vistoria · " : ""}Porta {i.ordem}</h2>
        {existe && !somenteLeitura && <button onClick={() => confirm("Excluir esta porta?") && onExcluir(i.id)} className="flex h-11 w-11 items-center justify-center"><Trash2 className="h-5 w-5 text-red-400" /></button>}
      </div>
      <div className="flex-1 space-y-4 overflow-y-auto p-3 pb-28">
        <Sec on={!vistoria} n={1} titulo="Identificação" legenda="Onde a porta está: bloco, andar e tipo da porta.">
        <div className="grid grid-cols-2 gap-2">
          <div><label className="text-xs font-semibold text-gray-500">Bloco / Ala</label><input value={i.bloco_ala ?? ""} onChange={e => set("bloco_ala", e.target.value || null)} className={campoTxt} /></div>
          <div><label className="text-xs font-semibold text-gray-500">Andar / Coluna</label><input value={i.andar_coluna ?? ""} onChange={e => set("andar_coluna", e.target.value || null)} className={campoTxt} /></div>
        </div>
        <div><label className="text-xs font-semibold text-gray-500">Informativo da porta <span className="font-normal text-gray-400">· escolha uma opção</span></label>
          <div className="mt-1 flex flex-wrap gap-2">{INFORMATIVO_PORTA.map(t => {
            const on = (i.informativo_porta ?? "").split(",")[0].trim() === t;
            return <button key={t} type="button" onClick={() => set("informativo_porta", on ? null : t)}
              className={cn("h-10 rounded-full px-4 text-sm font-semibold", on ? "bg-[#1a6b2f] text-white" : "bg-white text-gray-600 ring-1 ring-gray-200")}>{on ? "✓ " : ""}{t}</button>;
          })}</div>
        </div>
        <div><label className="text-xs font-semibold text-gray-500">Tipo da porta</label>
          <div className="flex flex-wrap gap-1.5">{TIPOS_REFERENCIA.map(t => <button key={t} onClick={() => set("tipo_referencia", t)} className={cn("rounded-full px-3 py-1.5 text-xs font-semibold", i.tipo_referencia === t ? "bg-[#1a6b2f] text-white" : "bg-white text-gray-600 ring-1 ring-gray-200")}>{t}</button>)}</div>
        </div>
        </Sec>
        {vistoria ? (
          <>
            {blocoNorma}
            <div><label className="text-xs font-semibold text-gray-500">Situação da porta</label>
              <div className="flex gap-1.5">{SITUACOES_VISTORIA.map(t => <button key={t} onClick={() => set("teste_funcionamento", t)} className={cn("flex-1 rounded-xl py-3 text-sm font-bold", i.teste_funcionamento === t ? (t === "Conforme" ? "bg-[#1a6b2f] text-white" : t === "Com ressalva" ? "bg-amber-500 text-white" : "bg-red-600 text-white") : "bg-white text-gray-600 ring-1 ring-gray-200")}>{t}</button>)}</div></div>
            {i.teste_funcionamento === "Conforme" && <p className="rounded-lg bg-emerald-50 p-2.5 text-xs text-emerald-800">Porta conforme: não precisa de foto (economiza tempo e espaço no documento).</p>}
            {i.teste_funcionamento && i.teste_funcionamento !== "Conforme" && (
              <>
                <div className="flex gap-2">{foto("antes", "Foto da porta (opcional)")}{foto("depois", soManutencao(i) ? "Foto do defeito 1 (opcional)" : "Foto do defeito 1")}</div>
                {extraAbertas > 0 && <div className="grid grid-cols-2 gap-2">{FOTOS_EXTRAS.slice(0, extraAbertas).map((t, n) => <div key={t} className="flex">{foto(t, `Foto do defeito ${n + 2}`)}</div>)}</div>}
                {!somenteLeitura && extraAbertas < FOTOS_EXTRAS.length && <button type="button" onClick={() => setExtraAbertas(n => n + 1)} className="h-11 w-full rounded-xl border border-dashed border-gray-300 text-sm font-semibold text-gray-500 active:bg-gray-50">+ Mais uma foto do defeito</button>}
              </>
            )}
          </>
        ) : (
          <>
        <Sec on n={2} titulo="Padrão normativo" legenda="Confere o mínimo que a norma exige (NBR 11.742): marque Conforme ou Não conforme em cada item.">{blocoNorma}</Sec>
        <Sec on n={3} titulo="Execução" legenda="O que foi feito na porta: tipo de serviço, fotos de antes e depois e materiais aplicados.">
        <div><label className="text-xs font-semibold text-gray-500">Foi possível executar?</label>
          <div className="flex gap-2">{([[true, "Sim"], [false, "Não"]] as const).map(([v, r]) => <button key={r} onClick={() => set("execucao_possivel", v)} className={cn("flex-1 rounded-xl py-2.5 text-sm font-bold", i.execucao_possivel === v ? (v ? "bg-[#1a6b2f] text-white" : "bg-red-600 text-white") : "bg-white text-gray-600 ring-1 ring-gray-200")}>{r}</button>)}</div>
        </div>

        {!i.execucao_possivel ? (
          <>
            <div><label className="text-xs font-semibold text-gray-500">Motivo da inviabilidade</label>
              <select value={i.motivo_inviabilidade ?? ""} onChange={e => set("motivo_inviabilidade", e.target.value || null)} className={campoTxt}><option value="">Selecionar…</option>{MOTIVOS_INVIABILIDADE.map(m => <option key={m}>{m}</option>)}</select></div>
            <div className="flex gap-2">{foto("inviabilidade", "Evidência")}</div>
          </>
        ) : (
          <>
            <div><label className="text-xs font-semibold text-gray-500">Serviço</label>
              <div className="flex gap-2">{([["manutencao", "Manutenção"], ["instalacao", "Instalação"]] as const).map(([v, r]) => <button key={v} onClick={() => set("tipo_servico", v)} className={cn("flex-1 rounded-xl py-2.5 text-sm font-bold", i.tipo_servico === v ? "bg-[#1a6b2f] text-white" : "bg-white text-gray-600 ring-1 ring-gray-200")}>{r}</button>)}</div></div>
            <div className="flex gap-2">{foto("antes", "Antes")}{foto("depois", "Depois")}</div>
            {materiais("materiais", "Materiais aplicados", "text-[#1a6b2f]")}
          </>
        )}
        </Sec>
        {i.execucao_possivel && (
          <Sec on n={4} titulo="Teste de funcionamento" legenda="Resultado do teste: a porta fecha e trava sozinha? Registra se está OK ou se há falha.">
            <div><label className="text-xs font-semibold text-gray-500">Teste de funcionamento</label>
              <div className="flex gap-1.5">{TESTES.map(t => <button key={t} onClick={() => set("teste_funcionamento", t)} className={cn("flex-1 rounded-xl py-2.5 text-sm font-semibold", i.teste_funcionamento === t ? "bg-[#1a6b2f] text-white" : "bg-white text-gray-600 ring-1 ring-gray-200")}>{t}</button>)}</div></div>
          </Sec>
        )}

          </>
        )}
        <Sec on={!vistoria} n={5} titulo="Condenação (caso haja)" legenda="Só preencha se houver peça condenada: materiais, motivo, solução proposta e medidas para o orçamento.">
        {!(vistoria && i.teste_funcionamento === "Conforme") && <>
        {vistoria && (
          <div className="rounded-xl border border-gray-200 bg-white p-3">
            <p className="text-sm font-bold text-[#1a6b2f]">Serviço a realizar</p>
            <button type="button" disabled={somenteLeitura}
              onClick={() => setI(x => { const q: Qtds = { ...x.condenados }; if (q[MANUT_K]) delete q[MANUT_K]; else q[MANUT_K] = 1; return { ...x, condenados: q }; })}
              className={cn("mt-2 h-12 w-full rounded-xl text-base font-semibold", (i.condenados?.[MANUT_K] ?? 0) > 0 ? "bg-[#1a6b2f] text-white" : "bg-white text-gray-600 ring-1 ring-gray-200")}>
              {(i.condenados?.[MANUT_K] ?? 0) > 0 ? "✓ Manutenção preventiva da porta" : "Manutenção preventiva da porta"}
            </button>
            <p className="mt-1.5 text-xs text-gray-500">Vale também para porta conforme: entra no resumo e na ordem de serviço.</p>
          </div>
        )}
        {materiais("condenados", "Materiais condenados", "text-red-600")}
        <div><label className="text-xs font-semibold text-gray-500">Motivo da condenação / problema encontrado</label>
          <select value={defeitos.find(d => d.problema === i.motivo_falha)?.problema ?? ""} onChange={e => { const d = defeitos.find(x => x.problema === e.target.value); setI(x => ({ ...x, motivo_falha: d?.problema ?? null, solucao_proposta: d?.solucao ?? x.solucao_proposta })); }} className={campoTxt}>
            <option value="">Nenhum / outro</option>{defeitos.map(d => <option key={d.problema} value={d.problema}>{d.problema}</option>)}</select>
          <textarea value={i.solucao_proposta ?? ""} onChange={e => set("solucao_proposta", e.target.value || null)} placeholder="Solução proposta" rows={2} className={cn(campoTxt, "mt-2")} /></div>
        </>}
        {vistoria ? (
          <>
            {ex.condPorta && !ex.pintura && !i.itens_norma?.pintura_recusada && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-3">
                <p className="text-sm font-bold text-amber-900">Porta condenada: sugerir pintura?</p>
                <p className="mt-0.5 text-xs text-amber-800">Se aceitar, informe a cor e registre uma foto da cor da porta.</p>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button type="button" disabled={somenteLeitura} onClick={() => setI(x => ({ ...x, condenados: { ...x.condenados, pintura_de_porta: 1 }, cor: x.cor || corPadrao || null }))} className="h-11 rounded-xl bg-[#1a6b2f] text-sm font-bold text-white">Aceitar</button>
                  <button type="button" disabled={somenteLeitura} onClick={() => setI(x => ({ ...x, itens_norma: { ...(x.itens_norma ?? {}), pintura_recusada: true } }))} className="h-11 rounded-xl bg-white text-sm font-bold text-gray-600 ring-1 ring-gray-300">Não</button>
                </div>
              </div>
            )}
            {ex.medidas && (
              <div><label className="text-xs font-semibold text-gray-500">{ex.medidas === "lae" ? "Medidas da porta condenada (m)" : "Medidas do contramarco condenado (m)"} · obrigatório</label>
                <div className={cn("grid gap-1.5", ex.medidas === "lae" ? "grid-cols-3" : "grid-cols-2")}>
                  {([["medida_largura", "Largura"], ["medida_altura", "Altura"], ["medida_espessura", "Espessura"]] as const).filter(([k]) => ex.medidas === "lae" || k !== "medida_espessura").map(([k, r]) => (
                    <SelMedida key={k} rotulo={r} campo={k} valor={i[k]} onChange={v => set(k, v)} className={campoTxt} />
                  ))}
                </div></div>
            )}
            {ex.pintura && (
              <div className="space-y-2 rounded-xl border border-gray-200 bg-white p-3">
                <label className="text-xs font-semibold text-gray-500">Cor da porta (pintura) · obrigatório</label>
                <input placeholder={corPadrao ? `Ex.: ${corPadrao}` : "Cor"} value={i.cor ?? ""} onChange={e => set("cor", e.target.value || null)} className={campoTxt} />
                <div className="flex">{foto("cor", "Foto da cor da porta")}</div>
              </div>
            )}
          </>
        ) : (
        <div><label className="text-xs font-semibold text-gray-500">Medidas da porta (m) e cor</label>
          <div className="grid grid-cols-4 gap-1.5">
            {([["medida_largura", "Larg."], ["medida_altura", "Alt."], ["medida_espessura", "Esp."]] as const).map(([k, r]) => (
              <SelMedida key={k} rotulo={r} campo={k} valor={i[k]} onChange={v => set(k, v)} className={campoTxt} />
            ))}
            <input placeholder={corPadrao ? `Cor (padrão: ${corPadrao})` : "Cor"} value={i.cor ?? ""} onChange={e => set("cor", e.target.value || null)} className={campoTxt} />
          </div></div>
        )}
        </Sec>
      </div>
      {!somenteLeitura && (
        <div className="absolute inset-x-0 bottom-0 border-t border-gray-200 bg-white p-3">
          {tentou && faltasCond.length > 0 && <p className="mb-2 rounded-lg bg-red-50 p-2.5 text-xs font-semibold text-red-700">Porta com condenação: falta {faltasCond.join(", ")}.</p>}
          <button onClick={() => { if (faltasCond.length) { setTentou(true); return; } onSalvo({ ...i, confirmacao_tecnica: true }); }} className="w-full rounded-xl bg-[#1a6b2f] py-3.5 text-sm font-bold text-white">Salvar porta</button>
        </div>
      )}
    </div>
  );
}

// Etapa colorida do formulário da porta (DTE): número, título e legenda curta; linha de separação entre etapas
const CORES_ETAPA = {
  1: "border-slate-400 bg-slate-50", 2: "border-indigo-400 bg-indigo-50/60", 3: "border-emerald-500 bg-emerald-50/60",
  4: "border-amber-500 bg-amber-50/60", 5: "border-red-500 bg-red-50/60",
} as const;
const COR_NUM = { 1: "bg-slate-500", 2: "bg-indigo-500", 3: "bg-emerald-600", 4: "bg-amber-500", 5: "bg-red-600" } as const;
function Sec({ on, n, titulo, legenda, children }: { on: boolean; n: 1 | 2 | 3 | 4 | 5; titulo: string; legenda: string; children: React.ReactNode }) {
  if (!on) return <>{children}</>;
  return (
    <section className={cn("space-y-3 rounded-xl border-l-4 border-y border-r border-y-gray-200 border-r-gray-200 p-3 shadow-sm", CORES_ETAPA[n])}>
      <div className="flex items-start gap-2 border-b border-gray-200 pb-2">
        <span className={cn("mt-0.5 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full text-xs font-bold text-white", COR_NUM[n])}>{n}</span>
        <div><p className="text-sm font-bold uppercase tracking-wide text-gray-800">{titulo}</p><p className="text-[11px] leading-snug text-gray-500">{legenda}</p></div>
      </div>
      {children}
    </section>
  );
}

// Medida escolhida numa lista (faixa configurável em Configurações > App de campo); valor antigo fora da faixa continua aparecendo
function SelMedida({ rotulo, campo, valor, onChange, className }: { rotulo: string; campo: "medida_largura" | "medida_altura" | "medida_espessura"; valor: number | null; onChange: (v: number | null) => void; className: string }) {
  const f = lerMedidas()[campo.replace("medida_", "") as "largura" | "altura" | "espessura"];
  const ops = useMemo(() => { const v = valoresFaixa(f); if (valor != null && !v.some(x => Math.abs(x - valor) < 1e-9)) v.unshift(valor); return v; }, [f.min, f.max, f.passo, valor]);
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState("");
  const txt = (v: number) => fmtMedida(v, f.passo);
  // busca por trecho dos dígitos: "81", "0,81", "0.813" encontram 0,813 m
  const q = busca.trim().replace(".", ",").replace(/\s*m$/i, "");
  const filtradas = useMemo(() => (q ? ops.filter(v => txt(v).replace(" m", "").includes(q) || txt(v).replace(" m", "").replace("0,", ",").includes(q)) : ops), [q, ops]);
  function escolher(v: number | null) { onChange(v); setAberto(false); setBusca(""); }
  return (
    <div className="relative">
      <input
        inputMode="decimal" autoComplete="off" placeholder={rotulo}
        value={aberto ? busca : valor != null ? txt(valor) : ""}
        onFocus={e => { setAberto(true); setBusca(""); e.currentTarget.select(); }}
        onChange={e => setBusca(e.target.value)}
        onBlur={() => { if (aberto && q && filtradas.length === 1) onChange(filtradas[0]); setAberto(false); setBusca(""); }}
        onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); if (filtradas.length >= 1) escolher(filtradas[0]); } }}
        className={className} />
      {aberto && (
        <div className="absolute left-0 right-0 z-30 mt-1 max-h-56 min-w-[7rem] overflow-y-auto rounded-xl border border-gray-200 bg-white shadow-lg">
          {valor != null && <button type="button" onMouseDown={e => { e.preventDefault(); escolher(null); }} className="block w-full border-b border-gray-100 px-3 py-2 text-left text-xs text-gray-400">Limpar</button>}
          {filtradas.length === 0 && <p className="px-3 py-2 text-xs text-gray-400">Nenhuma medida assim na lista</p>}
          {filtradas.slice(0, 60).map(v => (
            <button key={v} type="button" onMouseDown={e => { e.preventDefault(); escolher(v); }}
              className={cn("block w-full px-3 py-2.5 text-left text-sm", valor != null && Math.abs(v - valor) < 1e-9 ? "bg-emerald-50 font-bold text-emerald-800" : "text-gray-800 active:bg-gray-100")}>{txt(v)}</button>
          ))}
          {filtradas.length > 60 && <p className="px-3 py-2 text-[11px] text-gray-400">Digite mais números para filtrar ({filtradas.length} opções)</p>}
        </div>
      )}
    </div>
  );
}
