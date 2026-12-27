import { useEffect, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { MEDIDAS_PADRAO, normalizarMedidas, valoresFaixa, type ConfigMedidas } from "@/lib/campoMedidas";

const CAMPOS = [["largura", "Largura"], ["altura", "Altura"], ["espessura", "Espessura"]] as const;
type Txt = Record<keyof ConfigMedidas, { min: string; max: string; passo: string }>;
const paraTxt = (c: ConfigMedidas): Txt => Object.fromEntries(CAMPOS.map(([k]) => [k, { min: String(c[k].min).replace(".", ","), max: String(c[k].max).replace(".", ","), passo: String(c[k].passo).replace(".", ",") }])) as Txt;
const num = (s: string) => Number(s.replace(",", "."));

// Faixas de medida (em metros) que o técnico escolhe nas portas condenadas.
export function EditorMedidas() {
  const [t, setT] = useState<Txt>(paraTxt(MEDIDAS_PADRAO));
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);

  useEffect(() => {
    supabase.from("campo_config").select("valor").eq("chave", "medidas").maybeSingle().then(({ data, error }) => {
      if (error) setMsg({ ok: false, t: `Não consegui carregar (${error.message}). Falta rodar o SQL 20270113_campo_config.sql no Supabase? Enquanto isso valem as faixas padrão.` });
      else if (data) setT(paraTxt(normalizarMedidas(data.valor)));
      setCarregando(false);
    });
  }, []);

  const cfg = (): ConfigMedidas => Object.fromEntries(CAMPOS.map(([k]) => [k, { min: num(t[k].min), max: num(t[k].max), passo: num(t[k].passo) }])) as ConfigMedidas;
  const erro = (k: keyof ConfigMedidas) => { const f = cfg()[k]; return !(f.passo > 0 && f.min > 0 && f.max >= f.min) ? "Confira: mínimo, máximo e passo precisam ser números válidos (máximo ≥ mínimo)." : (f.max - f.min) / f.passo > 5000 ? "Passo pequeno demais para essa faixa (mais de 5.000 opções)." : null; };

  async function salvar() {
    if (CAMPOS.some(([k]) => erro(k))) { setMsg({ ok: false, t: "Corrija as faixas marcadas antes de salvar." }); return; }
    setSalvando(true); setMsg(null);
    const { error } = await supabase.from("campo_config").upsert({ chave: "medidas", valor: cfg(), atualizado_em: new Date().toISOString() });
    setMsg(error ? { ok: false, t: `Não consegui salvar: ${error.message}` } : { ok: true, t: "Salvo. Os técnicos recebem as faixas novas na próxima sincronização do app de campo." });
    setSalvando(false);
  }

  return (
    <div className="space-y-3 rounded-2xl border border-gray-200 bg-white p-4">
      <div>
        <h2 className="text-lg font-bold text-gray-900">Medidas da porta condenada</h2>
        <p className="mt-1 text-sm text-gray-500">Faixa que o técnico pode escolher, em <b>metros</b>. O passo é o intervalo entre uma opção e outra (0,01 = de 1 em 1 cm; 0,001 = de 1 em 1 mm).</p>
      </div>
      {carregando ? <Loader2 className="h-5 w-5 animate-spin text-gray-400" /> : (
        <div className="space-y-3">
          {CAMPOS.map(([k, r]) => (
            <div key={k}>
              <p className="text-sm font-bold text-gray-800">{r}</p>
              <div className="mt-1 grid grid-cols-3 gap-2">
                {([["min", "Mínimo (m)"], ["max", "Máximo (m)"], ["passo", "Passo (m)"]] as const).map(([c, l]) => (
                  <label key={c} className="text-[11px] font-semibold text-gray-500">{l}
                    <input inputMode="decimal" value={t[k][c]} onChange={e => setT(x => ({ ...x, [k]: { ...x[k], [c]: e.target.value } }))} className="mt-0.5 w-full rounded-lg border border-gray-300 p-2 text-base font-normal text-gray-900" />
                  </label>
                ))}
              </div>
              {erro(k) ? <p className="mt-1 text-xs text-red-600">{erro(k)}</p> : <p className="mt-1 text-xs text-gray-400">{valoresFaixa(cfg()[k]).length} opções</p>}
            </div>
          ))}
        </div>
      )}
      {msg && <p className={`rounded-lg p-2.5 text-sm ${msg.ok ? "bg-green-50 text-green-800" : "bg-red-50 text-red-700"}`}>{msg.ok && <Check className="mr-1 inline h-4 w-4" />}{msg.t}</p>}
      <div className="flex gap-2">
        <button onClick={salvar} disabled={salvando || carregando} className="h-11 flex-1 rounded-xl bg-[#1a6b2f] text-sm font-bold text-white disabled:opacity-50">{salvando ? "Salvando…" : "Salvar medidas"}</button>
        <button onClick={() => setT(paraTxt(MEDIDAS_PADRAO))} className="h-11 rounded-xl bg-white px-4 text-sm font-bold text-gray-600 ring-1 ring-gray-300">Padrão</button>
      </div>
    </div>
  );
}
