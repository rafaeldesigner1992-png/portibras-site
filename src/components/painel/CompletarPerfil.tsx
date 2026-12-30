import { useMemo, useState } from "react";
import { Check, ClipboardPaste, Loader2, Search, TriangleAlert } from "lucide-react";
import type { ClienteInt, Dados } from "@/lib/inteligencia";
import { norm } from "@/lib/zonas";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

const CARGOS = [["sindico", "Síndico(a)"], ["subsindico", "Subsíndico(a)"], ["administrador", "Administradora"], ["gerente", "Gerente predial"], ["zelador", "Zelador"], ["conselho", "Conselho"], ["outro", "Outro"]] as const;
const APROV = [["sindico", "Síndico sozinho"], ["conselho", "Conselho"], ["assembleia", "Assembleia"], ["administradora", "Administradora"]] as const;

type Form = { ano: string; cargo: string; genero: string; aprovador: string; dias: string; decisor: string; adm: string; andares: string; portas: string };
const vazio = (c: ClienteInt): Form => ({
  ano: c.perfil?.ano_construcao ? String(c.perfil.ano_construcao) : "", cargo: c.perfil?.decisor_cargo ?? "", genero: c.perfil?.decisor_genero ?? "",
  aprovador: c.perfil?.aprovador ?? "", dias: c.perfil?.dias_aprovacao != null ? String(c.perfil.dias_aprovacao) : "", decisor: c.perfil?.decisor_nome ?? "", adm: c.perfil?.administradora ?? "",
  andares: c.andares ? String(c.andares) : "", portas: c.portas ? String(c.portas) : "",
});
const faltas = (f: Form) => [!f.ano && "ano", !f.cargo && "quem decide", !f.genero && "gênero", !f.aprovador && "quem aprova", !f.dias && "dias p/ aprovar", !f.andares && "andares", !f.portas && "portas"].filter(Boolean) as string[];

export const SQL_PERFIL = `create table if not exists public.cliente_perfil_decisao (
  cliente_id uuid primary key references public.clientes(id) on delete cascade,
  ano_construcao int, qtd_unidades int, administradora text, decisor_nome text,
  decisor_cargo text, decisor_genero text, aprovador text, dias_aprovacao int,
  fonte text, evidencia text, atualizado_em timestamptz not null default now()
);
alter table public.cliente_perfil_decisao enable row level security;
drop policy if exists cliente_perfil_decisao_all on public.cliente_perfil_decisao;
create policy cliente_perfil_decisao_all on public.cliente_perfil_decisao for all to authenticated using (true) with check (true);`;

async function gravar(id: string, f: Form): Promise<string | null> {
  const n = (s: string) => (s.trim() === "" || isNaN(Number(s)) ? null : Math.round(Number(s)));
  const ano = n(f.ano);
  if (ano != null && (ano < 1800 || ano > 2100)) return "Ano de construção fora do normal (use 4 dígitos, ex.: 1998).";
  const { error } = await supabase.from("cliente_perfil_decisao").upsert({
    cliente_id: id, ano_construcao: ano, decisor_cargo: f.cargo || null, decisor_genero: f.genero || null, aprovador: f.aprovador || null,
    dias_aprovacao: n(f.dias), decisor_nome: f.decisor.trim() || null, administradora: f.adm.trim() || null, fonte: "manual", atualizado_em: new Date().toISOString(),
  }, { onConflict: "cliente_id" });
  if (error) return error.message;
  const { error: e2 } = await supabase.from("clientes").update({ qtd_andares: n(f.andares), qtd_portas_cf: n(f.portas) }).eq("id", id);
  return e2?.message ?? null;
}

const lerCargo = (s: string) => { const t = norm(s); return t.startsWith("sub") ? "subsindico" : t.includes("sindic") ? "sindico" : t.includes("admin") ? "administrador" : t.includes("gerent") ? "gerente" : t.includes("zelad") || t.includes("porteir") || t.includes("concierge") ? "zelador" : t.includes("consel") ? "conselho" : t ? "outro" : ""; };
const lerGenero = (s: string) => { const t = norm(s); return /^(f|fem|mulher|feminino|sindica)/.test(t) ? "F" : /^(m|masc|homem|masculino)/.test(t) ? "M" : ""; };
const lerAprov = (s: string) => { const t = norm(s); return t.includes("assemb") ? "assembleia" : t.includes("consel") ? "conselho" : t.includes("admin") ? "administradora" : t.includes("sindic") ? "sindico" : ""; };

