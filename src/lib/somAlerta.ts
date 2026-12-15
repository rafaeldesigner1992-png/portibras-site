// Sons de alerta de mensagem recebida, gerados no próprio aparelho (sem arquivos de áudio).
// A escolha fica guardada neste aparelho/navegador, separada para a equipe e para o portal do cliente.
export type SomId = "cristal" | "gota" | "brisa" | "pulso" | "sino" | "desligado";
export type Alvo = "equipe" | "portal";

export const SONS: { id: Exclude<SomId, "desligado">; nome: string; descricao: string }[] = [
  { id: "cristal", nome: "Cristal", descricao: "Duas notas agudas e limpas" },
  { id: "gota", nome: "Gota", descricao: "Toque curto, como uma gota d'água" },
  { id: "brisa", nome: "Brisa", descricao: "Acorde suave, em sequência" },
  { id: "pulso", nome: "Pulso", descricao: "Dois bipes rápidos" },
  { id: "sino", nome: "Sino", descricao: "Sino com ressonância longa" },
];

const CHAVE: Record<Alvo, string> = { equipe: "portibras_som_equipe", portal: "portibras_som_portal" };
const PADRAO: Record<Alvo, SomId> = { equipe: "sino", portal: "cristal" };

export function somEscolhido(alvo: Alvo): SomId {
  try {
    const v = localStorage.getItem(CHAVE[alvo]) as SomId | null;
    if (v && (v === "desligado" || SONS.some((s) => s.id === v))) return v;
  } catch { /* sem armazenamento */ }
  return PADRAO[alvo];
}

export function salvarSom(alvo: Alvo, id: SomId) {
  try { localStorage.setItem(CHAVE[alvo], id); } catch { /* ignora */ }
}

let ctx: AudioContext | null = null;
function contexto(): AudioContext | null {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    if (!ctx) ctx = new AC();
    return ctx;
  } catch { return null; }
}

// Navegadores só liberam áudio depois de um toque/tecla do usuário: destrava no primeiro gesto.
if (typeof window !== "undefined") {
  const destravar = () => { const c = contexto(); if (c && c.state === "suspended") void c.resume(); };
  ["pointerdown", "keydown", "touchstart"].forEach((e) => window.addEventListener(e, destravar, { passive: true }));
}

function nota(c: AudioContext, freq: number, ini: number, dur: number, tipo: OscillatorType = "sine", vol = 0.22, fimFreq?: number) {
  const o = c.createOscillator(); const g = c.createGain();
  o.type = tipo; o.frequency.setValueAtTime(freq, ini);
  if (fimFreq) o.frequency.exponentialRampToValueAtTime(fimFreq, ini + dur);
  g.gain.setValueAtTime(0.0001, ini);
  g.gain.exponentialRampToValueAtTime(vol, ini + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, ini + dur);
  o.connect(g).connect(c.destination);
  o.start(ini); o.stop(ini + dur + 0.05);
}

export function tocarSom(id: SomId) {
  if (id === "desligado") return;
  const c = contexto();
  if (!c) return;
  const ir = () => {
    const t = c.currentTime + 0.02;
    switch (id) {
      case "cristal": nota(c, 1318.5, t, 0.35); nota(c, 2637, t, 0.2, "sine", 0.05); nota(c, 1760, t + 0.13, 0.5); nota(c, 3520, t + 0.13, 0.25, "sine", 0.05); break;
      case "gota": nota(c, 1100, t, 0.16, "sine", 0.28, 420); break;
      case "brisa": nota(c, 523.25, t, 0.45); nota(c, 659.25, t + 0.09, 0.45); nota(c, 783.99, t + 0.18, 0.6); break;
      case "pulso": nota(c, 740, t, 0.1, "triangle", 0.25); nota(c, 740, t + 0.16, 0.1, "triangle", 0.25); break;
      case "sino": nota(c, 880, t, 1.1, "sine", 0.24); nota(c, 880 * 2.76, t, 0.6, "sine", 0.07); nota(c, 880 * 5.4, t, 0.3, "sine", 0.03); break;
    }
  };
  if (c.state === "suspended") void c.resume().then(ir).catch(() => {}); else ir();
}

/** Toca o som que a pessoa escolheu para este lado (equipe ou portal). */
export function tocarAlerta(alvo: Alvo) { tocarSom(somEscolhido(alvo)); }
