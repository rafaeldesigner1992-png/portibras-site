import { createClient } from "@supabase/supabase-js";

// Banco SEPARADO do sistema interno. A chave "anon" é pública por natureza:
// a proteção real está nas regras (RLS) do banco, testadas em supabase-portal/.
const url = import.meta.env.VITE_PORTAL_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_PORTAL_SUPABASE_ANON_KEY as string | undefined;

export const portalConfigurado = Boolean(url && key);

export const supabasePortal = portalConfigurado
  ? createClient(url!, key!, {
      auth: {
        storageKey: "portibras-portal-auth", // não mistura sessão com o painel interno
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: "pkce",
      },
    })
  : null;
