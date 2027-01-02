import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "@tanstack/react-router";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/lib/supabase";
import { calcular, type Premissas, type Mes } from "@/components/painel/AgendaAnual";
import { EVENTO, iso, linhasRotina, type Modelo, type Pessoa, type Tarefa } from "@/lib/meuDia";

const numeros = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v])) as T;

// Cria a rotina de hoje da pessoa, se ainda não existir (mesma conta de vistorias da tela Meu Dia).
async function criarRotina(pessoa: Pessoa, hoje: string) {
  const [cfg, mods, prem, mes] = await Promise.all([
    supabase.from("meu_dia_config").select("inicio").eq("id", 1).maybeSingle(),
    supabase.from("meu_dia_modelos").select("*").eq("ativo", true).eq("pessoa", pessoa),
    supabase.from("plano_agenda_premissas").select("*").eq("ano", Number(hoje.slice(0, 4))).maybeSingle(),
    supabase.from("plano_agenda_meses").select("*").eq("ano", Number(hoje.slice(0, 4))).eq("mes", Number(hoje.slice(5, 7))).maybeSingle(),
  ]);
  if (!cfg.data || !mods.data) return false;
  const p = prem.data ? numeros(prem.data as Premissas) : null, m = mes.data ? numeros(mes.data as Mes) : null;
  const novas = linhasRotina(mods.data as Modelo[], hoje, hoje, cfg.data.inicio, (md) => (md.tipo === "vistoria" && p && m ? Math.max(1, Math.ceil(calcular(p, m).vistorias / 13)) : md.alvo));
  if (!novas.length) return true;
  const r = await supabase.from("meu_dia_tarefas").upsert(novas, { onConflict: "modelo_id,data", ignoreDuplicates: true });
  return !r.error;
}

// Tarefas e serviços de hoje de quem está logado. Atualiza ao trocar de tela, ao voltar para a aba, quando avisam e a cada 30s.
export function useHoje() {
  const { usuario } = useAuth();
  const { pathname } = useLocation();
  const [pessoa, setPessoa] = useState<Pessoa | null>(null);
  const [vinculado, setVinculado] = useState(false);
  const [tarefas, setTarefas] = useState<Tarefa[]>([]);
  const [servicos, setServicos] = useState<{ status: string }[]>([]);
  const criado = useRef("");
  const id = usuario?.id, admin = usuario?.perfil === "admin";

  const carregar = useCallback(async () => {
    if (!id) return;
    const v = await supabase.from("meu_dia_pessoas").select("pessoa").eq("usuario_id", id).maybeSingle();
    if (v.error) return;
    const vinc = (v.data as { pessoa: Pessoa } | null)?.pessoa ?? null;
    const p: Pessoa | null = vinc ?? (admin ? "rafael" : null);
    setVinculado(!!vinc); setPessoa(p);
    if (!p) return;
    const hoje = iso(new Date());
    if (criado.current !== hoje && (await criarRotina(p, hoje))) criado.current = hoje;
    const [t, a] = await Promise.all([
      supabase.from("meu_dia_tarefas").select("*").eq("data", hoje).eq("pessoa", p).order("peso", { ascending: false }).order("titulo"),
      supabase.from("atendimentos").select("status, classificacao").eq("data_agendada", hoje),
    ]);
    const serv = ((a.data ?? []) as { status: string; classificacao: string | null }[]).filter((x) => x.status !== "Cancelado" && x.classificacao !== "Vistoria");
    setServicos(serv);
    // "Executar serviços" só conta em dia que tem serviço na agenda.
    if (!t.error) setTarefas(((t.data ?? []) as Tarefa[]).filter((x) => !x.ignorada && x.data === hoje && (x.tipo !== "execucao" || serv.length > 0)));
  }, [id, admin]);

  useEffect(() => { carregar(); }, [carregar, pathname]);
  useEffect(() => {
    const atualizar = () => { if (document.visibilityState === "visible") carregar(); };
    const t = setInterval(atualizar, 30000);
    window.addEventListener(EVENTO, atualizar); document.addEventListener("visibilitychange", atualizar);
    return () => { clearInterval(t); window.removeEventListener(EVENTO, atualizar); document.removeEventListener("visibilitychange", atualizar); };
  }, [carregar]);

  return { pessoa, vinculado, tarefas, setTarefas, servicos, carregar };
}
