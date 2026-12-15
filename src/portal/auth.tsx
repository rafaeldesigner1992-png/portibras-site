import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { portalConfigurado, portal } from "@/lib/portalClient";
import { avisarEquipe } from "./alerta";

export type Sessao = { user: { id: string; email: string } };

export type Vinculo = { id: string; cnpj: string; status: "pendente" | "aprovado" | "recusado" | "revogado" };

type Ctx = {
  configurado: boolean;
  carregando: boolean;
  session: Sessao | null;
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
  const [session, setSession] = useState<Sessao | null>(null);
  const [carregando, setCarregando] = useState(portalConfigurado);
  const [vinculos, setVinculos] = useState<Vinculo[]>([]);

  const carregarVinculos = useCallback(async () => {
    if (!portal) return;
    const { data } = await portal.from("vinculos").select("id,cnpj,status");
    setVinculos((data as Vinculo[]) ?? []);
  }, []);

  const lerSessao = useCallback(async () => {
    if (!portal) return;
    try {
      // não deixa a tela presa se a rede falhar
      const { data } = await Promise.race([
        portal.auth.getSession(),
        new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), 8000)),
      ]);
      const u = data?.user;
      if (u?.id) {
        setSession({ user: { id: u.id, email: u.email ?? "" } });
        await carregarVinculos();
      } else {
        setSession(null);
        setVinculos([]);
      }
    } catch {
      setSession(null);
    } finally {
      setCarregando(false);
    }
  }, [carregarVinculos]);

  useEffect(() => { lerSessao(); }, [lerSessao]);

  const destino = () => `${window.location.origin}/portal`;

  const valor: Ctx = {
    configurado: portalConfigurado,
    carregando,
    session,
    vinculos,
    aprovados: vinculos.filter(v => v.status === "aprovado"),
    recarregar: carregarVinculos,
    async entrarGoogle() {
      const { error } = await portal!.auth.signIn.social({ provider: "google", callbackURL: destino() });
      return error ? "Não foi possível entrar com o Google. Tente novamente." : null;
    },
    async entrarEmail(email) {
      const { error } = await portal!.auth.signIn.magicLink({
        email: email.trim().toLowerCase(),
        callbackURL: destino(),
      });
      return error ? "Não foi possível enviar o link. Confira o e-mail e tente de novo." : null;
    },
    async sair() {
      await portal?.auth.signOut();
      setSession(null);
      setVinculos([]);
    },
    async solicitarVinculo(cnpj, telefone) {
      const { data, error } = await portal!.rpc("solicitar_vinculo", { p_cnpj: cnpj, p_telefone: telefone ?? null });
      if (error) return { erro: String(error.message).includes("muitas tentativas") ? "Muitas tentativas. Aguarde 1 hora e tente de novo." : "Não foi possível enviar o pedido." };
      if (data === "invalido") return { erro: "CNPJ inválido. Confira os números." };
      if (String(data) === "pendente") avisarEquipe();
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
