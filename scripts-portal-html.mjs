// Gera dist/portal.html: mesma aplicação, mas com manifesto, ícones e título do Portal do Cliente já no HTML.
// Celulares leem o manifesto no momento de "instalar"; trocar via JavaScript depois chega tarde.
import { readFileSync, writeFileSync } from "node:fs";
let h = readFileSync("dist/index.html", "utf8");
const troca = (de, para) => { if (!h.includes(de)) throw new Error("trecho não encontrado: " + de); h = h.replace(de, para); };
troca('href="/manifest.webmanifest"', 'href="/portal.webmanifest"');
troca('href="/icons/apple-touch-icon.png"', 'href="/icons/portal-apple-touch-icon.png"');
troca('href="/icons/favicon-32.png"', 'href="/icons/portal-favicon-32.png"');
troca('content="PORTIBRAS" />', 'content="Portal PORTIBRAS" />');
h = h.replace(/<title>[\s\S]*?<\/title>/, "<title>Portal do Cliente · PORTIBRAS</title>");
h = h.replace(/<link rel="canonical"[^>]*>/, '<meta name="robots" content="noindex, nofollow" />');
writeFileSync("dist/portal.html", h);
console.log("dist/portal.html gerado");
