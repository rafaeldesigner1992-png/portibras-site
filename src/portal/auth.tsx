import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { portalConfigurado, supabasePortal } from "@/lib/supabasePortal";

export type Vinculo = { id: string; cnpj: string; status: "pendente" | "aprovado" | "recusado" | "revogado" };

type Ctx = {
  configurado: boolean;
  carregando: boolean;
  session: Session | null;
  vinculos: Vinculo[];
  aprovados: Vinculo[];
  recarregar: () => Promise<void>;
  entrarGoogle: () => Promise<string | null>;
  entrarEmail: (email: string) => Promise<string | null>;
  sair: () => Promise<void>;
  solicitarVinculo: (cnpj: string, telefone?: string) => Promise<{ status?: string; erro?: string }>;
};

const AuthCtx = createContext<Ctx | null>(null);

export function AuthPortalProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [carregando, setCarregando] = useState(portalConfigurado);
  const [vinculos, setVinculos] = useState<Vinculo[]>([]);

  const carregarVinculos = useCallback(async () => {
    if (!supabasePortal) return;
    const { data } = await supabasePortal.from("vinculos").select("id,cnpj,status");
    setVinculos((data as Vinculo[]) ?? []);
  }, []);

  useEffect(() => {
    if (!supabasePortal) return;
    supabasePortal.auth.getSession().then(({ data }) => {
      setSession(data.session);
      if (data.session) carregarVinculos().finally(() => setCarregando(false));
      else setCarregando(false);
    });
    const { data: sub } = supabasePortal.auth.onAuthStateChange((_e, s) => {
      setSession(s);
      if (s) setTimeout(carregarVinculos, 0);
      else setVinculos([]);
    });
    return () => sub.subscription.unsubscribe();
  }, [carregarVinculos]);

  const destino = () => `${window.location.origin}/portal`;

  const valor: Ctx = {
    configurado: portalConfigurado,
    carregando,
    session,
    vinculos,
    aprovados: vinculos.filter(v => v.status === "aprovado"),
    recarregar: carregarVinculos,
    async entrarGoogle() {
      const { error } = await supabasePortal!.auth.signInWithOAuth({ provider: "google", options: { redirectTo: destino() } });
      return error ? "Não foi possível entrar com o Google. Tente novamente." : null;
    },
    async entrarEmail(email) {
      const { error } = await supabasePortal!.auth.signInWithOtp({
        email: email.trim().toLowerCase(),
        options: { emailRedirectTo: destino(), shouldCreateUser: true },
      });
      return error ? "Não foi possível enviar o link. Confira o e-mail e tente de novo." : null;
    },
    async sair() { await supabasePortal?.auth.signOut(); },
    async solicitarVinculo(cnpj, telefone) {
      const { data, error } = await supabasePortal!.rpc("solicitar_vinculo", { p_cnpj: cnpj, p_telefone: telefone ?? null });
      if (error) return { erro: error.message.includes("muitas tentativas") ? "Muitas tentativas. Aguarde 1 hora e tente de novo." : "Não foi possível enviar o pedido." };
      if (data === "invalido") return { erro: "CNPJ inválido. Confira os números." };
      await carregarVinculos();
      return { status: String(data) };
    },
  };

  return <AuthCtx.Provider value={valor}>{children}</AuthCtx.Provider>;
}

export function useAuthPortal() {
  const c = useContext(AuthCtx);
  if (!c) throw new Error("useAuthPortal fora do provider");
  return c;
}
