// Zonas da capital (RJ) e regiões de atuação. Tudo local e instantâneo: só texto, sem chamadas externas.
// Bairro → zona. Se o bairro não for reconhecido, tenta achar um bairro conhecido dentro do endereço.

export type Zona =
  | "Centro" | "Zona Sul" | "Zona Norte" | "Barra e Jacarepaguá" | "Zona Oeste"
  | "Niterói e São Gonçalo" | "Baixada Fluminense" | "Interior e Lagos (RJ)" | "Outros estados" | "Sem localização";

export const ZONAS_CAPITAL: Zona[] = ["Centro", "Zona Sul", "Zona Norte", "Barra e Jacarepaguá", "Zona Oeste"];
export const ZONAS_TODAS: Zona[] = [...ZONAS_CAPITAL, "Niterói e São Gonçalo", "Baixada Fluminense", "Interior e Lagos (RJ)", "Outros estados", "Sem localização"];

export const norm = (s: string | null | undefined) =>
  (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// Ordem importa: o primeiro que casar vence (ex.: "freguesia ilha" antes de "freguesia").
const BAIRROS: [RegExp, Zona][] = [
  // Ilha do Governador (Zona Norte) antes de qualquer "freguesia"
  [/\b(ilha do governador|cacuia|jardim carioca|jardim guanabara|ribeira|zumbi|portuguesa|taua|monero|cocota|bancarios|pitangueiras|galeao|praia da bandeira|freguesia ilha|freguesia i)\b/, "Zona Norte"],
  [/\b(barra de guaratiba|pedra de guaratiba|guaratiba)\b/, "Zona Oeste"],
  // Barra e Jacarepaguá
  [/\b(barra da tijuca|barra|itanhanga|joa|recreio|vargem|camorim|jacarepagua|jacarepaguá|frguesia|freguesia|taquara|pechincha|tanque|praca seca|valqueire|anil|curicica|cidade de deus|gardenia azul|rio das pedras|jardim oceanico|peninsula|alto da boa vista|sao conrado barra)\b/, "Barra e Jacarepaguá"],
  // Zona Sul
  [/\b(botafogo|flamengo|gloria|catete|laranjeiras|cosme velho|humaita|urca|copacabana|leme|ipanema|leblon|lagoa|gavea|jardim botanico|sao conrado|vidigal|rocinha|arpoador)\b/, "Zona Sul"],
  // Centro / zona central
  [/\b(centro|lapa|santa teresa|santa tereza|rio comprido|estacio|catumbi|cidade nova|santo cristo|gamboa|saude|caju|sao cristovao|vasco da gama|mangueira|benfica|praca onze|praca mauá|praca maua|porto maravilha)\b/, "Centro"],
  // Zona Oeste
  [/\b(campo grande|santa cruz|bangu|realengo|padre miguel|senador camara|sepetiba|guaratiba|paciencia|magalhaes bastos|vila militar|deodoro|sulacap|senador vasconcelos|inhoaiba|cosmos|santissimo|campo dos afonsos|gericino|barra de guaratiba|pedra de guaratiba|jardim sulacap|mallet|bento ribeiro marechal)\b/, "Zona Oeste"],
  // Zona Norte (grande Tijuca, Méier, Leopoldina, Penha, subúrbios)
  [/\b(tijuca|cidade universitaria|ilha do fundao|vila isabel|grajau|andarai|maracana|praca da bandeira|meier|engenho novo|cachambi|todos os santos|engenho de dentro|piedade|abolicao|pilares|encantado|del castilho|inhauma|higienopolis|bonsucesso|ramos|olaria|penha|bras de pina|vila da penha|vicente de carvalho|iraja|madureira|rocha|sampaio|lins|jacare|manguinhos|mare|cascadura|oswaldo cruz|campinho|quintino|turiacu|vaz lobo|rocha miranda|honorio gurgel|coelho neto|acari|pavuna|costa barros|anchieta|guadalupe|ricardo de albuquerque|parque anchieta|sao francisco xavier|maria da graca|agua santa|cavalcanti|engenheiro leal|colégio|colegio|vila kosmos|vista alegre|parada de lucas|vigario geral|cordovil|brás de pina|jardim america|riachuelo|complexo do alemao|tomas coelho|bento ribeiro|marechal hermes|oswaldo|irajá)\b/, "Zona Norte"],
];

const GRANDE_RIO_NIT = /\b(niteroi|sao goncalo|itaborai|marica|rio bonito|tangua)\b/;
const BAIXADA = /\b(nova iguacu|duque de caxias|belford roxo|sao joao de meriti|nilopolis|mesquita|queimados|japeri|seropedica|itaguai|paracambi|magé|mage|guapimirim|cachoeiras de macacu)\b/;
const INTERIOR_RJ = /\b(cabo frio|buzios|armacao dos buzios|arraial do cabo|sao pedro da aldeia|araruama|saquarema|iguaba|rio das ostras|macae|campos dos goytacazes|petropolis|teresopolis|nova friburgo|volta redonda|barra mansa|angra dos reis|paraty|resende|itatiaia|vassouras|valenca|tres rios|casimiro de abreu|sao pedro)\b/;

export type Local = { zona: Zona; cidade: string; bairro: string; reconhecido: boolean };

function zonaPorBairro(texto: string): Zona | null {
  const t = norm(texto);
  if (!t) return null;
  for (const [re, z] of BAIRROS) if (re.test(t)) return z;
  return null;
}

export function localizar(c: { bairro?: string | null; cidade?: string | null; uf?: string | null; endereco?: string | null }): Local {
  const cidadeN = norm(c.cidade);
  const uf = (c.uf ?? "").toUpperCase().trim();
  const cidade = (c.cidade ?? "").trim();
  const bairro = (c.bairro ?? "").trim();
  const capital = !cidadeN || cidadeN === "rio de janeiro" || cidadeN === "rio";
  if (uf && uf !== "RJ") return { zona: "Outros estados", cidade: cidade ? `${cidade}/${uf}` : uf, bairro, reconhecido: true };
  if (!capital) {
    if (GRANDE_RIO_NIT.test(cidadeN)) return { zona: "Niterói e São Gonçalo", cidade, bairro, reconhecido: true };
    if (BAIXADA.test(cidadeN)) return { zona: "Baixada Fluminense", cidade, bairro, reconhecido: true };
    if (INTERIOR_RJ.test(cidadeN)) return { zona: "Interior e Lagos (RJ)", cidade, bairro, reconhecido: true };
    return { zona: uf === "RJ" ? "Interior e Lagos (RJ)" : "Outros estados", cidade, bairro, reconhecido: true };
  }
  const z = zonaPorBairro(bairro) ?? zonaPorBairro(c.endereco ?? "");
  if (z) return { zona: z, cidade: "Rio de Janeiro", bairro, reconhecido: true };
  return { zona: "Sem localização", cidade: "Rio de Janeiro", bairro, reconhecido: false };
}

// Posição aproximada de cada zona no mapa esquemático (grade 12 x 8). Não é mapa real: é um mapa-resumo leve.
export const POSICAO_MAPA: Record<Zona, { x: number; y: number; w: number; h: number }> = {
  "Zona Oeste": { x: 0, y: 3, w: 4, h: 4 },
  "Barra e Jacarepaguá": { x: 4, y: 4, w: 3, h: 3 },
  "Zona Norte": { x: 5, y: 1, w: 4, h: 3 },
  "Centro": { x: 7, y: 4, w: 2, h: 2 },
  "Zona Sul": { x: 7, y: 6, w: 3, h: 2 },
  "Niterói e São Gonçalo": { x: 10, y: 2, w: 2, h: 3 },
  "Baixada Fluminense": { x: 3, y: 0, w: 4, h: 1 },
  "Interior e Lagos (RJ)": { x: 10, y: 5, w: 2, h: 2 },
  "Outros estados": { x: 0, y: 0, w: 3, h: 1 },
  "Sem localização": { x: 0, y: 7, w: 3, h: 1 },
};

export type Colorir = "zona" | "valor" | "contrato";
export const COR_ZONA: Record<string, string> = {
  "Centro": "#f59e0b", "Zona Sul": "#0ea5e9", "Zona Norte": "#ef4444", "Barra e Jacarepaguá": "#16a34a", "Zona Oeste": "#8b5cf6",
  "Niterói e São Gonçalo": "#ec4899", "Baixada Fluminense": "#14b8a6", "Interior e Lagos (RJ)": "#84cc16", "Outros estados": "#64748b", "Sem localização": "#94a3b8",
};

// Município e bairro "escopados": o mesmo rótulo vale para o cliente (inteligencia.ts), o candidato (radar.ts) e o banco (radar_ranking).
// "Centro" existe em toda cidade; fora da capital o bairro só vale junto com o município.
export function ehCapital(cidade?: string | null, uf?: string | null): boolean {
  const c = norm(cidade); const u = (uf ?? "").toUpperCase().trim();
  return (!c || c === "rio de janeiro" || c === "rio") && (!u || u === "RJ");
}
export function municipioRotulo(cidade?: string | null, uf?: string | null): string | null {
  const u = (uf ?? "").toUpperCase().trim() || "RJ";
  if (ehCapital(cidade, uf)) return "Rio de Janeiro/RJ";
  const c = (cidade ?? "").replace(/\/[A-Za-z]{2}$/, "").trim();
  return c ? `${c}/${u}` : null;
}
export function bairroRotulo(bairro?: string | null, cidade?: string | null, uf?: string | null): string | null {
  const b = (bairro ?? "").trim(); if (!b) return null;
  if (ehCapital(cidade, uf)) return b;
  const m = municipioRotulo(cidade, uf);
  return m ? `${b} · ${m.replace(/\/[A-Z]{2}$/, "")}` : b;
}
