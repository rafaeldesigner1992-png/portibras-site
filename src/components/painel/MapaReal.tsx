import { useEffect, useRef, useState } from "react";
import type { ClienteInt } from "@/lib/inteligencia";
import { espalhar } from "@/lib/geocodificar";

import { COR_ZONA, type Colorir } from "@/lib/zonas";
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

// Leaflet é carregado só quando o mapa aparece (fica fora do pacote principal), e os pontos são desenhados em canvas: leve no celular.
export default function MapaReal({ clientes, colorir, zonaSel, onAjustar }: { clientes: ClienteInt[]; colorir: Colorir; zonaSel: string | null; onAjustar?: (id: string, lat: number, lng: number) => Promise<void> }) {
  const [ajustando, setAjustando] = useState<{ id: string; nome: string } | null>(null);
  const ajustRef = useRef(ajustando); ajustRef.current = ajustando;
  const cbRef = useRef(onAjustar); cbRef.current = onAjustar;
  const el = useRef<HTMLDivElement>(null);
  const mapa = useRef<unknown>(null);
  const camada = useRef<unknown>(null);

  useEffect(() => {
    let vivo = true;
    (async () => {
      const [L] = await Promise.all([import("leaflet"), import("leaflet/dist/leaflet.css")]);
      if (!vivo || !el.current) return;
      const Lf = (L as unknown as { default?: typeof L }).default ?? L;
      if (!mapa.current) {
        const m = Lf.map(el.current, { preferCanvas: true, zoomControl: true, attributionControl: true }).setView([-22.95, -43.3], 11);
        const ruas = Lf.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(m);
        const sat = Lf.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19, attribution: "Imagens © Esri" });
        Lf.control.layers({ "Mapa de ruas": ruas, "Satélite": sat }, undefined, { position: "topright" }).addTo(m);
        m.on("click", (e: import("leaflet").LeafletMouseEvent) => {
          const a = ajustRef.current; if (!a) return;
          setAjustando(null);
          void cbRef.current?.(a.id, e.latlng.lat, e.latlng.lng);
        });
        mapa.current = m;
      }
      const m = mapa.current as import("leaflet").Map;
      if (camada.current) (camada.current as import("leaflet").LayerGroup).remove();
      const grupo = Lf.layerGroup();
      const pts = clientes.filter((c) => c.lat != null && c.lng != null && (!zonaSel || c.zona === zonaSel));
      const maxR = Math.max(1, ...pts.map((c) => c.receita));
      const limites: [number, number][] = [];
      // contratos por último, para ficarem por cima
      [...pts].sort((a, b) => Number(!!a.contrato) - Number(!!b.contrato)).forEach((c) => {
        const { lat, lng } = espalhar(c.id, c.lat as number, c.lng as number, c.geoFonte === "bairro");
        limites.push([lat, lng]);
        const raio = c.contrato ? 9 : 4 + 8 * Math.sqrt(c.receita / maxR);
        const cor = colorir === "zona" ? COR_ZONA[c.zona] ?? "#64748b" : colorir === "contrato" ? (c.contrato ? "#f59e0b" : "#94a3b8") : c.receita <= 0 ? "#cbd5e1" : c.receita > maxR * 0.5 ? "#166534" : c.receita > maxR * 0.15 ? "#22c55e" : "#86efac";
        const mk = Lf.circleMarker([lat, lng], { radius: raio, color: c.contrato ? "#78350f" : "#ffffff", weight: c.contrato ? 2.5 : 1, fillColor: cor, fillOpacity: c.contrato ? 0.95 : 0.75 });
        const rot: Record<string, string> = { numero: "porta exata", manual: "marcado por você", rua: "na rua (número não achado)", cep: "ponto do CEP", bairro: "aproximado (só o bairro)" };
        const box = document.createElement("div");
        box.innerHTML = `<b>${esc(c.nome)}</b>${c.contrato ? ' <span style="color:#b45309">★ contrato</span>' : ""}<br>${esc(c.bairro || c.cidade)} · ${esc(c.zona)}<br>` +
          `${brl(c.receita)} · ${c.nServicos} serviço${c.nServicos === 1 ? "" : "s"}` +
          `${c.geoEndereco ? `<br><small>${esc(c.geoEndereco)}</small>` : ""}<br><small>Precisão: <b>${rot[c.geoFonte ?? ""] ?? "—"}</b></small><br>` +
          `<a href="/painel/clientes?cliente=${encodeURIComponent(c.id)}" style="font-weight:600;text-decoration:underline">Abrir cadastro</a>`;
        if (cbRef.current) {
          const bt = document.createElement("button");
          bt.textContent = "Ajustar posição no mapa"; bt.style.cssText = "display:block;margin-top:6px;font-weight:600;text-decoration:underline;color:#166534;cursor:pointer;background:none;border:0;padding:0";
          bt.onclick = () => { mk.closePopup(); setAjustando({ id: c.id, nome: c.nome }); };
          box.appendChild(bt);
        }
        mk.bindPopup(box);
        grupo.addLayer(mk);
      });
      grupo.addTo(m);
      camada.current = grupo;
      if (limites.length) m.fitBounds(Lf.latLngBounds(limites), { padding: [24, 24], maxZoom: 15 });
      setTimeout(() => m.invalidateSize(), 50);
    })();
    return () => { vivo = false; };
  }, [clientes, colorir, zonaSel]);

  // cursor de mira no modo de ajuste (direto no elemento: mexer na className do contêiner apagaria as classes do Leaflet)
  useEffect(() => {
    const m = mapa.current as import("leaflet").Map | null;
    if (m) m.getContainer().style.cursor = ajustando ? "crosshair" : "";
  }, [ajustando]);

  useEffect(() => () => { (mapa.current as import("leaflet").Map | null)?.remove(); mapa.current = null; }, []);

  return (
    <div className="relative">
      {ajustando && (
        <div className="absolute inset-x-0 top-2 z-[1000] mx-auto flex w-fit max-w-[92%] items-center gap-2 rounded-xl bg-green-700 px-3 py-2 text-xs font-semibold text-white shadow-lg">
          <span className="truncate">Clique no local exato de {ajustando.nome}</span>
          <button onClick={() => setAjustando(null)} className="rounded bg-white/20 px-2 py-0.5">Cancelar</button>
        </div>
      )}
      <div ref={el} className="h-[420px] w-full rounded-xl border border-gray-200 sm:h-[520px]" style={{ zIndex: 0 }} />
    </div>
  );
}
