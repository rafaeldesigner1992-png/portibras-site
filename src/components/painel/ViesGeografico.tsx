import { useCallback, useState } from "react";
import { ChevronDown, ChevronUp, Loader2, MapPinned } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { carregarDados } from "@/lib/inteligencia";
import { norm } from "@/lib/zonas";
import { cn } from "@/lib/utils";

// Probabilidade de um qui-quadrado ser tão grande quanto o observado se a geografia NÃO importasse (gama incompleta regularizada).
function gamaQ(a: number, x: number): number {
  if (x <= 0) return 1;
  const lg = (z: number): number => { const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5]; let y = z, t = z + 5.5; t -= (z + 0.5) * Math.log(t); let s = 1.000000000190015; for (const k of c) s += k / ++y; return -t + Math.log(2.5066282746310005 * s / z); };
  if (x < a + 1) { let ap = a, sum = 1 / a, del = sum; for (let n = 0; n < 300; n++) { ap++; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-12) break; } return 1 - sum * Math.exp(-x + a * Math.log(x) - lg(a)); }
  let b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
  for (let i = 1; i < 300; i++) { const an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300; c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < 1e-12) break; }
  return Math.exp(-x + a * Math.log(x) - lg(a)) * h;
}

type Linha = { municipio: string; contratos: number; fecharam: number; receita: number; condos: number; clientes: number; pen: number; vs: number };
type Resultado = { linhas: Linha[]; potencial: Linha[]; totalClientes: number; totalCondos: number; penMedia: number; qui2: number; gl: number; p: number; foraRJ: number };
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

async function calcular(): Promise<Resultado> {
  const d = await carregarDados();
  const rs = await supabase.from("receita_resumo").select("municipio,municipio_norm,total").eq("uf", "RJ").limit(2000);
  if (rs.error) throw new Error(rs.error.message);
  const base = new Map<string, { municipio: string; condos: number }>();
  (rs.data ?? []).forEach((r: { municipio: string | null; municipio_norm: string; total: number }) => base.set(r.municipio_norm, { municipio: r.municipio ?? r.municipio_norm, condos: r.total ?? 0 }));
  const por = new Map<string, { contratos: number; fecharam: number; receita: number }>();
  let foraRJ = 0;
  for (const c of d.clientes) {
    if (!(c.receita > 0 || c.contrato || c.propostasFechadas > 0)) continue;
    if ((c.uf || "RJ").toUpperCase() !== "RJ") { foraRJ++; continue; }
    let k = norm(c.cidadeOrig) || "rio de janeiro"; if (k === "rio") k = "rio de janeiro";
    const x = por.get(k) ?? { contratos: 0, fecharam: 0, receita: 0 };
    if (c.contrato) x.contratos++; if (c.receita > 0 || c.propostasFechadas > 0) x.fecharam++; x.receita += c.receita; por.set(k, x);
  }
  const chaves = new Set([...base.keys(), ...por.keys()]);
  const linhas: Linha[] = [];
  for (const k of chaves) {
    const b = base.get(k), c = por.get(k) ?? { contratos: 0, fecharam: 0, receita: 0 };
    const clientes = Math.max(c.contratos, c.fecharam);
    linhas.push({ municipio: b?.municipio ?? k, contratos: c.contratos, fecharam: c.fecharam, receita: c.receita, condos: b?.condos ?? 0, clientes, pen: b?.condos ? (clientes / b.condos) * 1000 : 0, vs: 0 });
  }
  const totalClientes = linhas.reduce((s, l) => s + l.clientes, 0), totalCondos = linhas.reduce((s, l) => s + l.condos, 0);
  const penMedia = totalCondos ? (totalClientes / totalCondos) * 1000 : 0;
  linhas.forEach((l) => { l.vs = penMedia ? l.pen / penMedia : 0; });

  // Teste: os clientes se distribuem pelos municípios como os prédios? Células com poucos prédios esperados são juntadas.
  let qui2 = 0, gl = 0, obsRest = 0, expRest = 0;
  for (const l of linhas) {
    const esp = totalCondos ? (l.condos / totalCondos) * totalClientes : 0;
    if (esp >= 5) { qui2 += (l.clientes - esp) ** 2 / esp; gl++; } else { obsRest += l.clientes; expRest += esp; }
  }
  if (expRest >= 5) { qui2 += (obsRest - expRest) ** 2 / expRest; gl++; }
  gl = Math.max(gl - 1, 1);
  const p = totalClientes >= 20 ? gamaQ(gl / 2, qui2 / 2) : 1;
  const ordenadas = linhas.filter((l) => l.clientes > 0).sort((a, b) => b.clientes - a.clientes || b.receita - a.receita).slice(0, 12);
  const potencial = linhas.filter((l) => l.condos >= 150 && l.vs < 0.5).sort((a, b) => b.condos - a.condos).slice(0, 6);
  return { linhas: ordenadas, potencial, totalClientes, totalCondos, penMedia, qui2, gl, p, foraRJ };
}

