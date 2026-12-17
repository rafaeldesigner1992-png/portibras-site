import { supabase } from "@/lib/supabase";

// Preferências do usuário guardadas no cadastro (usuarios.preferencias): valem em qualquer aparelho.
// Sem a migração 20261218_usuarios_preferencias.sql o painel continua funcionando, só que salva neste navegador.
type Prefs = Record<string, unknown>;
const conhecidas: Prefs = {};   // o que já está no cadastro
let fila: Prefs = {};
let pronto = false;             // só envia depois que as preferências do cadastro foram carregadas
let timer: ReturnType<typeof setTimeout> | undefined;

export function registrarPreferenciasRemotas(p: Prefs | null | undefined) {
  Object.assign(conhecidas, p ?? {});
  pronto = true;
}
export function reiniciarPreferencias() { for (const k of Object.keys(conhecidas)) delete conhecidas[k]; fila = {}; pronto = false; }

export function salvarPreferencias(parcial: Prefs) {
  if (!pronto) return;
  for (const [k, v] of Object.entries(parcial)) if (conhecidas[k] !== v) fila[k] = v;
  if (!Object.keys(fila).length) return;
  clearTimeout(timer);
  timer = setTimeout(async () => {
    const lote = fila; fila = {};
    const { error } = await supabase.rpc("fn_salvar_minhas_preferencias", { p: lote });
    if (!error) Object.assign(conhecidas, lote);
  }, 800);
}
