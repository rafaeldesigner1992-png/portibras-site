import { useEffect, useMemo, useState } from "react";
import { Building2, DoorClosed, Factory, Loader2, MapPin, Ruler, Save, TriangleAlert, Repeat } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { nomeMaterial, type Item, type Servico } from "@/lib/campoOffline";
import { montarMapa, type Porta, type Ranking } from "@/lib/mapaCliente";

interface Ficha { fabricante_portas: string | null; qtd_blocos: number | null; medida_padrao: string | null; mapa_obs: string | null }
interface Aquis { nome: string; fabricante: string | null; material_chave: string | null; quantidade: number; pedido_id: string }

const dt = (d: string | null) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "—");
const SIT_COR: Record<string, string> = { Conforme: "bg-green-100 text-green-700", "Com ressalva": "bg-amber-100 text-amber-800", "Não conforme": "bg-red-100 text-red-700" };

function Barras({ dados, cor = "bg-[#1a6b2f]" }: { dados: Ranking[]; cor?: string }) {
  if (!dados.length) return <p className="text-xs text-gray-400">Sem dados ainda.</p>;
  const max = Math.max(...dados.map(d => d.n));
  return (
    <div className="space-y-1.5">
      {dados.map(d => (
        <div key={d.rotulo}>
          <div className="flex justify-between gap-2 text-[11px] text-gray-600"><span className="truncate">{d.rotulo}</span><span className="font-semibold">{d.n}</span></div>
          <div className="h-1.5 rounded-full bg-gray-100"><div className={`h-1.5 rounded-full ${cor}`} style={{ width: `${(d.n / max) * 100}%` }} /></div>
        </div>
      ))}
    </div>
  );
}

function Cartao({ titulo, icone: Icone, children }: { titulo: string; icone: typeof Building2; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-gray-100 bg-white p-3">
      <h4 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-gray-500"><Icone className="h-3.5 w-3.5" />{titulo}</h4>
      {children}
    </section>
  );
}

