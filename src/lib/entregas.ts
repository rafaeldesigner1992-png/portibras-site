// Entrega de materiais: tipos, links e preparo das fotos (reduz para caber no banco).
export interface Entrega {
  id: string;
  pedido_id: string | null;
  lote_id: string | null;
  cliente_nome: string;
  endereco: string;
  contato_nome: string | null;
  contato_tel: string | null;
  recomendacao: string | null;
  itens: string | null;
  data_agendada: string;
  hora_agendada: string | null;
  status: "agendada" | "entregue" | "cancelada";
  recebido_por: string | null;
  entregue_por: string | null;
  observacao_entrega: string | null;
  entregue_em: string | null;
  criado_em: string;
}
export interface Lote { id: string; token: string; titulo: string | null }

export const COLUNAS_ENTREGA = "id, pedido_id, lote_id, cliente_nome, endereco, contato_nome, contato_tel, recomendacao, itens, data_agendada, hora_agendada, status, recebido_por, entregue_por, observacao_entrega, entregue_em, criado_em";

export const linkEntrega = (token: string) => `${window.location.origin}/entrega/${token}`;

export const dataBR = (iso: string) => { const [y, m, d] = iso.slice(0, 10).split("-"); return `${d}/${m}/${y}`; };
export const horaBR = (h: string | null) => (h ? h.slice(0, 5) : "");
export const dataHoraBR = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Reduz a foto para no máximo 1280px (JPEG) — cabe no banco e carrega rápido no celular */
export function prepararFoto(arquivo: File, maxLado = 1280): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!arquivo.type.startsWith("image/")) return reject(new Error("Escolha uma imagem."));
    const url = URL.createObjectURL(arquivo);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, maxLado / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const ctx = c.getContext("2d");
      if (!ctx) { URL.revokeObjectURL(url); return reject(new Error("Navegador sem suporte a imagem.")); }
      ctx.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/jpeg", 0.72));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Não consegui abrir esta foto.")); };
    img.src = url;
  });
}
