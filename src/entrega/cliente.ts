import { createClient } from "@supabase/supabase-js";

// Cliente SÓ para o link público de entrega. Propositalmente separado do cliente do sistema:
//  - não lê nem grava sessão (persistSession: false), então mesmo num navegador onde alguém está logado
//    no sistema, o link sempre fala como "anônimo" — sem nenhum acesso às telas ou dados internos;
//  - só chama as duas funções públicas de entrega (fn_entrega_link / fn_entrega_confirmar).
const URL_BANCO = "https://odmuutijqikhzlgzjnwv.supabase.co";
const CHAVE_PUBLICA =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9kbXV1dGlqcWlraHpsZ3pqbnd2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMzNTkzNTYsImV4cCI6MjEwODkzNTM1Nn0.grjNr7wSnvDEvnVT-dzbhezNHdYsDsBLJM-ijoZ4mTE";

export const entregaPublica = createClient(URL_BANCO, CHAVE_PUBLICA, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});