export default function CompletarPerfil({ dados, onSalvo }: { dados: Dados; onSalvo: () => void }) {
  const [busca, setBusca] = useState("");
  const [soFaltando, setSoFaltando] = useState(true);
  const [soCompram, setSoCompram] = useState(true);
  const [pagina, setPagina] = useState(0);
  const [edit, setEdit] = useState<Record<string, Form>>({});
  const [salvando, setSalvando] = useState<string | null>(null);
  const [salvos, setSalvos] = useState<Record<string, boolean>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [colar, setColar] = useState(false);
  const [texto, setTexto] = useState("");
  const [previa, setPrevia] = useState<{ c: ClienteInt; f: Form }[] | null>(null);
  const [naoAchou, setNaoAchou] = useState<string[]>([]);
  const [copiado, setCopiado] = useState(false);

  const todos = dados.clientes;
  const preenchidos = todos.filter((c) => c.perfil && (c.perfil.ano_construcao || c.perfil.decisor_cargo)).length;
  const lista = useMemo(() => {
    const q = norm(busca);
    return todos.filter((c) => (!soCompram || c.receita > 0) && (!q || norm(c.nome).includes(q)) && (!soFaltando || faltas(vazio(c)).length > 0))
      .sort((a, b) => b.receita - a.receita);
  }, [todos, busca, soFaltando, soCompram]);
  const PAG = 12; const paginas = Math.max(1, Math.ceil(lista.length / PAG));
  const visiveis = lista.slice(pagina * PAG, pagina * PAG + PAG);

  const valor = (c: ClienteInt) => edit[c.id] ?? vazio(c);
  const set = (c: ClienteInt, k: keyof Form, v: string) => { setEdit((e) => ({ ...e, [c.id]: { ...valor(c), [k]: v } })); setSalvos((s) => ({ ...s, [c.id]: false })); };
  const salvar = async (c: ClienteInt) => {
    setSalvando(c.id); setErro(null);
    const e = await gravar(c.id, valor(c));
    setSalvando(null);
    if (e) { setErro(`${c.nome}: ${e}`); return; }
    setSalvos((s) => ({ ...s, [c.id]: true }));
  };

  if (!dados.perfilOk) {
    return (
      <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
        <p className="font-bold">Falta criar a tabela onde esses dados ficam (passo único)</p>
        <p>No <b>Supabase → SQL Editor → New query</b>, cole o texto abaixo e clique em <b>Run</b>. Depois toque em <b>Atualizar</b> no topo da página.</p>
        <pre className="overflow-x-auto rounded-lg bg-white p-2 text-[11px] text-gray-800">{SQL_PERFIL}</pre>
        <button onClick={() => { navigator.clipboard?.writeText(SQL_PERFIL); setCopiado(true); }} className="rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white">{copiado ? "Copiado" : "Copiar texto"}</button>
      </div>
    );
  }

  const analisar = () => {
    const linhas = texto.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (!linhas.length) return;
    const sep = linhas[0].includes("\t") ? "\t" : linhas[0].includes(";") ? ";" : ",";
    const cols = linhas[0].split(sep).map((x) => norm(x));
    const temCab = cols.some((x) => /nome|cliente|predio|condominio/.test(x));
    const idx = (re: RegExp, padrao: number) => { const i = cols.findIndex((x) => re.test(x)); return temCab ? i : padrao; };
    const ix = { nome: idx(/nome|cliente|predio|condominio/, 0), ano: idx(/ano|constru/, 1), cargo: idx(/cargo|decide|decisor/, 2), gen: idx(/gener|sexo/, 3), apr: idx(/aprov/, 4), dias: idx(/dias|rapidez/, 5), and: idx(/andar/, 6), por: idx(/porta/, 7), dec: idx(/responsavel|contato|nome do/, -1) };
    const porNome = new Map(todos.map((c) => [norm(c.nome), c]));
    const ok: { c: ClienteInt; f: Form }[] = []; const nao: string[] = [];
    (temCab ? linhas.slice(1) : linhas).forEach((l) => {
      const p = l.split(sep).map((x) => x.trim()); const nome = p[ix.nome] ?? "";
      let c = porNome.get(norm(nome));
      if (!c) { const n = norm(nome); if (n.length > 5) c = todos.find((x) => norm(x.nome).includes(n) || n.includes(norm(x.nome))); }
      if (!c) { if (nome) nao.push(nome); return; }
      const base = vazio(c);
      const g = (i: number) => (i >= 0 ? p[i] ?? "" : "");
      ok.push({ c, f: { ...base, ano: g(ix.ano).replace(/\D/g, "").slice(0, 4) || base.ano, cargo: lerCargo(g(ix.cargo)) || base.cargo, genero: lerGenero(g(ix.gen)) || base.genero, aprovador: lerAprov(g(ix.apr)) || base.aprovador, dias: g(ix.dias).replace(/\D/g, "") || base.dias, andares: g(ix.and).replace(/\D/g, "") || base.andares, portas: g(ix.por).replace(/\D/g, "") || base.portas, decisor: g(ix.dec) || base.decisor } });
    });
    setPrevia(ok); setNaoAchou(nao);
  };
  const importar = async () => {
    if (!previa) return; setSalvando("import"); setErro(null);
    for (const { c, f } of previa) { const e = await gravar(c.id, f); if (e) { setErro(`${c.nome}: ${e}`); break; } }
    setSalvando(null); setPrevia(null); setTexto(""); setColar(false); onSalvo();
  };

  return (
    <section className="space-y-3 rounded-2xl border border-gray-200 bg-white p-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1 basis-56">
          <h2 className="text-sm font-bold text-gray-900">Completar dados do cliente ideal</h2>
          <p className="text-xs text-gray-500">{preenchidos} de {todos.length} clientes com ano do prédio ou quem decide preenchidos. Quanto mais você preencher, mais precisos ficam o quadro e o ranking de novos clientes.</p>
        </div>
        <button onClick={() => { setColar(!colar); setPrevia(null); }} className="flex items-center gap-1.5 rounded-xl border border-gray-200 px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"><ClipboardPaste className="h-3.5 w-3.5" />Colar de uma planilha</button>
        <button onClick={onSalvo} className="rounded-xl bg-gray-900 px-3 py-2 text-xs font-semibold text-white">Atualizar quadros</button>
      </div>

      {colar && (
        <div className="space-y-2 rounded-xl bg-gray-50 p-3 text-xs">
          <p className="text-gray-700">Copie as linhas da sua planilha (Excel, Numbers ou Google Planilhas) e cole aqui. A primeira coluna deve ser o <b>nome do cliente</b>. Colunas aceitas, nesta ordem se não houver cabeçalho: <b>nome · ano do prédio · cargo de quem decide · gênero · quem aprova · dias para aprovar · andares · portas</b>. Se a primeira linha tiver os títulos, a ordem pode variar.</p>
          <textarea value={texto} onChange={(e) => { setTexto(e.target.value); setPrevia(null); }} rows={5} placeholder={"Condomínio Bora Bora\t1998\tSíndico\tMulher\tAssembleia\t12"} className="w-full rounded-lg border border-gray-200 bg-white p-2 font-mono text-[11px] text-gray-800" />
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={analisar} disabled={!texto.trim()} className="rounded-lg bg-gray-800 px-3 py-1.5 font-semibold text-white disabled:opacity-40">Conferir antes de salvar</button>
            {previa && <span className="text-gray-700"><b>{previa.length}</b> clientes reconhecidos{naoAchou.length ? <> · <b>{naoAchou.length}</b> não encontrados</> : null}</span>}
            {previa && previa.length > 0 && <button onClick={importar} disabled={salvando === "import"} className="flex items-center gap-1 rounded-lg bg-green-700 px-3 py-1.5 font-semibold text-white">{salvando === "import" && <Loader2 className="h-3 w-3 animate-spin" />}Salvar {previa.length}</button>}
          </div>
          {previa && naoAchou.length > 0 && <p className="text-amber-800">Não encontrei: {naoAchou.slice(0, 8).join(", ")}{naoAchou.length > 8 ? "…" : ""}. Confira se o nome está igual ao do cadastro.</p>}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <label className="relative min-w-0 flex-1 basis-48"><Search className="absolute left-2 top-2 h-3.5 w-3.5 text-gray-400" /><input value={busca} onChange={(e) => { setBusca(e.target.value); setPagina(0); }} placeholder="Buscar cliente" className="w-full rounded-lg border border-gray-200 bg-white py-1.5 pl-7 pr-2 text-gray-800" /></label>
        <label className="flex items-center gap-1 text-gray-600"><input type="checkbox" checked={soFaltando} onChange={(e) => { setSoFaltando(e.target.checked); setPagina(0); }} />Só com dado faltando</label>
        <label className="flex items-center gap-1 text-gray-600"><input type="checkbox" checked={soCompram} onChange={(e) => { setSoCompram(e.target.checked); setPagina(0); }} />Só quem já comprou</label>
        <span className="ml-auto text-gray-500">{lista.length} clientes, do maior faturamento ao menor</span>
      </div>
      {erro && <p className="flex gap-1.5 rounded-lg bg-red-50 p-2 text-xs text-red-800"><TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />{erro}</p>}

      <div className="space-y-2">
        {visiveis.map((c) => {
          const f = valor(c); const fal = faltas(f);
          const campo = "w-full rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-xs text-gray-800";
          return (
            <div key={c.id} className="rounded-xl border border-gray-200 p-3">
              <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="text-sm font-semibold text-gray-900">{c.nome}</span>
                <span className="text-[11px] text-gray-500">{c.bairro || "sem bairro"} · {c.zona}{c.receita > 0 ? ` · R$ ${Math.round(c.receita).toLocaleString("pt-BR")}` : ""}</span>
                {fal.length > 0 && <span className="text-[11px] text-amber-700">falta: {fal.join(", ")}</span>}
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-5">
                <label className="text-[11px] text-gray-500">Ano do prédio<input inputMode="numeric" value={f.ano} onChange={(e) => set(c, "ano", e.target.value)} placeholder="1998" className={campo} /></label>
                <label className="text-[11px] text-gray-500">Quem decide<select value={f.cargo} onChange={(e) => set(c, "cargo", e.target.value)} className={campo}><option value="">—</option>{CARGOS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
                <label className="text-[11px] text-gray-500">Gênero de quem decide<select value={f.genero} onChange={(e) => set(c, "genero", e.target.value)} className={campo}><option value="">—</option><option value="F">Mulher</option><option value="M">Homem</option></select></label>
                <label className="text-[11px] text-gray-500">Quem aprova<select value={f.aprovador} onChange={(e) => set(c, "aprovador", e.target.value)} className={campo}><option value="">—</option>{APROV.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
                <label className="text-[11px] text-gray-500">Dias para aprovar<input inputMode="numeric" value={f.dias} onChange={(e) => set(c, "dias", e.target.value)} placeholder="7" className={campo} /></label>
                <label className="text-[11px] text-gray-500">Andares<input inputMode="numeric" value={f.andares} onChange={(e) => set(c, "andares", e.target.value)} className={campo} /></label>
                <label className="text-[11px] text-gray-500">Portas corta-fogo<input inputMode="numeric" value={f.portas} onChange={(e) => set(c, "portas", e.target.value)} className={campo} /></label>
                <label className="text-[11px] text-gray-500">Nome de quem decide<input value={f.decisor} onChange={(e) => set(c, "decisor", e.target.value)} className={campo} /></label>
                <label className="text-[11px] text-gray-500">Administradora<input value={f.adm} onChange={(e) => set(c, "adm", e.target.value)} className={campo} /></label>
                <div className="flex items-end"><button onClick={() => salvar(c)} disabled={salvando === c.id} className={cn("flex w-full items-center justify-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold", salvos[c.id] ? "bg-green-100 text-green-800" : "bg-green-700 text-white")}>{salvando === c.id ? <Loader2 className="h-3 w-3 animate-spin" /> : salvos[c.id] ? <Check className="h-3 w-3" /> : null}{salvos[c.id] ? "Salvo" : "Salvar"}</button></div>
              </div>
            </div>
          );
        })}
        {visiveis.length === 0 && <p className="py-4 text-center text-xs text-gray-500">Nenhum cliente com esse filtro.</p>}
      </div>
      {paginas > 1 && (
        <div className="flex items-center justify-between text-xs text-gray-600">
          <button disabled={pagina === 0} onClick={() => setPagina(pagina - 1)} className="rounded-lg border border-gray-200 px-3 py-1.5 disabled:opacity-40">Anterior</button>
          <span>Página {pagina + 1} de {paginas}</span>
          <button disabled={pagina >= paginas - 1} onClick={() => setPagina(pagina + 1)} className="rounded-lg border border-gray-200 px-3 py-1.5 disabled:opacity-40">Próxima</button>
        </div>
      )}
      <p className="text-[11px] text-gray-400">Depois de salvar vários clientes, toque em <b>Atualizar quadros</b> para o cliente ideal recalcular com os novos dados.</p>
    </section>
  );
}
