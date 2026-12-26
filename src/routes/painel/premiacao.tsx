import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Award, Crown, Gift, Loader2, Pencil, Trophy } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/hooks/useAuth";
import { Podio } from "@/components/ranking/RankingView";
import { calcularRanking, faixaTrimestre, mesmoTecnico, trimestreDe, type LinhaRanking } from "@/lib/ranking";

export const Route = createFileRoute("/painel/premiacao")({ component: PremiacaoPage });

interface Premio { id: string; ano: number; trimestre: number; titulo: string; premio: string; descricao: string | null; regras: string | null; vencedor_nome: string | null; vencedor_pontos: number | null; encerrada_em: string | null }
const NOME_TRI = ["", "1º trimestre (jan–mar)", "2º trimestre (abr–jun)", "3º trimestre (jul–set)", "4º trimestre (out–dez)"];

function PremiacaoPage() {
  const { usuario } = useAuth();
  const admin = usuario?.perfil === "admin";
  const hoje = new Date();
  const ano = hoje.getFullYear(), tri = trimestreDe(hoje);
  const { ini, fim } = faixaTrimestre(ano, tri);
  const diasRestantes = Math.max(0, Math.ceil((new Date(fim + "T23:59:59").getTime() - hoje.getTime()) / 86400000));

  const [premios, setPremios] = useState<Premio[]>([]);
  const [semTabela, setSemTabela] = useState(false);
  const [ranking, setRanking] = useState<LinhaRanking[] | null>(null);
  const [editando, setEditando] = useState(false);
  const [form, setForm] = useState({ titulo: "", premio: "", descricao: "", regras: "" });
  const [msg, setMsg] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(async () => {
    const { data, error } = await supabase.from("premiacoes").select("*").order("ano", { ascending: false }).order("trimestre", { ascending: false });
    if (error) { setSemTabela(true); } else { setSemTabela(false); setPremios((data ?? []) as Premio[]); }
    try { setRanking(await calcularRanking(ini, fim)); } catch { setRanking([]); }
  }, [ini, fim]);
  useEffect(() => { void carregar(); }, [carregar]);

  const atual = useMemo(() => premios.find(p => p.ano === ano && p.trimestre === tri) ?? null, [premios, ano, tri]);
  const passados = premios.filter(p => !(p.ano === ano && p.trimestre === tri));
  const meuLugar = ranking && usuario ? ranking.findIndex(l => mesmoTecnico(l.nome, usuario.nome)) : -1;

  function abrirForm() {
    setForm({ titulo: atual?.titulo ?? "", premio: atual?.premio ?? "", descricao: atual?.descricao ?? "", regras: atual?.regras ?? "" });
    setEditando(true); setMsg(null);
  }
  async function salvar() {
    if (!form.titulo.trim() || !form.premio.trim()) { setMsg("Preencha o título e o prêmio."); return; }
    setSalvando(true);
    const reg = { ano, trimestre: tri, titulo: form.titulo.trim(), premio: form.premio.trim(), descricao: form.descricao.trim() || null, regras: form.regras.trim() || null };
    const { error } = atual ? await supabase.from("premiacoes").update(reg).eq("id", atual.id) : await supabase.from("premiacoes").insert({ ...reg, criado_por: usuario?.id });
    setSalvando(false);
    if (error) { setMsg("Não consegui salvar: " + error.message); return; }
    setEditando(false); void carregar();
  }
  async function encerrar(p: Premio) {
    if (!window.confirm(`Encerrar "${p.titulo}" e registrar o vencedor atual do ranking? Isso não pode ser desfeito pela tela.`)) return;
    const f = faixaTrimestre(p.ano, p.trimestre);
    const r = await calcularRanking(f.ini, f.fim);
    const { error } = await supabase.from("premiacoes").update({ vencedor_nome: r[0]?.nome ?? null, vencedor_pontos: r[0]?.concluidos ?? null, encerrada_em: new Date().toISOString() }).eq("id", p.id);
    if (error) setMsg("Não consegui encerrar: " + error.message); else void carregar();
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5 p-4 sm:p-5">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-100 text-amber-600"><Award className="h-6 w-6" /></span>
        <div className="mr-auto"><h1 className="text-xl font-bold text-gray-900">Premiação e mérito</h1><p className="text-sm text-gray-500">A cada trimestre, um prêmio para quem mais entrega</p></div>
        <Link to="/painel/ranking" className="flex items-center gap-1.5 rounded-xl bg-gray-100 px-3 py-2 text-xs font-bold text-gray-700 hover:bg-gray-200"><Trophy className="h-4 w-4" />Ranking</Link>
      </div>

      {semTabela && <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">As premiações ainda não podem ser salvas: falta rodar o SQL <strong>20261229_premiacoes.sql</strong> no Supabase. O ranking do trimestre abaixo já funciona.</p>}

      {/* Prêmio do trimestre */}
      <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-amber-400 via-amber-500 to-orange-500 p-5 text-white shadow-lg">
        <p className="text-[11px] font-bold uppercase tracking-widest text-white/80">{NOME_TRI[tri]} · {ano} · faltam {diasRestantes} dia{diasRestantes !== 1 ? "s" : ""}</p>
        {atual ? (
          <>
            <h2 className="mt-1 text-2xl font-black leading-tight">{atual.titulo}</h2>
            <p className="mt-2 flex items-center gap-2 text-lg font-bold"><Gift className="h-5 w-5" />{atual.premio}</p>
            {atual.descricao && <p className="mt-2 text-sm text-white/90">{atual.descricao}</p>}
            {atual.regras && <p className="mt-3 rounded-xl bg-white/15 p-3 text-xs text-white/95"><strong>Regras:</strong> {atual.regras}</p>}
          </>
        ) : (
          <p className="mt-2 text-lg font-bold">O prêmio deste trimestre ainda não foi definido.</p>
        )}
        {admin && !semTabela && (
          <div className="mt-4 flex flex-wrap gap-2">
            <button onClick={abrirForm} className="flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-bold text-amber-700"><Pencil className="h-3.5 w-3.5" />{atual ? "Editar prêmio" : "Definir prêmio"}</button>
            {atual && !atual.encerrada_em && <button onClick={() => encerrar(atual)} className="rounded-xl bg-black/25 px-3 py-2 text-xs font-bold text-white">Encerrar e registrar vencedor</button>}
          </div>
        )}
      </section>

      {editando && (
        <section className="space-y-3 rounded-2xl border border-gray-200 bg-white p-4">
          <h3 className="text-sm font-bold text-gray-800">Prêmio do {NOME_TRI[tri]}</h3>
          {([["titulo", "Nome da premiação (ex.: Destaque do 1º trimestre)"], ["premio", "Prêmio (ex.: Day off + R$ 500)"]] as const).map(([k, ph]) => (
            <input key={k} value={form[k]} onChange={e => setForm({ ...form, [k]: e.target.value })} placeholder={ph} className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm" />
          ))}
          <textarea value={form.descricao} onChange={e => setForm({ ...form, descricao: e.target.value })} placeholder="Descrição / mensagem para a equipe" rows={2} className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm" />
          <textarea value={form.regras} onChange={e => setForm({ ...form, regras: e.target.value })} placeholder="Regras específicas deste prêmio (opcional)" rows={2} className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm" />
          {msg && <p className="text-xs text-red-600">{msg}</p>}
          <div className="flex gap-2">
            <button onClick={salvar} disabled={salvando} className="rounded-lg bg-[#1a6b2f] px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{salvando ? "Salvando…" : "Salvar"}</button>
            <button onClick={() => setEditando(false)} className="rounded-lg bg-gray-100 px-4 py-2 text-sm font-semibold text-gray-600">Cancelar</button>
          </div>
        </section>
      )}
      {!editando && msg && <p className="text-xs text-red-600">{msg}</p>}

      {/* Disputa do trimestre */}
      <section className="rounded-3xl bg-white p-4 ring-1 ring-gray-100">
        <h3 className="mb-3 text-center text-xs font-bold uppercase tracking-wide text-amber-700">Disputa do trimestre agora</h3>
        {ranking === null ? <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-gray-300" /></div>
          : ranking.length === 0 ? <p className="py-6 text-center text-sm text-gray-400">Ninguém concluiu serviços neste trimestre ainda.</p>
          : <>
            <Podio linhas={ranking} />
            {meuLugar >= 0 && <p className="mt-3 text-center text-xs text-gray-500">Você está em <strong>#{meuLugar + 1}</strong> com {ranking[meuLugar].concluidos} concluído{ranking[meuLugar].concluidos !== 1 ? "s" : ""}.</p>}
          </>}
      </section>

      {/* Como funciona */}
      <section className="rounded-2xl border border-gray-200 bg-white p-4 text-sm text-gray-600">
        <h3 className="mb-2 text-sm font-bold text-gray-800">Como funciona o mérito</h3>
        <ul className="list-disc space-y-1 pl-5">
          <li>Cada serviço ou vistoria <strong>concluído</strong> vale 1 ponto.</li>
          <li>Empate: vence quem atendeu mais portas; depois, ordem alfabética.</li>
          <li>O trimestre vai de 1º/jan–31/mar, 1º/abr–30/jun, 1º/jul–30/set e 1º/out–31/dez.</li>
          <li>Ao fim do trimestre, a direção encerra a premiação e o vencedor entra no histórico.</li>
        </ul>
      </section>

      {/* Histórico */}
      {passados.length > 0 && (
        <section>
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-400">Histórico de premiações</h3>
          <div className="space-y-2">
            {passados.map(p => (
              <div key={p.id} className="flex items-center gap-3 rounded-2xl bg-white p-3 ring-1 ring-gray-100">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-600"><Crown className="h-5 w-5" /></span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-gray-800">{p.titulo}</p>
                  <p className="text-[11px] text-gray-500">{p.trimestre}º tri {p.ano} · {p.premio}</p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-bold text-gray-800">{p.vencedor_nome ?? "Em aberto"}</p>
                  {p.vencedor_pontos != null && <p className="text-[11px] text-gray-500">{p.vencedor_pontos} concl.</p>}
                  {admin && !p.encerrada_em && <button onClick={() => encerrar(p)} className="text-[11px] font-semibold text-amber-600 underline">encerrar</button>}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
