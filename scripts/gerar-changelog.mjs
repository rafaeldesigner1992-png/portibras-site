// Gera src/lib/changelog.json a partir do histórico do git (mensagens com "vNNN"). Uso: node scripts/gerar-changelog.mjs
import { execSync } from "node:child_process";
import { writeFileSync, readFileSync, existsSync } from "node:fs";
const out = "src/lib/changelog.json";
const raw = execSync('git log --format=%H%x1f%cI%x1f%s', { encoding: "utf8" }).trim().split("\n");
const porNum = new Map();
for (const l of raw) {
  const [hash, data, msg] = l.split("\x1f");
  const m = msg.match(/(?:^|\s|;\s)v(\d{2,3})(?=\s*[:\-—]|\s*$|;)/i) ?? msg.match(/\bv(\d{2,3})\b/);
  if (!m) continue;
  const n = Number(m[1]);
  const titulo = msg.replace(/^v\d+\s*[:\-—]\s*/i, "").replace(/\s*;?\s*v\d+\s*$/i, "").trim();
  if (!porNum.has(n)) porNum.set(n, { numero: n, data: data.slice(0, 10), titulo, hash: hash.slice(0, 7) });
}
const lista = [...porNum.values()].sort((a, b) => b.numero - a.numero);
// mantém detalhes escritos à mão, se existirem
if (existsSync(out)) { const antigo = JSON.parse(readFileSync(out, "utf8")); const d = new Map(antigo.map(x => [x.numero, x.itens])); lista.forEach(x => { if (d.has(x.numero)) x.itens = d.get(x.numero); }); }
writeFileSync(out, JSON.stringify(lista, null, 1));
console.log(lista.length, "versões");
