// Pede ao servidor para enviar à equipe o e-mail de aviso da fila (não envia conteúdo; ver api/portal-alerta.ts).
export function avisarEquipe() {
  try { void fetch("/api/portal-alerta", { method: "POST", keepalive: true }).catch(() => {}); } catch { /* ignora */ }
}
