import { createClient } from "@neondatabase/neon-js";

// Banco do portal (Neon), SEPARADO do sistema interno. As duas URLs são públicas por
// natureza: a proteção real está nas regras (RLS) do banco, testadas em neon-portal/.
const authUrlEnv = import.meta.env.VITE_PORTAL_AUTH_URL as string | undefined;
// O login passa pelo PRÓPRIO domínio do site (/neon-auth, repassado pela Vercel ao Neon). Assim o cookie de
// sessão é "do site" e não "de terceiros": o Safari/iPhone bloqueia cookies de terceiros e derrubava o login.
const local = typeof window !== "undefined" && ["localhost", "127.0.0.1"].includes(window.location.hostname);
const authUrl = authUrlEnv && typeof window !== "undefined" && !local ? `${window.location.origin}/neon-auth` : authUrlEnv;
const dataUrl = import.meta.env.VITE_PORTAL_DATA_API_URL as string | undefined;

export const portalConfigurado = Boolean(authUrl && dataUrl);

export const portal = portalConfigurado
  ? createClient({ auth: { url: authUrl! }, dataApi: { url: dataUrl! } })
  : null;
