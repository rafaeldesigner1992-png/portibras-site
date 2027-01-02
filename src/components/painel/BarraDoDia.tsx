import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation } from "@tanstack/react-router";
import { Check, ChevronDown, ChevronUp, Plus, X } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { EVENTO, iso, linhasRotina, parte, type Modelo, type Pessoa, type Tarefa } from "@/lib/meuDia";

const CONTAM = ["prospeccao", "proposta", "contrato"];
const CURTO: Record<string, string> = { prospeccao: "Contato", proposta: "Retorno de proposta", contrato: "Oferta de contrato" };

// Barra com as tarefas de hoje. Grava na mesma tabela do Meu Dia, então os dois ficam sempre iguais.
export function BarraDoDia() {
  const { usuario } = useAuth();
  const { pathname } = useLocation();
  const [pessoa, setPessoa] = useState<Pessoa | null>(null);
  const [tarefas, setTarefas] = useState<Tarefa[]>([]);
  const [aberta, setAberta] = useState(() => localStorage.getItem("barra-dia") !== "fechada");
  const [nova, setNova] = useState<string | null>(null);
  const [perguntar, setPerguntar] = useState(false);
  const [erro, setErro] = useState(false);
  const criado = useRef("");
  const id = usuario?.id;

  const carregar = useCallback(async () => {
    if (!id) return;
    const v = await supabase.from("meu_dia_pessoas").select("pessoa").eq("usuario_id", id).maybeSingle();
    const p = (v.data as { pessoa: Pessoa } | null)?.pessoa ?? null;
    setPessoa(p);
    if (!p) return;
    const hoje = iso(new Date());
    if (criado.current !== hoje) {
      const [cfg, mods] = await Promise.all([
        supabase.from("meu_dia_config").select("inicio").eq("id", 1).maybeSingle(),
        supabase.from("meu_dia_modelos").select("*").eq("ativo", true).eq("pessoa", p),
      ]);
      if (cfg.data && mods.data) {
        const novas = linhasRotina(mods.data as Modelo[], hoje, hoje, cfg.data.inicio);
        const r = novas.length ? await supabase.from("meu_dia_tarefas").upsert(novas, { onConflict: "modelo_id,data", ignoreDuplicates: true }) : null;
        if (!r?.error) criado.current = hoje;
      }
    }
    const t = await supabase.from("meu_dia_tarefas").select("*").eq("data", hoje).eq("pessoa", p).order("peso", { ascending: false }).order("titulo");
    if (!t.error) setTarefas(((t.data ?? []) as Tarefa[]).filter((x) => !x.ignorada && x.data === hoje));
  }, [id]);

  // Recarrega ao trocar de tela, ao voltar para a aba, quando o Meu Dia avisa e a cada 30s.
  useEffect(() => { carregar(); }, [carregar, pathname]);
  useEffect(() => {
    const atualizar = (e?: Event) => { if (document.visibilityState === "visible" && (e as CustomEvent | undefined)?.detail !== "barra") carregar(); };
    const t = setInterval(() => atualizar(), 30000);
    window.addEventListener(EVENTO, atualizar); document.addEventListener("visibilitychange", atualizar);
    return () => { clearInterval(t); window.removeEventListener(EVENTO, atualizar); document.removeEventListener("visibilitychange", atualizar); };
  }, [carregar]);

  // Clicou para ligar, chamar no WhatsApp ou mandar e-mail: pergunta se conta na meta (clicar não é o mesmo que falar).
  useEffect(() => {
    const clique = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a[href]");
      if (a && /^(tel:|mailto:)|wa\.me|api\.whatsapp\.com/.test(a.getAttribute("href") ?? "")) setPerguntar(true);
    };
    document.addEventListener("click", clique, true);
    return () => document.removeEventListener("click", clique, true);
  }, []);

  async function marcar(t: Tarefa, feito: number) {
    const v = Math.max(0, feito);
    setTarefas((l) => l.map((x) => (x.id === t.id ? { ...x, feito: v } : x)));
    const r = await supabase.from("meu_dia_tarefas").update({ feito: v }).eq("id", t.id);
    setErro(!!r.error);
    if (r.error) carregar(); else window.dispatchEvent(new CustomEvent(EVENTO, { detail: "barra" }));
  }
  async function adicionar() {
    const titulo = nova?.trim();
    if (!titulo || !pessoa) return;
    const r = await supabase.from("meu_dia_tarefas").insert({ pessoa, data: iso(new Date()), titulo, peso: 2 });
    setErro(!!r.error);
    if (!r.error) { setNova(null); carregar(); }
  }
  function alternar() { localStorage.setItem("barra-dia", aberta ? "fechada" : "aberta"); setAberta(!aberta); }

  if (!pessoa) return null;
  const feitas = tarefas.filter((t) => parte(t) >= 1).length;
  const contaveis = tarefas.filter((t) => t.alvo && CONTAM.includes(t.tipo));

  return (
    <div className="flex-shrink-0 border-b border-gray-200 bg-white px-3 py-2 text-sm">
      <div className="flex items-center gap-2">
        <button type="button" onClick={alternar} aria-expanded={aberta} className="flex items-center gap-1 font-bold text-gray-900">
          Hoje {feitas}/{tarefas.length}{aberta ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>
        <div className="h-1.5 w-24 rounded-full bg-gray-200"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${tarefas.length ? (feitas / tarefas.length) * 100 : 0}%` }} /></div>
        {!tarefas.length && <span className="truncate text-xs text-gray-500">Nada programado para hoje.</span>}
        <button type="button" onClick={() => setNova(nova === null ? "" : null)} className="ml-auto flex items-center gap-1 text-xs font-semibold text-gray-700"><Plus className="h-3.5 w-3.5" />Tarefa</button>
        <Link to="/painel/meu-dia" className="whitespace-nowrap text-xs font-semibold text-orange-700 underline">Meu Dia</Link>
      </div>

      {aberta && tarefas.length > 0 && (
        <ul className="mt-2 flex gap-2 overflow-x-auto pb-1 md:max-h-28 md:flex-wrap md:overflow-y-auto">
          {tarefas.map((t) => {
            const ok = parte(t) >= 1;
            return (
              <li key={t.id} title={t.titulo} className={cn("flex flex-shrink-0 items-center gap-1.5 rounded-full border py-1 pl-1 pr-2", ok ? "border-emerald-300 bg-emerald-50" : "border-gray-200")}>
                <button type="button" aria-label={`Marcar ${t.titulo}`} onClick={() => marcar(t, ok ? 0 : t.alvo ?? 1)} className={cn("flex h-6 w-6 items-center justify-center rounded-full border", ok ? "border-emerald-500 bg-emerald-500 text-white" : "border-gray-300")}>{ok && <Check className="h-3.5 w-3.5" />}</button>
                <span className={cn("max-w-[14rem] truncate text-xs", ok ? "text-gray-400 line-through" : "text-gray-800")}>{t.titulo}</span>
                {t.alvo ? (
                  <>
                    <b className="text-xs text-gray-900">{t.feito}/{t.alvo}</b>
                    <button type="button" aria-label={`Somar um em ${t.titulo}`} onClick={() => marcar(t, t.feito + 1)} className="rounded-full bg-gray-900 px-2 py-0.5 text-xs font-bold text-white">+1</button>
                    {t.feito > 0 && <button type="button" aria-label={`Tirar um de ${t.titulo}`} onClick={() => marcar(t, t.feito - 1)} className="px-1 text-xs font-bold text-gray-400">−1</button>}
                  </>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {nova !== null && (
        <div className="mt-2 flex gap-2">
          <input autoFocus value={nova} onChange={(e) => setNova(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") adicionar(); }} placeholder="Nova tarefa para hoje" className="min-w-0 flex-1 rounded-lg border border-gray-200 px-3 py-1.5 text-sm" />
          <button type="button" onClick={adicionar} className="rounded-lg bg-gray-900 px-3 py-1.5 text-xs font-semibold text-white">Adicionar</button>
        </div>
      )}

      {perguntar && contaveis.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 px-2 py-1.5 text-xs text-amber-900">
          <b>Falou com o cliente? Conta como:</b>
          {contaveis.map((t) => <button key={t.id} type="button" onClick={() => { marcar(t, t.feito + 1); setPerguntar(false); }} className="rounded-full bg-amber-600 px-2.5 py-1 font-semibold text-white">{t.tipo === "prospeccao" && /reativar/i.test(t.titulo) ? "Cliente reativado" : CURTO[t.tipo]}</button>)}
          <button type="button" aria-label="Não contar" onClick={() => setPerguntar(false)} className="ml-auto flex items-center gap-1 font-semibold"><X className="h-3.5 w-3.5" />Não contar</button>
        </div>
      )}
      {erro && <p className="mt-1 text-xs text-red-700">Não consegui salvar. Confira a internet e tente de novo.</p>}
    </div>
  );
}
