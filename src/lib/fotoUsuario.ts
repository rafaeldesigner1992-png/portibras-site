import { useSyncExternalStore } from "react";
import { supabase } from "@/lib/supabase";

// Foto do usuário do painel: miniatura 256x256 guardada no cadastro (usuarios.foto_url) e neste navegador.
const chave = (id: string) => `portibras_foto_${id}`;
const ouvintes = new Set<() => void>();
let versao = 0;
const avisar = () => { versao++; ouvintes.forEach(f => f()); };

export function lerFotoLocal(id: string | undefined): string | null {
  if (!id) return null;
  try { return localStorage.getItem(chave(id)); } catch { return null; }
}

/** Corta o centro em quadrado e reduz para 256px (JPEG) */
export function reduzirImagem(arquivo: File, lado = 256): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!arquivo.type.startsWith("image/")) return reject(new Error("Escolha um arquivo de imagem."));
    const url = URL.createObjectURL(arquivo);
    const img = new Image();
    img.onload = () => {
      const m = Math.min(img.width, img.height);
      const c = document.createElement("canvas");
      c.width = c.height = lado;
      const ctx = c.getContext("2d");
      if (!ctx) { URL.revokeObjectURL(url); return reject(new Error("Navegador sem suporte a imagem.")); }
      ctx.drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, lado, lado);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/jpeg", 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Não consegui abrir esta imagem.")); };
    img.src = url;
  });
}

export function useFotoUsuario(usuarioId: string | undefined, fotoDoCadastro?: string | null) {
  useSyncExternalStore(f => { ouvintes.add(f); return () => { ouvintes.delete(f); }; }, () => versao, () => 0);
  const foto = lerFotoLocal(usuarioId) ?? fotoDoCadastro ?? null;

  /** Salva a foto. Retorna se ficou gravada no cadastro (vale em qualquer aparelho) ou só neste navegador. */
  async function salvar(arquivo: File): Promise<{ ok: boolean; noCadastro: boolean; erro?: string }> {
    if (!usuarioId) return { ok: false, noCadastro: false, erro: "Usuário não identificado." };
    try {
      const dataUrl = await reduzirImagem(arquivo);
      try { localStorage.setItem(chave(usuarioId), dataUrl); } catch { /* sem armazenamento local */ }
      avisar();
      const { error } = await supabase.rpc("fn_salvar_minha_foto", { p_foto: dataUrl });
      return { ok: true, noCadastro: !error };
    } catch (e) {
      return { ok: false, noCadastro: false, erro: e instanceof Error ? e.message : "Falha ao salvar a foto." };
    }
  }

  async function remover() {
    if (!usuarioId) return;
    try { localStorage.removeItem(chave(usuarioId)); } catch { /* ignore */ }
    avisar();
    await supabase.rpc("fn_salvar_minha_foto", { p_foto: null });
  }

  return { foto, salvar, remover };
}
