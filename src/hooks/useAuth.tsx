import { createContext, useContext, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import type { Usuario, Perfil, Cargo } from "@/lib/supabase";

interface AuthContextType {
  usuario: Usuario | null;
  loading: boolean;
  login: (email: string, senha: string) => Promise<{ error: string | null }>;
  logout: () => Promise<void>;
  temAcesso: (modulo: string) => boolean;
}

const AuthContext = createContext<AuthContextType | null>(null);

const ACESSO_POR_PERFIL: Record<Perfil, string[]> = {
  // Admin: acesso total a todos os módulos
  admin: ["meritos", "dashboard", "crm", "hunter", "contratos", "orcamentos", "pessoas", "logistica", "financeiro", "organograma", "marketing", "portal"],
  // Vendedor: área comercial completa + dashboard; sem financeiro, pessoas ou organograma
  vendedor: ["meritos", "dashboard", "crm", "hunter", "contratos", "orcamentos"],
  // Técnico: logística (agenda de campo) + contratos/OS para saber o escopo do serviço
  tecnico: ["meritos", "logistica", "contratos"],
  // Financeiro: dashboard + módulo financeiro; sem dados comerciais ou RH
  financeiro: ["meritos", "dashboard", "financeiro"],
  // Logística/Operações: logística + dashboard operacional
  logistica: ["meritos", "dashboard", "logistica"],
};

function perfilOffline(): Usuario | null {
  try { const r = localStorage.getItem("portibras_perfil_offline"); return r ? (JSON.parse(r) as Usuario) : null; } catch { return null; }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Verificar sessão ativa
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) {
        buscarPerfil(session.user.id);
      } else if (typeof navigator !== "undefined" && !navigator.onLine && perfilOffline()) {
        // Sem internet: usa o perfil guardado neste aparelho (só libera a tela; os dados continuam protegidos no servidor)
        setUsuario(perfilOffline());
        setLoading(false);
      } else {
        setLoading(false);
      }
    }).catch(() => {
      const p = perfilOffline();
      if (p) setUsuario(p);
      setLoading(false);
    });

    // Ouvir mudanças de auth
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        buscarPerfil(session.user.id);
      } else {
        setUsuario(null);
        setLoading(false);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  async function buscarPerfil(userId: string) {
    try {
      const { data } = await supabase
        .from("usuarios")
        .select("*")
        .eq("id", userId)
        .single();

      if (data) {
        // Cargo: define quais módulos a pessoa vê. Sem cargo (ou tabela ainda não criada), vale o perfil antigo.
        let cargo: Cargo | null = null;
        if ((data as Usuario).cargo_acesso_id) {
          const { data: c } = await supabase.from("cargos_acesso").select("*").eq("id", (data as Usuario).cargo_acesso_id as string).maybeSingle();
          cargo = (c as Cargo | null) ?? null;
        }
        const completo = { ...(data as Usuario), cargo } as Usuario;
        try { localStorage.setItem("portibras_perfil_offline", JSON.stringify(completo)); } catch { /* sem espaço */ }
        setUsuario(completo);
      } else {
        // Tabela usuarios ainda não tem este usuário — cria entrada mínima
        const { data: { user } } = await supabase.auth.getUser();
        if (user) {
          const fallback: Usuario = {
            id: user.id,
            email: user.email ?? "",
            nome: user.email ?? "Usuário",
            perfil: "admin",
            ativo: true,
            criado_em: new Date().toISOString(),
          };
          // Tenta inserir na tabela (pode falhar se RLS bloquear, não é crítico)
          await supabase.from("usuarios").upsert(fallback).single();
          setUsuario(fallback);
        }
      }
    } catch {
      // Ignora erros de banco e deixa passar com sessão auth válida
    }
    // Sem rede o perfil não carrega: usa o último guardado neste aparelho
    setUsuario(u => u ?? perfilOffline());
    setLoading(false);
  }

  async function login(email: string, senha: string) {
    const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
    if (error) {
      return { error: "E-mail ou senha incorretos." };
    }
    return { error: null };
  }

  async function logout() {
    try { localStorage.removeItem("portibras_perfil_offline"); } catch { /* ok */ }
    await supabase.auth.signOut();
    setUsuario(null);
  }

  function temAcesso(modulo: string) {
    if (!usuario) return false;
    // Administradores (Rafael e Marília) enxergam tudo; os demais seguem o cargo, ou o perfil se não houver cargo
    if (usuario.perfil === "admin") return true;
    if (usuario.cargo && usuario.cargo.ativo) return usuario.cargo.modulos.includes(modulo);
    return ACESSO_POR_PERFIL[usuario.perfil]?.includes(modulo) ?? false;
  }

  return (
    <AuthContext.Provider value={{ usuario, loading, login, logout, temAcesso }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth deve ser usado dentro de AuthProvider");
  return ctx;
}
