import { useEffect, useRef } from "react";
import type { ClienteInt } from "@/lib/inteligencia";
import { espalhar } from "@/lib/geocodificar";

import { COR_ZONA, type Colorir } from "@/lib/zonas";
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

// Leaflet é carregado só quando o mapa aparece (fica fora do pacote principal), e os pontos são desenhados em canvas: leve no celular.
export default function MapaReal({ clientes, colorir, zonaSel }: { clientes: ClienteInt[]; colorir: Colorir; zonaSel: string | null }) {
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
        Lf.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 19, attribution: "© OpenStreetMap",
        }).addTo(m);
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
        mk.bindPopup(
          `<b>${esc(c.nome)}</b>${c.contrato ? ' <span style="color:#b45309">★ contrato</span>' : ""}<br>${esc(c.bairro || c.cidade)} · ${esc(c.zona)}<br>` +
          `${brl(c.receita)} · ${c.nServicos} serviço${c.nServicos === 1 ? "" : "s"}${c.geoEndereco ? `<br><small>${esc(c.geoEndereco)}${c.geoFonte === "cnpj" ? " (CNPJ)" : ""}</small>` : ""}${c.geoFonte === "bairro" ? "<br><i>posição aproximada (bairro)</i>" : ""}<br><a href="/painel/clientes?cliente=${encodeURIComponent(c.id)}" style="font-weight:600;text-decoration:underline">Abrir cadastro</a>`,
        );
        grupo.addLayer(mk);
      });
      grupo.addTo(m);
      camada.current = grupo;
      if (limites.length) m.fitBounds(Lf.latLngBounds(limites), { padding: [24, 24], maxZoom: 15 });
      setTimeout(() => m.invalidateSize(), 50);
    })();
    return () => { vivo = false; };
  }, [clientes, colorir, zonaSel]);

  useEffect(() => () => { (mapa.current as import("leaflet").Map | null)?.remove(); mapa.current = null; }, []);

  return <div ref={el} className="h-[420px] w-full rounded-xl border border-gray-200 sm:h-[520px]" style={{ zIndex: 0 }} />;
}
