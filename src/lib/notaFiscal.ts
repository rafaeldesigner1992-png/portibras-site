// Lê uma nota fiscal (DANFE em PDF ou XML da NF-e) e devolve número, emitente, itens e duplicatas (boletos).
export type NotaItem = { codigo: string; descricao: string; quantidade: number; unitario: number; total: number };
export type Nota = { numero: string | null; emitente: string | null; total: number | null; itens: NotaItem[]; duplicatas: { vencimento: string; valor: number }[] };

const n = (t: string) => Number(String(t).replace(/\./g, "").replace(",", "."));
const dataIso = (br: string) => `${br.slice(6, 10)}-${br.slice(3, 5)}-${br.slice(0, 2)}`;

function lerXml(texto: string): Nota | null {
  const doc = new DOMParser().parseFromString(texto, "text/xml");
  const tag = (el: Element | Document, nome: string) => el.getElementsByTagName(nome)[0]?.textContent ?? "";
  const dets = Array.from(doc.getElementsByTagName("det"));
  if (!dets.length) return null;
  const itens = dets.map((d) => ({ codigo: tag(d, "cProd"), descricao: tag(d, "xProd"), quantidade: Number(tag(d, "qCom")) || 0, unitario: Number(tag(d, "vUnCom")) || 0, total: Number(tag(d, "vProd")) || 0 }));
  const duplicatas = Array.from(doc.getElementsByTagName("dup")).map((d) => ({ vencimento: tag(d, "dVenc"), valor: Number(tag(d, "vDup")) || 0 })).filter((d) => d.vencimento && d.valor > 0);
  const emit = doc.getElementsByTagName("emit")[0];
  const nNF = tag(doc, "nNF");
  return { numero: nNF ? nNF.replace(/^0+/, "") : null, emitente: emit ? tag(emit, "xNome") : null, total: Number(tag(doc, "vNF")) || itens.reduce((t, i) => t + i.total, 0), itens, duplicatas };
}

async function lerPdf(file: File): Promise<Nota | null> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const linhas: string[] = [];
  for (let p = 1; p <= Math.min(doc.numPages, 4); p++) {
    const c = await (await doc.getPage(p)).getTextContent();
    const grupos: { y: number; x: number; s: string }[][] = [];
    for (const it of c.items) {
      if (!("str" in it) || !it.str.trim()) continue;
      const y = it.transform[5], x = it.transform[4];
      const g = grupos.find((g) => Math.abs(g[0].y - y) < 2.5);
      if (g) g.push({ y, x, s: it.str }); else grupos.push([{ y, x, s: it.str }]);
    }
    grupos.sort((a, b) => b[0].y - a[0].y).forEach((g) => linhas.push(g.sort((a, b) => a.x - b.x).map((i) => i.s.trim()).join(" ").replace(/\s+/g, " ")));
  }
  const itens: NotaItem[] = [];
  const re = /^(\S+)\s+(.+?)\s+(\d{8})\s+\d{3,4}\s+\d{4}\s+[A-Za-z]{1,4}\s+([\d.]+,\d{2,4})\s+([\d.]+,\d{2,4})\s+([\d.]+,\d{2,4})\s+([\d.]+,\d{2,4})/;
  for (const l of linhas) { const m = l.match(re); if (m) itens.push({ codigo: m[1], descricao: m[2].trim(), quantidade: n(m[4]), unitario: n(m[5]), total: n(m[7]) }); }
  if (!itens.length) return null;
  const todo = linhas.join("\n");
  const duplicatas: { vencimento: string; valor: number }[] = [];
  const iv = linhas.findIndex((l) => /^Vencimento\s+\d{2}\/\d{2}\/\d{4}/.test(l));
  if (iv >= 0) {
    const datas = [...linhas[iv].matchAll(/(\d{2}\/\d{2}\/\d{4})/g)].map((m) => m[1]);
    const lv = linhas.slice(iv, iv + 3).find((l) => /^Valor\s+R\$/.test(l));
    const valores = lv ? [...lv.matchAll(/R\$\s*([\d.]+,\d{2})/g)].map((m) => n(m[1])) : [];
    if (datas.length && datas.length === valores.length) datas.forEach((d, i) => duplicatas.push({ vencimento: dataIso(d), valor: valores[i] }));
  }
  const num = todo.match(/N[º°o]\.?\s*(\d{3}\.\d{3}\.\d{3})/);
  const il = linhas.findIndex((l) => /VALOR TOTAL DA NOTA/i.test(l));
  let total: number | null = null;
  if (il >= 0) { const v = [...(linhas[il] + " " + (linhas[il + 1] ?? "")).matchAll(/([\d.]+,\d{2})/g)].pop(); if (v) total = n(v[1]); }
  const emit = linhas.find((l) => /LTDA|S\.A\.|EIRELI|\bEPP\b|\bME\b/.test(l) && !/DESTINAT|REMETENTE|TRANSPORT/i.test(l));
  return { numero: num ? num[1].replace(/\./g, "").replace(/^0+/, "") : null, emitente: emit ?? null, total: total ?? itens.reduce((t, i) => t + i.total, 0), itens, duplicatas };
}

export async function lerNota(file: File): Promise<Nota | null> {
  if (/\.xml$/i.test(file.name) || file.type.includes("xml")) return lerXml(await file.text());
  return lerPdf(file);
}
