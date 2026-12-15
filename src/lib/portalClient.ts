import { createClient } from "@neondatabase/neon-js";

// Banco do portal (Neon), SEPARADO do sistema interno. As duas URLs são públicas por
// natureza: a proteção real está nas regras (RLS) do banco, testadas em neon-portal/.
const authUrl = import.meta.env.VITE_PORTAL_AUTH_URL as string | undefined;
const dataUrl = import.meta.env.VITE_PORTAL_DATA_API_URL as string | undefined;

export const portalConfigurado = Boolean(authUrl && dataUrl);

export const portal = portalConfigurado
  ? createClient({ auth: { url: authUrl! }, dataApi: { url: dataUrl! } })
  : null;