export function MapaCliente({ clienteId, clienteNome }: { clienteId: string; clienteNome: string }) {
  const [servicos, setServicos] = useState<Servico[] | null>(null);
  const [itens, setItens] = useState<Item[]>([]);
  const [pecas, setPecas] = useState<Aquis[]>([]);
  const [ficha, setFicha] = useState<Ficha>({ fabricante_portas: "", qtd_blocos: null, medida_padrao: "", mapa_obs: "" });
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState("");
  const [blocoAberto, setBlocoAberto] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    (async () => {
      const nome = clienteNome.replace(/[,()]/g, " ");
      const { data: ss } = await supabase.from("servicos_campo").select("id,tipo,data_servico,pedido_id,cliente_id,cliente_nome,status").or(`cliente_id.eq.${clienteId},cliente_nome.ilike.${nome}`);
      const lista = (ss ?? []) as unknown as Servico[];
      const ids = lista.map(s => s.id);
      const [it, fc, pd] = await Promise.all([
        ids.length ? supabase.from("servicos_campo_itens").select("*").in("servico_id", ids).order("ordem") : Promise.resolve({ data: [] }),
        supabase.from("clientes").select("fabricante_portas,qtd_blocos,medida_padrao,mapa_obs").eq("id", clienteId).maybeSingle(),
        supabase.from("logistica_pedidos").select("id").ilike("cliente_nome", nome),
      ]);
      const pedidoIds = Array.from(new Set([...(pd.data ?? []).map((p: { id: string }) => p.id), ...lista.map(s => (s as unknown as { pedido_id: string | null }).pedido_id).filter(Boolean) as string[]]));
      const aq = pedidoIds.length ? await supabase.from("logistica_aquisicoes").select("nome,fabricante,material_chave,quantidade,pedido_id").in("pedido_id", pedidoIds) : { data: [] };
      if (!vivo) return;
      setServicos(lista); setItens((it.data ?? []) as Item[]); setPecas((aq.data ?? []) as Aquis[]);
      if (fc.data) setFicha(fc.data as Ficha);
    })();
    return () => { vivo = false; };
  }, [clienteId, clienteNome]);

  const mapa = useMemo(() => (servicos ? montarMapa(servicos, itens) : null), [servicos, itens]);

  async function salvar() {
    setSalvando(true); setMsg("");
    const { error } = await supabase.from("clientes").update({
      fabricante_portas: ficha.fabricante_portas?.trim() || null, qtd_blocos: ficha.qtd_blocos || null,
      medida_padrao: ficha.medida_padrao?.trim() || null, mapa_obs: ficha.mapa_obs?.trim() || null,
    }).eq("id", clienteId);
    setMsg(error ? "Não salvou — rode antes o SQL 20270116_mapa_cliente.sql no Supabase." : "Ficha salva.");
    setSalvando(false);
  }

  if (!mapa) return <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-gray-300" /></div>;

  const blocosTotal = ficha.qtd_blocos || mapa.nBlocos;
  const medida = ficha.medida_padrao?.trim() || mapa.medidaPadrao?.texto || "—";
  // peças por fabricante (para medir durabilidade quando houver dados)
  const porFab = new Map<string, { n: number; mats: Set<string> }>();
  for (const a of pecas) {
    const f = (a.fabricante ?? "").trim() || "Não informado";
    const x = porFab.get(f) ?? { n: 0, mats: new Set<string>() };
    x.n += a.quantidade; x.mats.add(a.material_chave ? nomeMaterial(a.material_chave) : a.nome); porFab.set(f, x);
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        {[
          ["Blocos", String(blocosTotal || "—"), Building2], ["Portas mapeadas", String(mapa.nPortas || "—"), DoorClosed],
          ["Medida mais comum", medida, Ruler], ["Última visita", dt(mapa.ultimaVisita), MapPin],
        ].map(([l, v, I]) => {
          const Ic = I as typeof Building2;
          return <div key={l as string} className="rounded-xl border border-gray-100 bg-white p-3"><p className="flex items-center gap-1 text-[10px] font-semibold uppercase text-gray-400"><Ic className="h-3 w-3" />{l as string}</p><p className="mt-0.5 text-sm font-bold text-gray-800">{v as string}</p></div>;
        })}
      </div>

      <Cartao titulo="Ficha da construção" icone={Factory}>
        <div className="grid grid-cols-2 gap-2">
          <label className="col-span-2 text-[10px] text-gray-400">Fabricante das portas (de quando o prédio foi construído)
            <input className="input-field mt-1 text-sm" placeholder="Ex.: Stam, Rhodes…" value={ficha.fabricante_portas ?? ""} onChange={e => setFicha(f => ({ ...f, fabricante_portas: e.target.value }))} /></label>
          <label className="text-[10px] text-gray-400">Nº de blocos (se ainda não vistoriado)
            <input className="input-field mt-1 text-sm" type="number" min="1" value={ficha.qtd_blocos ?? ""} onChange={e => setFicha(f => ({ ...f, qtd_blocos: e.target.value ? Number(e.target.value) : null }))} /></label>
          <label className="text-[10px] text-gray-400">Medida padrão (opcional)
            <input className="input-field mt-1 text-sm" placeholder={mapa.medidaPadrao?.texto ?? "0,90 × 2,10 m"} value={ficha.medida_padrao ?? ""} onChange={e => setFicha(f => ({ ...f, medida_padrao: e.target.value }))} /></label>
          <label className="col-span-2 text-[10px] text-gray-400">Observações
            <textarea className="input-field mt-1 text-sm" rows={2} value={ficha.mapa_obs ?? ""} onChange={e => setFicha(f => ({ ...f, mapa_obs: e.target.value }))} /></label>
        </div>
        <div className="mt-2 flex items-center gap-2">
          <button onClick={salvar} disabled={salvando} className="flex items-center gap-1.5 rounded-lg bg-[#1a6b2f] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">
            {salvando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}Salvar ficha</button>
          {msg && <span className="text-[11px] text-gray-500">{msg}</span>}
        </div>
        {mapa.medidaPadrao && <p className="mt-2 text-[11px] text-gray-400">Medida mais frequente nas vistorias: {mapa.medidaPadrao.texto} ({mapa.medidaPadrao.qtd} de {mapa.medidaPadrao.total} portas medidas){mapa.corPadrao ? ` · cor mais comum: ${mapa.corPadrao.texto}` : ""}.</p>}
      </Cartao>

      {mapa.nPortas === 0 ? (
        <p className="rounded-xl bg-gray-50 px-3 py-6 text-center text-sm text-gray-400">Nenhuma porta registrada ainda. O quadro se monta sozinho a cada vistoria ou serviço feito no app de campo.</p>
      ) : (
        <>
          <Cartao titulo="Quadro de portas" icone={DoorClosed}>
            <div className="space-y-1.5">
              {mapa.blocos.map(b => (
                <div key={b.nome} className="rounded-lg border border-gray-100">
                  <button onClick={() => setBlocoAberto(blocoAberto === b.nome ? null : b.nome)} className="flex w-full items-center justify-between px-3 py-2 text-left">
                    <span className="text-sm font-semibold text-gray-800">{b.nome}</span>
                    <span className="text-[11px] text-gray-500">{b.nPortas} portas{b.ocorrencias ? ` · ${b.ocorrencias} peças trocadas/condenadas` : ""}</span>
                  </button>
                  {blocoAberto === b.nome && (
                    <div className="divide-y divide-gray-50 border-t border-gray-100">
                      {b.portas.map((p: Porta) => (
                        <div key={p.chave} className="px-3 py-2 text-xs">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-gray-700">{p.andar}</span>
                            {p.tipo !== "—" && <span className="text-gray-500">{p.tipo}</span>}
                            {p.folhas !== "—" && <span className="text-gray-400">· {p.folhas}</span>}
                            {p.qtd > 1 && <span className="rounded bg-gray-100 px-1.5 text-gray-600">{p.qtd} portas</span>}
                            {p.situacao && <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${SIT_COR[p.situacao] ?? ""}`}>{p.situacao}</span>}
                          </div>
                          <p className="mt-0.5 text-[11px] text-gray-400">{p.largura && p.altura ? `${p.largura.toFixed(2).replace(".", ",")} × ${p.altura.toFixed(2).replace(".", ",")} m · ` : ""}{p.visitas} visita(s) · última {dt(p.ultimaVisita)}</p>
                          {[...p.trocas, ...p.condenacoes].length > 0 && (
                            <p className="mt-0.5 text-[11px] text-gray-600">
                              {p.trocas.length > 0 && <>Trocado: {p.trocas.map(e => `${e.qtd}× ${e.material} (${dt(e.data)})`).join(", ")}. </>}
                              {p.condenacoes.length > 0 && <span className="text-red-600">Condenado: {p.condenacoes.map(e => `${e.qtd}× ${e.material} (${dt(e.data)})`).join(", ")}.</span>}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </Cartao>

          <Cartao titulo="Onde foram as trocas" icone={MapPin}>
            {mapa.trocasPorVisita.length === 0 ? <p className="text-xs text-gray-400">Nenhuma troca ou condenação registrada.</p> : (
              <div className="space-y-2">
                {mapa.trocasPorVisita.map(v => (
                  <div key={v.servicoId}>
                    <p className="text-[11px] font-bold text-gray-700">{dt(v.data)} · {v.origem === "vistoria" ? "Vistoria (condenado)" : "Serviço (trocado)"}</p>
                    <ul className="ml-3 list-disc text-[11px] text-gray-600">{v.eventos.map((e, i) => <li key={i}>{e.qtd}× {e.material} — {e.local}</li>)}</ul>
                  </div>
                ))}
              </div>
            )}
          </Cartao>

          <Cartao titulo="Principais problemas" icone={TriangleAlert}>
            <div className="space-y-3">
              <div><p className="mb-1 text-[11px] font-semibold text-gray-500">Peças que mais dão problema</p><Barras dados={mapa.materiais} cor="bg-red-400" /></div>
              <div><p className="mb-1 text-[11px] font-semibold text-gray-500">Locais com mais ocorrências</p><Barras dados={mapa.locais} cor="bg-amber-500" /></div>
              <div><p className="mb-1 text-[11px] font-semibold text-gray-500">Andares / colunas críticos</p><Barras dados={mapa.andares} cor="bg-orange-400" /></div>
              {mapa.motivos.length > 0 && <div><p className="mb-1 text-[11px] font-semibold text-gray-500">Motivos de falha mais citados</p><Barras dados={mapa.motivos} cor="bg-indigo-400" /></div>}
            </div>
          </Cartao>

          <Cartao titulo="Reincidência (mesma peça trocada de novo)" icone={Repeat}>
            {mapa.reincidencias.length === 0 ? <p className="text-xs text-gray-400">Nenhuma peça foi trocada mais de uma vez na mesma porta.</p> : (
              <ul className="space-y-1 text-[11px] text-gray-600">
                {mapa.reincidencias.map((r, i) => <li key={i}><b>{r.material}</b> — {r.local}: {r.datas.length}× ({r.datas.map(dt).join(", ")}){r.intervaloMeses ? ` · dura em média ${r.intervaloMeses.toFixed(1).replace(".", ",")} meses` : ""}</li>)}
              </ul>
            )}
          </Cartao>
        </>
      )}

      <Cartao titulo="Fabricante das peças usadas" icone={Factory}>
        {porFab.size === 0 ? <p className="text-xs text-gray-400">Nenhuma peça comprada para este cliente nos pedidos ainda. Informe o fabricante em Pedido → Aquisição.</p> : (
          <ul className="space-y-1 text-[11px] text-gray-600">
            {Array.from(porFab).sort((a, b) => b[1].n - a[1].n).map(([f, x]) => <li key={f}><b>{f}</b> — {x.n} un · {Array.from(x.mats).join(", ")}</li>)}
          </ul>
        )}
        <p className="mt-2 text-[10px] text-gray-400">A durabilidade por marca é calculada a partir da reincidência acima cruzada com o fabricante informado no pedido; fica confiável conforme os dados se acumulam.</p>
      </Cartao>
    </div>
  );
}