export default function ViesGeografico() {
  const [aberto, setAberto] = useState(false);
  const [r, setR] = useState<Resultado | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const abrir = useCallback(async () => {
    const abrindo = !aberto; setAberto(abrindo);
    if (abrindo && !r) { setCarregando(true); setErro(null); try { setR(await calcular()); } catch (e) { setErro(e instanceof Error ? e.message : String(e)); } setCarregando(false); }
  }, [aberto, r]);
  const pesa = r ? r.p < 0.01 : false;
  return (
    <div className="rounded-2xl border border-gray-200 bg-white">
      <button onClick={abrir} className="flex w-full items-center gap-3 p-3 text-left">
        <MapPinned className="h-5 w-5 text-emerald-700" />
        <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-gray-900">A região pesa no cliente ideal?</span>
          <span className="block text-[11px] text-gray-500">Compara onde estão seus clientes (contrato e serviços fechados) com onde estão os prédios na base da Receita</span></span>
        {aberto ? <ChevronUp className="h-4 w-4 text-gray-400" /> : <ChevronDown className="h-4 w-4 text-gray-400" />}
      </button>
      {aberto && (
        <div className="space-y-3 border-t border-gray-100 p-3 text-xs">
          {carregando && <p className="flex items-center gap-2 text-gray-500"><Loader2 className="h-3.5 w-3.5 animate-spin" />Calculando…</p>}
          {erro && <p className="rounded-lg bg-red-50 p-2 text-red-700">Não consegui calcular: {erro}</p>}
          {r && (<>
            <p className={cn("rounded-lg p-2", pesa ? "bg-emerald-50 text-emerald-900" : "bg-amber-50 text-amber-900")}>
              <b>{r.totalClientes < 20 ? "Poucos clientes para concluir." : pesa ? "Sim, a região pesa." : "Sem evidência forte de que a região pese."}</b>{" "}
              {r.totalClientes >= 20 && <>Seus {r.totalClientes} clientes no RJ não seguem a distribuição dos {r.totalCondos.toLocaleString("pt-BR")} condomínios da base (qui-quadrado {r.qui2.toFixed(1)}, {r.gl} graus de liberdade, p {r.p < 0.001 ? "< 0,001" : "= " + r.p.toFixed(3).replace(".", ",")}). </>}
              Média: <b>{r.penMedia.toFixed(1).replace(".", ",")}</b> clientes a cada 1.000 condomínios. Isso mostra onde você <i>atua e vende</i>; não prova sozinho que o município torna o prédio melhor cliente. O robô já usa o município como critério com o peso que os seus dados sustentam.
              {r.foraRJ > 0 && <> ({r.foraRJ} cliente(s) fora do RJ ficaram de fora.)</>}
            </p>
            <div className="overflow-x-auto"><table className="w-full min-w-[520px] text-left">
              <thead className="text-[10px] uppercase tracking-wide text-gray-500"><tr><th className="py-1">Município</th><th>Contratos</th><th>Fecharam</th><th>Receita</th><th>Condomínios na base</th><th>Clientes / 1.000</th><th>vs média</th></tr></thead>
              <tbody>{r.linhas.map((l) => (
                <tr key={l.municipio} className="border-t border-gray-100"><td className="py-1 font-semibold text-gray-800">{l.municipio}</td><td>{l.contratos}</td><td>{l.fecharam}</td><td>{brl(l.receita)}</td><td>{l.condos.toLocaleString("pt-BR")}</td><td>{l.pen.toFixed(1).replace(".", ",")}</td>
                  <td className={cn("font-semibold", l.vs >= 1.5 ? "text-green-700" : l.vs < 0.7 ? "text-red-700" : "text-gray-700")}>{l.vs.toFixed(1).replace(".", ",")}×</td></tr>
              ))}</tbody>
            </table></div>
            {r.potencial.length > 0 && (
              <div><p className="mb-1 font-bold text-gray-800">Muito prédio, pouco cliente seu</p>
                <p className="text-gray-600">{r.potencial.map((l) => `${l.municipio} (${l.condos.toLocaleString("pt-BR")} condomínios, ${l.clientes} cliente${l.clientes === 1 ? "" : "s"})`).join(" · ")}</p></div>
            )}
          </>)}
        </div>
      )}
    </div>
  );
}
