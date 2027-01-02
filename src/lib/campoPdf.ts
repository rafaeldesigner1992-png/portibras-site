// PDF do Serviço de Campo. Funciona offline: usa as fotos guardadas no aparelho.
// Serviço  → D.T.E. – Documento Técnico de Execução (modelo DTE da PORTIBRAS)
// Vistoria → Relatório técnico / DTS (modelo Relatório técnico da PORTIBRAS)
// Tudo aqui é determinístico: só imprime o que foi registrado no formulário, sem texto gerado por IA e sem arredondar medidas.
import type { jsPDF } from "jspdf";   // bibliotecas pesadas (jsPDF, tabelas, selos, bandeira) só carregam quando o PDF é gerado
import { lerFotoLocal, listarItensLocais, nomeMaterial, resumoCondenacoes, urlFoto, ITENS_NORMA, FOTOS_EXTRAS, normaIncompleta, type Item, type Servico, type TipoFoto } from "@/lib/campoOffline";

export const GARANTIA_MESES = 6;   // garantia padrão do DTE (decisão do dono em 02/01/2027); para mudar, altere aqui
// soma meses a uma data ISO (AAAA-MM-DD), mantendo o dia (ou o último dia do mês, se não existir)
const somarMeses = (iso: string, n: number) => { const [y, m, d] = iso.slice(0, 10).split("-").map(Number); const t = new Date(y, m - 1 + n, 1); const ult = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate(); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(Math.min(d, ult)).padStart(2, "0")}`; };
export const NORMA = "NBR 11.742/26";   // texto do modelo; para mudar o ano da norma em todos os relatórios, altere aqui
const NAVY: [number, number, number] = [31, 56, 100];
const AZUL: [number, number, number] = [46, 90, 156];
const AZUL_CLARO: [number, number, number] = [234, 242, 250];
const VERM: [number, number, number] = [192, 57, 43];
// Paleta do relatório técnico (DTS): #0B1D17 #0F3D36 #0F6B5B #1CA88A #7FE0C7 #CFF5EA
const P0: [number, number, number] = [11, 29, 23];
const P1: [number, number, number] = [15, 61, 54];
const P2: [number, number, number] = [15, 107, 91];
const P3: [number, number, number] = [28, 168, 138];
const P4: [number, number, number] = [127, 224, 199];
const P5: [number, number, number] = [207, 245, 234];
const VERDE = P2;
const VERDE_ESC = P1;
const VERDE_CLARO: [number, number, number] = [240, 252, 248];
const CINZA: [number, number, number] = [110, 110, 110];

export interface OpcoesPdf { cnpj?: string | null }

const blobParaDataUrl = (b: Blob) =>
  new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(b); });

// Reduz a foto para caber bem no PDF (o original continua intacto no armazenamento de fotos)
async function reduzir(url: string, max = 900): Promise<string> {
  try {
    const im = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("img")); i.src = url; });
    const esc = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight));
    if (esc >= 1) return url;
    const c = document.createElement("canvas"); c.width = Math.round(im.naturalWidth * esc); c.height = Math.round(im.naturalHeight * esc);
    c.getContext("2d")!.drawImage(im, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.8);
  } catch { return url; }
}

async function foto(item: Item, tipo: TipoFoto): Promise<string | null> {
  try {
    const local = await lerFotoLocal(item.id, tipo);
    if (local) return await reduzir(await blobParaDataUrl(local));
    const campo = tipo === "antes" ? item.foto_antes : tipo === "depois" ? item.foto_depois : tipo === "inviabilidade" ? item.foto_inviabilidade : item.fotos_extra?.[tipo] ?? null;
    const url = await urlFoto(campo);
    if (!url) return null;
    const r = await fetch(url);
    return r.ok ? await reduzir(await blobParaDataUrl(await r.blob())) : null;
  } catch { return null; }
}

const dimensoes = (url: string) => new Promise<{ w: number; h: number }>(res => { const im = new Image(); im.onload = () => res({ w: im.naturalWidth || 4, h: im.naturalHeight || 3 }); im.onerror = () => res({ w: 4, h: 3 }); im.src = url; });

async function logo(): Promise<string | null> {
  try { const r = await fetch("/logo-portibras.png"); return r.ok ? await blobParaDataUrl(await r.blob()) : null; } catch { return null; }
}

export const fmtData = (iso: string) => { const [y, m, d] = iso.slice(0, 10).split("-"); return `${d}/${m}/${y}`; };
export const registroServico = (s: Pick<Servico, "id">) => s.id.replace(/-/g, "").slice(0, 8);
export const nomeArquivoRelatorio = (s: Pick<Servico, "id" | "tipo" | "cliente_nome" | "data_servico">) =>
  `${s.tipo === "vistoria" ? `DTS_${registroServico(s)}` : "DTE"}_${s.cliente_nome}_${fmtData(s.data_servico).replace(/\//g, "-")}.pdf`.replace(/[^\p{L}\p{N} ._-]/gu, "");

const med = (n: number | null | undefined) => (n == null ? null : `${n.toFixed(3).replace(".", ",")}m`);
const listaMat = (q: Record<string, number> | null | undefined) => Object.entries(q ?? {}).filter(([, v]) => v > 0).map(([k, v]) => `${nomeMaterial(k)}: ${v} un`);
// "Tipo" da porta = Interno/Externo/Única/Extra/Acesso (campo "Informativo da porta"); "Folhas" = Única/Dupla/...
const tipoPorta = (it: Item) => (it.informativo_porta ?? "").trim() || (it.tipo_referencia ?? "").trim();
const local = (it: Item) => [it.bloco_ala, it.andar_coluna, tipoPorta(it)].map(v => (v ?? "").trim()).filter(Boolean).join(" - ");
const temManut = (it: Item) => (it.condenados?.manutencao ?? 0) > 0;
const temCond = (it: Item) => Object.entries(it.condenados ?? {}).some(([k, v]) => v > 0 && k !== "manutencao");
const dimTxt = (it: Item) => [med(it.medida_largura) && `${med(it.medida_largura)} (L)`, med(it.medida_altura) && `${med(it.medida_altura)} (A)`, med(it.medida_espessura) && `${med(it.medida_espessura)} (E)`].filter(Boolean).join(" x ");
const trocaEstrutura = (it: Item) => (it.condenados?.porta_corta_fogo ?? 0) > 0 || (it.condenados?.contramarco ?? 0) > 0;
// linhas "• Material (qtd un) – Medidas/Cor" de uma porta: mesmo texto do DTS
const linhasCondenados = (it: Item): string[] => Object.entries(it.condenados ?? {}).filter(([k, q]) => q > 0 && k !== "manutencao").map(([k, q]) => {
  let t = `• ${nomeMaterial(k)} (${q} un)`;
  if ((k === "porta_corta_fogo" || k === "contramarco") && dimTxt(it)) t += ` – Medidas: ${dimTxt(it)}`;
  if (k === "pintura_de_porta" && it.cor) t += ` – Cor: ${it.cor}`;
  return t;
});
const condTotal = (it: Item) => !it.execucao_possivel && (it.motivo_inviabilidade ?? "").toLowerCase().startsWith("condenação total");

type Y = { lastAutoTable: { finalY: number } };
const fimTab = (doc: jsPDF) => (doc as unknown as Y).lastAutoTable.finalY;

export async function gerarPdfServico(servico: Servico, itensEntrada?: Item[], opcoes: OpcoesPdf = {}): Promise<Blob> {
  const [{ jsPDF }, { default: autoTable }, { default: qrcode }, { BANDEIRA_BR }, { LOGO_CREA, LOGO_CREA_PROP }, { SELO_ISO, SELO_ROTARY }] = await Promise.all([
    import("jspdf"), import("jspdf-autotable"), import("qrcode-generator"), import("@/lib/campoBandeiras"), import("@/lib/campoCrea"), import("@/lib/campoSelosMocelin"),
  ]);
  const itens = itensEntrada ?? (await listarItensLocais(servico.id));
  const vistoria = servico.tipo === "vistoria";
  let blocoTrocasFinal: (() => void) | null = null;
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
  const M = 20, LARG = W - 2 * M;
  const registro = registroServico(servico);
  const lg = await logo();
  let lgDim = { w: 4, h: 1.3 };
  if (lg) lgDim = await dimensoes(lg);
  let y = 0;

  const novaPagina = () => { doc.addPage(); y = 18; };
  const garantir = (h: number) => { if (y + h > H - 18) novaPagina(); };
  const desenharLogo = (x: number, yy: number, wMax: number, hMax: number, alinhar: "l" | "r" = "l") => {
    if (!lg) return;
    const esc = Math.min(wMax / lgDim.w, hMax / lgDim.h); const w = lgDim.w * esc, h = lgDim.h * esc;
    try { doc.addImage(lg, "PNG", alinhar === "r" ? x - w : x, yy, w, h, undefined, "FAST"); } catch { /* sem logo */ }
  };
  const rodape = () => {
    const n = doc.getNumberOfPages();
    for (let p = 1; p <= n; p++) {
      doc.setPage(p); doc.setFont("helvetica", "normal"); doc.setFontSize(7.5); doc.setTextColor(...CINZA);
      doc.text("PORTIBRAS SISTEMAS CONTRA INCÊNDIO LTDA · CNPJ: 63.823.452/0001-93 · vendas@portibras.com.br", M, H - 9);
      doc.text(`${vistoria ? "DTS" : "DTE"} ${registro} · Página ${p} de ${n}`, W - M, H - 9, { align: "right" });
    }
  };
  // escreve "Rótulo: valor" com rótulo em negrito; devolve o novo y
  const rot = (x: number, yy: number, w: number, r: string, v: string, corV?: [number, number, number], corR: [number, number, number] = NAVY, tam = 8.5): number => {
    doc.setFontSize(tam); doc.setFont("helvetica", "bold"); doc.setTextColor(...corR);
    const rw = doc.getTextWidth(r + " ");
    doc.text(r, x, yy);
    doc.setFont("helvetica", "normal"); doc.setTextColor(...(corV ?? [20, 20, 20]));
    const linhas = doc.splitTextToSize(v || "", Math.max(10, w - rw));
    if (!v) return yy + 4.2;
    doc.text(linhas[0] ?? "", x + rw, yy);
    let k = yy;
    const resto = linhas.length > 1 ? (doc.splitTextToSize(linhas.slice(1).join(" "), w) as string[]) : [];
    for (const l of resto) { k += 4; doc.text(l, x, k); }
    return k + 4.2;
  };
  const alturaRot = (w: number, r: string, v: string, tam = 8.5): number => {
    doc.setFontSize(tam); doc.setFont("helvetica", "bold"); const rw = doc.getTextWidth(r + " ");
    if (!v) return 4.2;
    doc.setFont("helvetica", "normal");
    const linhas = doc.splitTextToSize(v, Math.max(10, w - rw));
    const resto = linhas.length > 1 ? (doc.splitTextToSize(linhas.slice(1).join(" "), w) as string[]) : [];
    return 4.2 + resto.length * 4;
  };
  const barra = (titulo: string, cor = NAVY) => {
    garantir(14);
    doc.setFillColor(...cor); doc.rect(M, y, LARG, 6.5, "F");
    doc.setTextColor(255); doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.text(titulo, M + 1.5, y + 4.6);
    y += 6.5;
  };
  const imagemNaCelula = async (img: string | null, x: number, yy: number, w: number, h: number, redondo = false) => {
    if (redondo) { doc.setFillColor(...VERDE_CLARO); doc.setDrawColor(...P4); doc.setLineWidth(0.3); doc.roundedRect(x, yy, w, h, 2, 2, "FD"); }
    else { doc.setDrawColor(150); doc.setLineWidth(0.2); doc.rect(x, yy, w, h); }
    if (!img) { doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(150); doc.text("sem foto", x + w / 2, yy + h / 2, { align: "center" }); return; }
    const { w: iw, h: ih } = await dimensoes(img);
    const esc = Math.min((w - 2) / iw, (h - 2) / ih); const dw = iw * esc, dh = ih * esc;
    try { doc.addImage(img, "JPEG", x + (w - dw) / 2, yy + (h - dh) / 2, dw, dh, undefined, "FAST"); } catch { /* imagem inválida */ }
  };
  const estiloGrade = { theme: "grid" as const, styles: { fontSize: 9, cellPadding: 1.6, lineColor: [0, 0, 0] as [number, number, number], lineWidth: 0.2, textColor: [20, 20, 20] as [number, number, number], valign: "middle" as const }, margin: { left: M, right: M, bottom: 18 } };
  const rotCel = (t: string) => ({ content: t, styles: { fontStyle: "bold" as const, textColor: NAVY, fillColor: AZUL_CLARO } });

  const resumoCond = resumoCondenacoes(itens);
  const obs = servico.observacoes;

  if (!vistoria) {
    // ───────────── D.T.E. ─────────────
    y = 20;
    doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.setTextColor(...NAVY); doc.text("Nº de Registro:", M, y);
    const wReg = doc.getTextWidth("Nº de Registro: ");
    doc.setFont("helvetica", "normal"); doc.setTextColor(20); doc.text(registro, M + wReg, y);
    y += 6;
    desenharLogo(M, y, 38, 14);
    doc.setFont("helvetica", "bold"); doc.setFontSize(15); doc.setTextColor(...NAVY); doc.text("D.T.E. – DOCUMENTO TÉCNICO DE EXECUÇÃO", M + 46, y + 7);
    doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(...AZUL); doc.text("Laudo de Execução de Serviços em PCF", M + 46, y + 12);
    y += 20;
    doc.setDrawColor(0); doc.setLineWidth(0.2); doc.rect(M, y, LARG, 7);
    doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(20);
    const t1 = "Este documento refere-se à execução realizada em:  ", t2 = fmtData(servico.data_servico);
    doc.setFont("helvetica", "bold"); const w2 = doc.getTextWidth(t2); doc.setFont("helvetica", "normal"); const w1 = doc.getTextWidth(t1);
    doc.text(t1, W / 2 - (w1 + w2) / 2, y + 4.7); doc.setFont("helvetica", "bold"); doc.setTextColor(...NAVY); doc.text(t2, W / 2 - (w1 + w2) / 2 + w1, y + 4.7);
    y += 12;

    const tabela = (titulo: string, body: unknown[][], colunas: Record<number, object> = {}) => {
      autoTable(doc, { ...estiloGrade, startY: y, head: [[{ content: titulo, colSpan: Math.max(...body.map(r => r.reduce<number>((a, c) => a + ((c as { colSpan?: number })?.colSpan ?? 1), 0))), styles: { fillColor: NAVY, textColor: 255, fontStyle: "bold", halign: "left", fontSize: 10 } }]], body: body as never, columnStyles: colunas });
      y = fimTab(doc) + 6;
    };
    tabela("1. IDENTIFICAÇÃO DO CLIENTE", [
      [rotCel("Condomínio / Cliente"), servico.cliente_nome],
      [rotCel("CNPJ / CPF"), opcoes.cnpj || ""],
      [rotCel("Endereço"), servico.endereco || ""],
    ], { 0: { cellWidth: 42 } });
    tabela("2. DADOS DA EXECUÇÃO", [
      [rotCel("Data da Execução"), fmtData(servico.data_servico), rotCel("Técnico Responsável"), servico.tecnico_nome || ""],
      [rotCel("Hora de Início"), servico.hora_inicio || "", rotCel("Hora de Término"), servico.hora_termino || ""],
      [rotCel("Acompanhado por"), { content: servico.acompanhado ? servico.nome_acompanhante || "Sim" : "Sem acompanhante", colSpan: 3 }],
      [rotCel("Descrição do Serviço"), { content: servico.descricao || "", colSpan: 3 }],
      [rotCel("Garantia"), { content: `${GARANTIA_MESES} meses, contados da data da execução (até ${fmtData(somarMeses(servico.data_servico, GARANTIA_MESES))})`, colSpan: 3 }],
    ], { 0: { cellWidth: 42 }, 1: { cellWidth: 42 }, 2: { cellWidth: 42 } });

    const atendidas = itens.filter(i => i.execucao_possivel).length;
    const inviab = itens.filter(i => !i.execucao_possivel && !condTotal(i)).length;
    const comCond = itens.filter(i => temCond(i) || condTotal(i)).length;
    tabela("3. RESUMO DO ATENDIMENTO", [
      [{ content: "Portas Atendidas (Manutenção)", styles: { fontStyle: "bold", textColor: NAVY, fillColor: AZUL_CLARO, halign: "center" } }, String(atendidas)],
      [{ content: "Total de Execuções", styles: { fontStyle: "bold", textColor: NAVY, fillColor: AZUL_CLARO, halign: "center" } }, String(itens.length)],
      [{ content: "Portas com Inviabilidade", styles: { fontStyle: "bold", textColor: NAVY, fillColor: AZUL_CLARO, halign: "center" } }, String(inviab)],
      [{ content: "Portas com Condenações", styles: { fontStyle: "bold", textColor: NAVY, fillColor: AZUL_CLARO, halign: "center" } }, String(comCond)],
    ], { 0: { cellWidth: LARG * 0.7 } });

    // 4. Referência
    barra("4. REFERÊNCIA PARA LEITURA DO DOCUMENTO");
    const refs: [string, string][] = [
      ["Tipo de porta:", ""], ["Externa:", "Portas nos acessos a apartamentos, elevadores, halls e áreas externas."], ["Interna:", "Portas na parte interna das escadas de emergência."],
      ["Única:", "Quando há somente uma porta por andar."], ["Extra:", "Portas que não se enquadram em \"Externas\" e \"Internas\"."], ["Acesso:", "Portas de acesso a ambientes técnicos, terraços e áreas industriais."],
    ];
    const altRef = 3.5 + 6 * 4.2; doc.setDrawColor(0); doc.rect(M, y, LARG, altRef);
    { let yy = y + 4.2; for (const [r, v] of refs) { yy = rot(M + 2, yy, LARG - 4, r, v, undefined, r === "Tipo de porta:" ? NAVY : AZUL, 8.5); } }
    y += altRef + 6;

    // 5. Materiais
    const utilizados = [...(resumoMat(itens).manutencao ? [`Manutenção: ${resumoMat(itens).manutencao} un`] : []), ...listaMat(resumoMat(itens).materiais)];
    const condenados = resumoMat(itens).condenados;
    autoTable(doc, {
      ...estiloGrade, startY: y,
      head: [[{ content: "5. RESUMO DE MATERIAIS", colSpan: 2, styles: { fillColor: NAVY, textColor: 255, fontStyle: "bold", halign: "left", fontSize: 10 } }]],
      body: [
        [{ content: "Materiais Utilizados na Execução", styles: { fillColor: AZUL, textColor: 255, fontStyle: "bold" } }, utilizados.length ? utilizados.map(x => `• ${x}`).join("\n") : "—"],
        [{ content: "Materiais Condenados / Para Substituição", styles: { fillColor: VERM, textColor: 255, fontStyle: "bold" } }, { content: listaMat(condenados).length ? listaMat(condenados).map(x => `• ${x}`).join("\n") : "—", styles: { fillColor: VERM, textColor: 255 } }],
      ],
      columnStyles: { 0: { cellWidth: LARG * 0.42 } },
    });
    y = fimTab(doc) + 6;

    // 6. Condenações — mesmo formato do DTS: resumo de trocas, material × locais e portas com troca (locais e medidas)
    garantir(70);   // título nunca fica sozinho no fim da página
    barra("6. DAS CONDENAÇÕES");
    y += 4;
    {
      const FUNDO_VERM: [number, number, number] = [253, 240, 238];
      const totPecas = resumoCond.reduce((a, r) => a + r.total, 0);
      const nPortasCond = itens.filter(temCond).length, nTotal = itens.filter(condTotal).length;
      doc.setFont("helvetica", "normal"); doc.setFontSize(9);
      const lq: string[] = resumoCond.length ? resumoCond.map(r => `• ${r.l}: ${r.total} un`) : ["Nenhuma peça condenada nesta execução."];
      const hq = (resumoCond.length ? 19 : 13) + lq.length * 4.4; garantir(hq + 4);
      doc.setFillColor(...FUNDO_VERM); doc.setDrawColor(...VERM); doc.setLineWidth(0.3); doc.roundedRect(M, y, LARG, hq, 2.5, 2.5, "FD");
      doc.setFont("helvetica", "bold"); doc.setFontSize(8); doc.setTextColor(...VERM); doc.text("RESUMO DE TROCAS PARA ORÇAMENTO", M + 5, y + 5.5);
      doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(60, 60, 60);
      const sub = resumoCond.length ? `${totPecas} peça(s) condenada(s) em ${nPortasCond} porta(s)${nTotal ? ` · ${nTotal} porta(s) com condenação total da estrutura` : ""}` : "";
      if (sub) doc.text(sub, M + 5, y + 10.8);
      doc.setFontSize(9); doc.setTextColor(20, 20, 20); lq.forEach((l, i) => doc.text(l, M + 5, y + (sub ? 17.5 : 11.5) + i * 4.4));
      y += hq + 6;

      const estTab = { startY: y, margin: { left: M, right: M, bottom: 18 }, theme: "grid" as const, styles: { fontSize: 8.5, cellPadding: 2, lineColor: [150, 150, 150] as [number, number, number], lineWidth: 0.2, textColor: [20, 20, 20] as [number, number, number], valign: "middle" as const }, headStyles: { fillColor: VERM, textColor: 255, fontStyle: "bold" as const }, alternateRowStyles: { fillColor: FUNDO_VERM } };
      if (resumoCond.length) {
        doc.setFont("helvetica", "bold"); doc.setFontSize(9.5); doc.setTextColor(...VERM); garantir(22); doc.text("Material condenado — onde está (bloco - andar - tipo)", M, y); y += 3;
        autoTable(doc, { ...estTab, startY: y, head: [["Material", "Qtde", "Portas"]],
          body: resumoCond.map(r => [r.l, String(r.total), itens.filter(it => (it.condenados?.[r.k] ?? 0) > 0).map(it => `${local(it) || "—"}${(it.condenados?.[r.k] ?? 0) > 1 ? ` (${it.condenados[r.k]} un)` : ""}`).join("  •  ")]),
          columnStyles: { 0: { cellWidth: 46, fontStyle: "bold" }, 1: { cellWidth: 14, halign: "center" } } });
        y = fimTab(doc) + 8;
      }
      const trocas = itens.filter(trocaEstrutura);
      doc.setFont("helvetica", "bold"); doc.setFontSize(9.5); doc.setTextColor(...VERM); garantir(18); doc.text("Portas com troca de folha ou contramarco — locais e medidas", M, y); y += 3;
      if (!trocas.length) { doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(...CINZA); doc.text("Nenhuma porta com troca de folha ou de contramarco.", M, y + 5); y += 12; }
      else {
        autoTable(doc, { ...estTab, startY: y, head: [["Local", "Especificação", "Medidas / cor"]],
          body: trocas.map(it => [local(it) || "—", [(it.condenados?.porta_corta_fogo ?? 0) > 0 ? `Trocar ${String(it.condenados.porta_corta_fogo).padStart(2, "0")} folha` : "", (it.condenados?.contramarco ?? 0) > 0 ? "Contramarco" : ""].filter(Boolean).join(" · "),
            [dimTxt(it) || "—", it.cor ? `Cor: ${it.cor}` : ""].filter(Boolean).join("  |  ")]) });
        y = fimTab(doc) + 8;
      }
      const semExec = itens.filter(i => !i.execucao_possivel);
      if (semExec.length) {
        doc.setFont("helvetica", "bold"); doc.setFontSize(9.5); doc.setTextColor(...VERM); garantir(22); doc.text("Portas que não puderam ser executadas", M, y); y += 3;
        autoTable(doc, { ...estTab, startY: y, head: [["Local", "Motivo"]], body: semExec.map(it => [local(it) || "—", it.motivo_inviabilidade || "—"]), columnStyles: { 0: { cellWidth: 60 } } });
        y = fimTab(doc) + 8;
      }
    }

    // 7. Relatório completo
    garantir(100);
    barra("7. RELATÓRIO COMPLETO DE EXECUÇÃO");
    y += 3;
    const cw = LARG / 3, FH = 56;
    for (const [n, it] of itens.entries()) {
      const tp = tipoPorta(it), fol = (it.tipo_referencia ?? "").trim();
      const c1: [string, string][] = [["BLOCO", it.bloco_ala ?? ""], ["ANDAR/COL", it.andar_coluna ?? ""], ["TIPO", tp], ...(it.informativo_porta && fol && fol.toLowerCase() !== tp.toLowerCase() ? [["FOLHAS", fol] as [string, string]] : [])];
      const ok = (it.teste_funcionamento ?? "") === "OK";
      const c2: [string, string, ([number, number, number] | undefined)?][] = it.execucao_possivel
        ? [["Serviço:", it.tipo_servico === "instalacao" ? "Instalação" : "Manutenção"], ["Teste Funcionamento:", it.teste_funcionamento ?? "", ok ? VERDE : VERM], ["Motivo Falha:", it.motivo_falha ?? ""], ["Solução:", it.solucao_proposta ?? ""]]
        : [["Serviço:", it.tipo_servico === "instalacao" ? "Instalação" : "Manutenção"]];
      const c3: [string, string, ([number, number, number] | undefined)?][] = [];
      if (it.execucao_possivel) c3.push(["Confirmação:", ok ? "Confirmo que todos os testes mecânicos e de fechamento automático foram realizados com sucesso." : "Informo que ainda há problemas a serem resolvidos nesta porta"]);
      else c3.push(["Motivo:", it.motivo_inviabilidade ?? ""]);
      // condenados: um item por linha, com medidas/cor (igual ao DTS)
      doc.setFont("helvetica", "normal"); doc.setFontSize(8.5);
      const condBlocos = linhasCondenados(it).map(t => doc.splitTextToSize(t, cw - 6) as string[]);
      const temCondPorta = condBlocos.length > 0 || condTotal(it);
      if (!condBlocos.length) c3.push(["Condenados:", "Nenhum", undefined]);
      const hCond = condBlocos.length ? 4.6 + condBlocos.reduce((a, l) => a + l.length * 4.1 + 0.8, 0) : 0;
      const hCol = (lista: { r: string; v: string }[], w: number) => lista.reduce((a, x) => a + alturaRot(w - 4, x.r, x.v), 0);
      const h1 = 6 + c1.length * 5.2 + 3 + 5 + ITENS_NORMA.length * 7.4 + 2, h2 = hCol(c2.map(([r, v]) => ({ r, v })), cw), h3 = hCol(c3.map(([r, v]) => ({ r, v })), cw);
      const hCorpo = Math.max(h1, h2, h3 + hCond) + 3;
      garantir(7 + hCorpo + 6 + FH + 4);
      // cabeçalho
      doc.setFillColor(...NAVY); doc.rect(M, y, LARG, 6, "F");
      doc.setTextColor(255); doc.setFont("helvetica", "bold"); doc.setFontSize(8);
      ["IDENTIFICAÇÃO DA PORTA", "DIAGNÓSTICO / SOLUÇÃO", "EXECUTADO / CONDENADO"].forEach((t, i) => doc.text(t, M + cw * i + cw / 2, y + 4, { align: "center" }));
      y += 6;
      // corpo
      doc.setFillColor(...P1); doc.rect(M, y, cw, hCorpo, "F");
      if (temCondPorta) { doc.setFillColor(253, 240, 238); doc.rect(M + 2 * cw, y, cw, hCorpo, "F"); }
      doc.setDrawColor(0); doc.setLineWidth(0.2); doc.rect(M, y, LARG, hCorpo); doc.line(M + cw, y, M + cw, y + hCorpo); doc.line(M + 2 * cw, y, M + 2 * cw, y + hCorpo);
      { let yy = y + 6.5;
        for (const [r2, v] of c1) {
          doc.setFont("helvetica", "normal"); doc.setFontSize(6.5); doc.setTextColor(...P4); doc.text(r2, M + 4, yy);
          doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.setTextColor(255, 255, 255); doc.text(doc.splitTextToSize(v || "—", cw - 26)[0] ?? "—", M + 22, yy); yy += 5.2;
        }
        doc.setDrawColor(...P2); doc.setLineWidth(0.3); doc.line(M + 4, yy - 2, M + cw - 4, yy - 2);
        doc.setFont("helvetica", "bold"); doc.setFontSize(7); doc.setTextColor(...P4); doc.text("ITENS OBRIGATÓRIOS", M + 4, yy + 3);
        const compl = !normaIncompleta(it.itens_norma); let qy = yy + 8.5;
        for (const x of ITENS_NORMA) {
          const okN = compl ? it.itens_norma?.[x.k] !== false : null;
          const corN: [number, number, number] = okN === null ? [170, 180, 176] : okN ? P4 : [255, 128, 108];
          doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.setTextColor(255, 255, 255); while (doc.getTextWidth(x.l) > cw - 8 && doc.getFontSize() > 5) doc.setFontSize(doc.getFontSize() - 0.25); doc.text(x.l, M + 4, qy);
          doc.setFillColor(...corN); doc.circle(M + 5, qy + 2.6, 0.9, "F");
          doc.setFont("helvetica", "bold"); doc.setFontSize(7.5); doc.setTextColor(...corN); doc.text(okN === null ? "Não avaliado" : okN ? "Conforme" : "Não conforme", M + 7.5, qy + 3.4);
          qy += 7.4;
        }
      }
      let a = y + 4.5;
      a = y + 4.5; for (const [r, v, cor] of c2) a = rot(M + cw + 2, a, cw - 4, r, v, cor);
      a = y + 4.5; for (const [r, v] of c3) a = rot(M + 2 * cw + 2, a, cw - 4, r, v, r === "Condenados:" && v !== "Nenhum" ? VERM : undefined, r === "Condenados:" && v !== "Nenhum" ? VERM : NAVY);
      if (condBlocos.length) {
        doc.setFont("helvetica", "bold"); doc.setFontSize(8.5); doc.setTextColor(...VERM); doc.text("Condenados:", M + 2 * cw + 2, a); a += 4.2;
        doc.setFont("helvetica", "normal"); doc.setTextColor(140, 30, 20);
        for (const l of condBlocos) { for (const ln of l) { doc.text(ln, M + 2 * cw + 3, a); a += 4.1; } a += 0.8; }
      }
      y += hCorpo;
      // fotos
      doc.setFillColor(...AZUL); doc.rect(M, y, LARG, 6, "F");
      doc.setTextColor(255); doc.setFont("helvetica", "bold"); doc.setFontSize(8);
      ["Foto Antes", "Foto Depois", "Evidência (inviabilidade)"].forEach((t, i) => doc.text(t, M + cw * i + cw / 2, y + 4, { align: "center" }));
      y += 6;
      const f1 = await foto(it, "antes"), f2 = await foto(it, "depois"), f3 = it.execucao_possivel ? null : await foto(it, "inviabilidade");
      await imagemNaCelula(it.execucao_possivel ? f1 : null, M, y, cw, FH);
      await imagemNaCelula(it.execucao_possivel ? f2 : null, M + cw, y, cw, FH);
      if (it.execucao_possivel) { doc.setDrawColor(150); doc.rect(M + 2 * cw, y, cw, FH); } else await imagemNaCelula(f3, M + 2 * cw, y, cw, FH);
      y += FH + 5;
      void n;
    }
  } else {
    // ───────────── Relatório técnico (DTS) ─────────────
    type RGB = [number, number, number];
    type Risco = "Baixo" | "Médio" | "Alto" | "Crítico";
    const COR_RISCO: Record<Risco, RGB> = { Baixo: P2, Médio: [176, 112, 0], Alto: [214, 100, 20], Crítico: VERM };
    const FUNDO: RGB = [241, 243, 242];
    const maiusc = (t: string) => t.toUpperCase();
    const sitDe = (it: Item) => it.teste_funcionamento ?? "";
    const corSitDe = (sit: string): RGB => (sit === "Não conforme" ? VERM : sit === "Com ressalva" ? [176, 112, 0] : P2);
    const trocaEstrut = (it: Item) => (it.condenados?.porta_corta_fogo ?? 0) > 0 || (it.condenados?.contramarco ?? 0) > 0;
    const normaFalha = (it: Item) => ITENS_NORMA.filter(x => it.itens_norma?.[x.k] === false).length;
    // Nível de risco por porta (critério objetivo do sistema)
    const riscoPorta = (it: Item): Risco => {
      const sit = sitDe(it);
      if (!it.execucao_possivel || (sit === "Não conforme" && (trocaEstrut(it) || normaFalha(it) >= 2))) return "Crítico";
      if (sit === "Não conforme") return "Alto";
      if (sit === "Com ressalva" || temCond(it)) return "Médio";
      return "Baixo";
    };
    const riscos = itens.map(riscoPorta);
    const totP = Math.max(1, itens.length);
    const nConf = itens.filter(i => sitDe(i) === "Conforme").length, nRess = itens.filter(i => sitDe(i) === "Com ressalva").length, nNao = itens.filter(i => sitDe(i) === "Não conforme").length;
    const nSem = itens.length - nConf - nRess - nNao;
    const nAlto = riscos.filter(r => r === "Alto" || r === "Crítico").length, nCrit = riscos.filter(r => r === "Crítico").length;
    const nTroca = itens.filter(trocaEstrut).length;
    const rMat = resumoMat(itens);
    const totPecas = Object.values(rMat.condenados).reduce((a, b) => a + b, 0);
    const riscoVida: Risco = nCrit > 0 || nAlto / totP >= 0.5 ? "Crítico" : nAlto / totP >= 0.25 ? "Alto" : nAlto > 0 || nRess > 0 ? "Médio" : "Baixo";
    const riscoJur: Risco = nNao / totP >= 0.5 ? "Crítico" : nNao > 0 ? "Alto" : nRess > 0 ? "Médio" : "Baixo";
    const riscoFin: Risco = nTroca / totP >= 0.5 ? "Crítico" : nTroca / totP >= 0.25 ? "Alto" : totPecas > 0 ? "Médio" : "Baixo";
    const pct = (v: number, t: number) => `${(t ? (v / t) * 100 : 0).toFixed(1).replace(".", ",")}%`;
    const numero = registro.toUpperCase();

    // ── Cabeçalho: logo + empresa (esquerda) | data e número do relatório (direita)
    y = 14;
    let wLogo = 0;
    if (lg) { const esc = Math.min(36 / lgDim.w, 12.5 / lgDim.h); wLogo = lgDim.w * esc; desenharLogo(M, y, 36, 12.5); }
    doc.setFont("helvetica", "bold"); doc.setFontSize(8.5); doc.setTextColor(...P1);
    doc.text("PORTIBRAS SISTEMAS", M + wLogo + 4, y + 5); doc.text("CONTRA INCÊNDIO LTDA", M + wLogo + 4, y + 9.5);
    doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.setTextColor(...CINZA); doc.text("CNPJ 63.823.452/0001-93", M + wLogo + 4, y + 13.5);
    doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.setTextColor(...CINZA); doc.text("RELATÓRIO Nº", W - M, y + 2.5, { align: "right" });
    doc.setFont("helvetica", "bold"); doc.setFontSize(15); doc.setTextColor(...P2); doc.text(numero, W - M, y + 9, { align: "right" });
    doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(...P0); doc.text(`Data: ${fmtData(servico.data_servico)}  ·  Início: ${servico.hora_inicio || "—"}  ·  Término: ${servico.hora_termino || "—"}`, W - M, y + 13.5, { align: "right" });
    if (servico.atendimento_id) { doc.setFontSize(6.5); doc.setTextColor(...CINZA); doc.text(`Ligado ao atendimento ${servico.atendimento_id.replace(/-/g, "").slice(0, 8).toUpperCase()} · número único e intransferível`, W - M, y + 17.5, { align: "right" }); }
    else { doc.setFontSize(6.5); doc.setTextColor(...CINZA); doc.text("Número único e intransferível", W - M, y + 17.5, { align: "right" }); }
    y += 21;
    doc.setDrawColor(...P5); doc.setLineWidth(0.4); doc.line(M, y, W - M, y);
    y += 11;
    doc.setFont("helvetica", "bold"); doc.setFontSize(22); doc.setTextColor(...P1); doc.text("RELATÓRIO TÉCNICO DE VISTORIA", M, y);
    doc.setFillColor(...P3); doc.roundedRect(M, y + 3, 26, 1.4, 0.7, 0.7, "F");
    doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor(...P2); doc.text(`Conforme ${NORMA}`, W - M, y, { align: "right" });
    y += 11;

    // ── Dados do cliente (fundo cinza)
    doc.setFont("helvetica", "bold"); doc.setFontSize(11);
    const lNome = doc.splitTextToSize(servico.cliente_nome, LARG - 10) as string[];
    doc.setFont("helvetica", "normal"); doc.setFontSize(8.5);
    const lEnd = servico.endereco ? (doc.splitTextToSize(servico.endereco, LARG - 10) as string[]) : [];
    const hCli = 8 + lNome.length * 5 + lEnd.length * 4.2 + 11;
    doc.setFillColor(...FUNDO); doc.roundedRect(M, y, LARG, hCli, 3, 3, "F");
    doc.setFont("helvetica", "bold"); doc.setFontSize(7); doc.setTextColor(...P3); doc.text("DADOS DO CLIENTE", M + 5, y + 5.5);
    doc.setFont("helvetica", "bold"); doc.setFontSize(11); doc.setTextColor(...P0); lNome.forEach((l, i) => doc.text(l, M + 5, y + 11 + i * 5));
    doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor(60, 66, 63); lEnd.forEach((l, i) => doc.text(l, M + 5, y + 11 + lNome.length * 5 + i * 4.2 - 0.5));
    { const yy = y + hCli - 4.2; doc.setFontSize(8.5);
      const pares: [string, string][] = [["CNPJ", opcoes.cnpj || "—"], ["Técnico", servico.tecnico_nome || "—"]];
      let x = M + 5; for (const [r, v] of pares) { doc.setFont("helvetica", "bold"); doc.setTextColor(...P2); doc.text(`${r}: `, x, yy); const wr = doc.getTextWidth(`${r}: `); doc.setFont("helvetica", "normal"); doc.setTextColor(...P0); doc.text(v, x + wr, yy); x += wr + doc.getTextWidth(v) + 10; } }
    y += hCli + 9;

    // ── Panorama: gráficos
    const titulo = (t: string) => { garantir(14); doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.setTextColor(...P1); doc.text(t, M, y); doc.setFillColor(...P3); doc.roundedRect(M, y + 2, 14, 1.1, 0.5, 0.5, "F"); y += 8; };
    blocoTrocasFinal = () => {
    titulo("Resumo de trocas e serviços");
    const manut = itens.filter(temManut).length;
    const quadro = [`Manutenção: ${manut}`, ...Object.entries(rMat.condenados).map(([k, v]) => `${nomeMaterial(k)}: ${v}`)].map(x => `• ${x}`).join("   ");
    doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(...P0);
    { const lq = doc.splitTextToSize(quadro, LARG - 10) as string[]; garantir(8 + lq.length * 4.4);
      doc.setFillColor(...VERDE_CLARO); doc.setDrawColor(...P4); doc.setLineWidth(0.3); doc.roundedRect(M, y, LARG, 5 + lq.length * 4.4, 2.5, 2.5, "FD");
      lq.forEach((l, i) => doc.text(l, M + 5, y + 5 + i * 4.4)); y += 5 + lq.length * 4.4 + 6; }
    const trocas = itens.filter(trocaEstrut);
    doc.setFont("helvetica", "bold"); doc.setFontSize(9.5); doc.setTextColor(...P2); garantir(18); doc.text("Portas com troca — locais e medidas", M, y); y += 3;
    if (!trocas.length) { doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(...CINZA); doc.text("Nenhuma porta com troca de folha ou de contramarco.", M, y + 5); y += 11; }
    else {
      autoTable(doc, {
        startY: y, margin: { left: M, right: M, bottom: 18 }, theme: "grid",
        head: [["Local", "Especificação", "Medidas / cor"]],
        body: trocas.map(it => [local(it) || "—", [(it.condenados?.porta_corta_fogo ?? 0) > 0 ? `Trocar ${String(it.condenados.porta_corta_fogo ?? 0).padStart(2, "0")} folha` : "", (it.condenados?.contramarco ?? 0) > 0 ? "Contramarco" : ""].filter(Boolean).join(" · "),
          [[med(it.medida_largura) && `${med(it.medida_largura)} (L)`, med(it.medida_altura) && `${med(it.medida_altura)} (A)`, med(it.medida_espessura) && `${med(it.medida_espessura)} (E)`].filter(Boolean).join(" x ") || "—", it.cor ? `Cor: ${it.cor}` : ""].filter(Boolean).join("  |  ")]),
        styles: { fontSize: 8.5, cellPadding: 2, lineColor: P5, lineWidth: 0.2, textColor: P0, valign: "middle" },
        headStyles: { fillColor: P1, textColor: 255, fontStyle: "bold" }, alternateRowStyles: { fillColor: VERDE_CLARO },
      });
      y = fimTab(doc) + 9;
    }

    // ── Nível de risco do prédio
    };
    // Base normativa por porta: 3 dobradiças, 1 fechadura/barra, 1 placa fotoluminescente, 1 contramarco (e 1 folha)
    const GRUPOS: { l: string; porPorta: number; ks: (k: string) => boolean }[] = [
      { l: "Dobradiças", porPorta: 3, ks: k => k.startsWith("dobradica") },
      { l: "Fechadura / barra", porPorta: 1, ks: k => k.startsWith("fechadura") || k.startsWith("barra_antipanico") },
      { l: "Placa fotoluminescente", porPorta: 1, ks: k => k.startsWith("placa") },
      { l: "Contramarco", porPorta: 1, ks: k => k === "contramarco" },
      { l: "Folha da porta", porPorta: 1, ks: k => k === "porta_corta_fogo" },
    ];
    const linhasMat = GRUPOS.map(g => ({ l: g.l, base: g.porPorta * itens.length, v: Object.entries(rMat.condenados).filter(([k]) => g.ks(k)).reduce((a, [, q]) => a + q, 0) })).filter(x => x.v > 0);
    const pecasNorma = linhasMat.reduce((a, g) => a + g.v, 0);
    const baseTotal = Math.max(1, GRUPOS.reduce((a, g) => a + g.porPorta * itens.length, 0));
    // Indicadores em cartões (um número grande + matriz de pontos proporcional)
    const tile = (x: number, ty: number, w: number, h: number, tit: string, valor: string, sub: string, cor: RGB, cheios: number, total: number, grande = true) => {
      doc.setFillColor(...FUNDO); doc.roundedRect(x, ty, w, h, 3.5, 3.5, "F");
      doc.setFillColor(255, 255, 255); doc.roundedRect(x + 0.6, ty + 0.6, w - 1.2, h - 1.2, 3, 3, "F");
      doc.setFont("helvetica", "bold"); doc.setFontSize(grande ? 9.5 : 8.5); doc.setTextColor(...P0); doc.text(tit, x + 5, ty + 7);
      doc.setFillColor(...FUNDO); doc.circle(x + w - 8, ty + 7, 3.4, "F");
      doc.setDrawColor(...P0); doc.setLineWidth(0.35); doc.line(x + w - 9.3, ty + 8.3, x + w - 6.7, ty + 5.7); doc.line(x + w - 8.9, ty + 5.7, x + w - 6.7, ty + 5.7); doc.line(x + w - 6.7, ty + 5.7, x + w - 6.7, ty + 7.9);
      doc.setFont("helvetica", "bold"); doc.setFontSize(grande ? 22 : 17); doc.setTextColor(...P0); doc.text(valor, x + 5, ty + h - (grande ? 12 : 10));
      doc.setFont("helvetica", "normal"); doc.setFontSize(7.5); doc.setTextColor(...CINZA); doc.text(sub, x + 5, ty + h - 5);
      // matriz de pontos (coluna por coluna, de baixo para cima)
      const n = Math.max(1, Math.min(total, 60)); const cf = Math.round((cheios / Math.max(1, total)) * n);
      const linhasD = n > 30 ? 5 : n > 12 ? 4 : n > 6 ? 3 : 1; const cols = Math.ceil(n / linhasD); const passo = n <= 12 ? 3.6 : 2.5; const raio = n <= 12 ? 1.2 : 0.85;
      const wMat = cols * passo; const x0 = x + w - 5 - wMat + passo / 2 - 1; const y0 = ty + h - 6;
      for (let i = 0; i < n; i++) {
        const c = Math.floor(i / linhasD), r = i % linhasD;
        const cor2: RGB = i < cf ? cor : [226, 229, 228];
        doc.setFillColor(...cor2); doc.circle(x0 + c * passo, y0 - r * passo, raio, "F");
      }
    };
    const pctN = (v: number, t: number) => pct(v, t);
    titulo("Panorama da vistoria");
    { const gap = 4, w2 = (LARG - gap) / 2, h = 34; garantir(2 * h + gap + 6);
      tile(M, y, w2, h, "Portas conformes", pctN(nConf, itens.length), `${nConf} de ${itens.length} portas`, P2, nConf, itens.length);
      tile(M + w2 + gap, y, w2, h, "Portas com ressalva", pctN(nRess, itens.length), `${nRess} de ${itens.length} portas`, [212, 140, 20], nRess, itens.length);
      tile(M, y + h + gap, w2, h, "Portas não conformes", pctN(nNao, itens.length), `${nNao} de ${itens.length} portas`, VERM, nNao, itens.length);
      tile(M + w2 + gap, y + h + gap, w2, h, "Peças condenadas", pctN(pecasNorma, baseTotal), `${pecasNorma} de ${baseTotal} peças exigidas`, P3, pecasNorma, baseTotal);
      y += 2 * h + gap + 5;
      if (linhasMat.length) {
        doc.setFont("helvetica", "bold"); doc.setFontSize(8.5); doc.setTextColor(...P1); doc.text(`Peças condenadas por item · % sobre o exigido pela ${NORMA}`, M, y + 3); y += 6;
        const w3 = (LARG - 2 * gap) / 3, h3 = 30;
        for (let i = 0; i < linhasMat.length; i += 3) {
          garantir(h3 + gap);
          linhasMat.slice(i, i + 3).forEach((g, j) => tile(M + j * (w3 + gap), y, w3, h3, g.l, pctN(g.v, g.base), `${g.v} de ${g.base}`, P3, g.v, g.base, false));
          y += h3 + gap;
        }
        y += 1;
      }
      doc.setFont("helvetica", "italic"); doc.setFontSize(6.5); doc.setTextColor(...CINZA); doc.text("Base de cálculo por porta: 3 dobradiças, 1 fechadura ou barra antipânico, 1 placa fotoluminescente, 1 contramarco e 1 folha. Pintura e demais itens não entram no percentual.", M, y + 2, { maxWidth: LARG });
      y += 13; }

    // ── Resumo de trocas + resumo de portas com locais e medidas
    garantir(47);
    titulo("Nível de risco do prédio");
    { const cw = (LARG - 8) / 3, hc = 32;
      const cards: [string, Risco, string][] = [
        ["Risco jurídico", riscoJur, `${nNao} de ${itens.length} porta(s) não conforme(s) com a ${NORMA}`],
        ["Risco financeiro", riscoFin, `${nTroca} porta(s) com troca de folha ou contramarco · ${totPecas} peça(s) condenada(s)`],
        ["Risco à vida", riscoVida, `${nAlto} de ${itens.length} porta(s) em risco alto ou crítico nas rotas de fuga`],
      ];
      cards.forEach(([t, r, d], i) => { const x = M + i * (cw + 4);
        doc.setFillColor(...FUNDO); doc.roundedRect(x, y, cw, hc, 3, 3, "F");
        doc.setFillColor(...COR_RISCO[r]); doc.roundedRect(x, y, 2.2, hc, 1.1, 1.1, "F");
        doc.setFont("helvetica", "bold"); doc.setFontSize(8.5); doc.setTextColor(...P0); doc.text(t, x + 6, y + 6.5);
        doc.setFillColor(...COR_RISCO[r]); doc.roundedRect(x + 6, y + 9, 24, 6.5, 3, 3, "F"); doc.setFontSize(8.5); doc.setTextColor(255); doc.text(maiusc(r), x + 18, y + 13.6, { align: "center" });
        doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.setTextColor(80, 86, 83); (doc.splitTextToSize(d, cw - 10) as string[]).slice(0, 4).forEach((l, k) => doc.text(l, x + 6, y + 20 + k * 3.4)); });
      y += hc + 3;
      doc.setFont("helvetica", "italic"); doc.setFontSize(7); doc.setTextColor(...CINZA);
      doc.text("Classificação automática (Baixo, Médio, Alto, Crítico) a partir da situação de cada porta e das peças condenadas; não substitui laudo de engenharia.", M, y + 2); y += 9; }

    // ── Quadro geral das portas
    titulo("Quadro geral das portas");
    autoTable(doc, {
      startY: y, margin: { left: M, right: M, bottom: 18 }, theme: "grid",
      head: [["Identificação da porta", "Conformidade", "Condenação", "Nível de risco"]],
      body: itens.map(it => [local(it) || "—", sitDe(it) || "—", Object.entries(it.condenados ?? {}).filter(([k, q]) => q > 0 && k !== "manutencao").map(([k, q]) => `${nomeMaterial(k)} (${q})`).join(", ") || "—", riscos[itens.indexOf(it)]]),
      styles: { fontSize: 8.5, cellPadding: 2, lineColor: P5, lineWidth: 0.2, textColor: P0, valign: "middle" },
      headStyles: { fillColor: P1, textColor: 255, fontStyle: "bold" }, alternateRowStyles: { fillColor: VERDE_CLARO },
      columnStyles: { 0: { cellWidth: 48 }, 1: { cellWidth: 30 }, 3: { cellWidth: 26, halign: "center" } },
      didParseCell: d => {
        if (d.section !== "body") return;
        if (d.column.index === 1) { d.cell.styles.textColor = corSitDe(String(d.cell.raw)); d.cell.styles.fontStyle = "bold"; }
        if (d.column.index === 3) { d.cell.styles.textColor = COR_RISCO[riscos[d.row.index]]; d.cell.styles.fontStyle = "bold"; }
      },
    });
    y = fimTab(doc) + 10;

    // ── Referência normativa
    const intro = [["Dobradiças", " - mínimo obrigatório, estado de conservação e funcionamento."], ["Fechadura ou barra", " - mínimo obrigatório, estado de conservação e funcionamento."], ["Sinalização", " - mínimo obrigatório, estado de conservação e funcionamento."], ["Folha da porta e Contramarco", " - estado de conservação e funcionamento."]];
    garantir(78);
    doc.setDrawColor(...P4); doc.setFillColor(...VERDE_CLARO); doc.setLineWidth(0.4); doc.roundedRect(M, y, LARG, 70, 3, 3, "FD");
    doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(...P0);
    doc.text(doc.splitTextToSize(`Todo processo de vistoria realizada seguiu todos os padrões de funcionamento concernente à norma ${NORMA}. Considerando:`, LARG - 10), M + 5, y + 6);
    intro.forEach(([b, t], i) => { const yy = y + 17 + i * 4.8; doc.setFont("helvetica", "bold"); const wb = doc.getTextWidth(b); doc.text(b, M + 10, yy); doc.setFont("helvetica", "normal"); doc.text(t, M + 10 + wb, yy); });
    doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.setTextColor(...P1); doc.text("Salientamos que as obrigatoriedades normativas são:", M + 5, y + 40);
    doc.setFont("helvetica", "normal"); doc.setFontSize(7.5); doc.setTextColor(...P0);
    doc.text("5.1.5.1 São considerados ferragens obrigatórias das portas corta-fogo de uma folha os seguintes componentes:", M + 8, y + 45);
    doc.text("a) dobradiças: três iguais por folha, no mínimo;", M + 12, y + 49.5);
    doc.text(doc.splitTextToSize("b) fechadura específica para porta corta-fogo, dotada de maçaneta de alavanca ou barra antipânico, conforme a NBR 11785;", LARG - 20), M + 12, y + 53.5);
    doc.text("c) dispositivo de fechamento automático de folha, incorporado ou não à dobradiça.", M + 12, y + 61);
    doc.setFont("helvetica", "italic"); doc.setTextColor(...P2); doc.text(doc.splitTextToSize("Certifique-se de estar em conformidade com a norma, para que não tenham complicações futuras com relação a seguro ou mesmo implicações legais.", LARG - 10), M + 5, y + 66);
    y += 78;
    garantir(46);
    doc.setFillColor(...P1); doc.roundedRect(M, y, 85, 7, 2.5, 2.5, "F"); doc.setTextColor(255); doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.text("Referência para leitura do documento:", M + 3, y + 4.8);
    y += 13; doc.setTextColor(...P0); doc.setFontSize(9); doc.text("Tipo de porta:", M, y); y += 5;
    for (const [b, t] of [["Externa:", " São as portas localizadas nos acessos aos apartamentos, elevadores, halls e áreas externas."], ["Interna:", " São as portas localizadas na parte interna nas escadas de emergência."], ["Única:", " É quando só há uma porta para andar."], ["Extra:", " Se refere às portas que não se enquadram em “Externas” e “Internas”."], ["Acesso:", " São as portas de acesso a ambientes técnicos, terraços, e áreas industriais."]]) {
      doc.setFont("helvetica", "bold"); const wb = doc.getTextWidth(b); doc.text(b, M + 8, y); doc.setFont("helvetica", "normal"); doc.text(t, M + 8 + wb, y); y += 4.6;
    }
    y += 8;

    // ── Relatório porta por porta
    novaPagina();
    doc.setFont("helvetica", "bold"); doc.setFontSize(18); doc.setTextColor(...P1); doc.text("Detalhamento da vistoria", M, y + 4);
    doc.setFillColor(...P3); doc.roundedRect(M, y + 7, 20, 1.2, 0.6, 0.6, "F"); y += 14;

    const c1w = 46, c2w = (LARG - 46) / 2, c3w = c2w;
    for (const it of itens) {
      const cond = temCond(it);
      const sit = it.teste_funcionamento ?? "";
      const info: string[] = [];
      if (!cond && (sit === "Conforme" || sit === "Com ressalva" || !sit) && !it.motivo_falha && !it.solucao_proposta) info.push(temManut(it) ? `Porta apresenta viabilidade funcional para realizar a manutenção preventiva dos materiais existentes. (Ref: ${NORMA})` : `Porta em conformidade, sem necessidade de intervenção no momento. (Ref: ${NORMA})`);
      else { if (it.motivo_falha) info.push(it.motivo_falha); if (it.solucao_proposta) info.push(`Solução proposta: ${it.solucao_proposta}`); if (!info.length) info.push("Porta com materiais condenados."); info[info.length - 1] += ` (Ref: ${NORMA})`; }
      const visto: string[] = [`Situação: ${sit || "—"}`];
      const dimTxt = [med(it.medida_largura) && `${med(it.medida_largura)} (L)`, med(it.medida_altura) && `${med(it.medida_altura)} (A)`, med(it.medida_espessura) && `${med(it.medida_espessura)} (E)`].filter(Boolean).join(" x ");
      if (temManut(it)) visto.push("• Manutenção preventiva");
      for (const [k, q] of Object.entries(it.condenados ?? {})) {
        if (!(q > 0) || k === "manutencao") continue;
        let t = `• ${nomeMaterial(k)} (${q} un)`;
        if ((k === "porta_corta_fogo" || k === "contramarco") && dimTxt) t += ` - Medida: Dimensões: ${dimTxt}`;
        if (k === "pintura_de_porta" && it.cor) t += ` - Cor: ${it.cor}`;
        visto.push(t);
      }
      doc.setFontSize(8.5); doc.setFont("helvetica", "normal");
      const lInfo = doc.splitTextToSize(info.join(" | "), c2w - 8) as string[];
      const lVisto = visto.flatMap(v => doc.splitTextToSize(v, c3w - 8) as string[]);
      const hLinha = Math.max(76, 11 + lInfo.length * 4.1 + 4, 11 + lVisto.length * 4.1 + 4);
      // fotos
      const fotos: [string, string | null][] = [];
      if (sit && sit !== "Conforme") {
        const f0 = await foto(it, "antes"); if (f0) fotos.push(["Foto da porta", f0]);
        const d1 = await foto(it, "depois"); if (d1) fotos.push(["Foto do defeito 1", d1]);
        for (const [i, t] of FOTOS_EXTRAS.entries()) { const e = await foto(it, t); if (e) fotos.push([`Foto do defeito ${i + 2}`, e]); }
      }
      if ((it.condenados?.pintura_de_porta ?? 0) > 0) { const fc = await foto(it, "cor"); if (fc) fotos.push([`Cor da porta${it.cor ? `: ${it.cor}` : ""}`, fc]); }
      const colF = (LARG - c1w) / 3, FHV = 38;
      type Linha = { t: "txt" | "evt" | "foto"; h: number; k?: number };
      const linhas: Linha[] = [{ t: "txt", h: hLinha }];
      if (fotos.length) { linhas.push({ t: "evt", h: 9 }); for (let k = 0; k < fotos.length; k += 3) linhas.push({ t: "foto", h: FHV + 8, k }); }
      const RAIO = 3;
      const corSit = corSitDe(sit);
      const rk = riscoPorta(it);
      let n = 0;
      while (n < linhas.length) {
        garantir(linhas[n].h + (linhas[n].t === "evt" && linhas[n + 1] ? linhas[n + 1].h : 0));
        let altSeg = 0, fim = n;
        while (fim < linhas.length && y + altSeg + linhas[fim].h <= H - 18) { altSeg += linhas[fim].h; fim++; }
        if (fim === n) { altSeg = linhas[n].h; fim = n + 1; }
        if (fim > n + 1 && linhas[fim - 1].t === "evt") { altSeg -= linhas[fim - 1].h; fim--; }   // título das fotos nunca fica sozinho no fim da página
        // cartão arredondado; coluna esquerda mesclada (identificação + itens obrigatórios)
        doc.setFillColor(255, 255, 255); doc.roundedRect(M, y, LARG, altSeg, RAIO, RAIO, "F");
        doc.setFillColor(...P1); doc.roundedRect(M, y, c1w + 2 * RAIO, altSeg, RAIO, RAIO, "F");
        doc.setFillColor(255, 255, 255); doc.rect(M + c1w, y + 0.2, 2 * RAIO + 1, altSeg - 0.4, "F");
        doc.setDrawColor(...P2); doc.setLineWidth(0.35); doc.roundedRect(M, y, LARG, altSeg, RAIO, RAIO, "S");
        doc.setFont("helvetica", "bold"); doc.setFontSize(7); doc.setTextColor(...P4); doc.text("IDENTIFICAÇÃO", M + 4, y + 6.5);
        let yy = y + 12.5;
        for (const [r2, v] of [["BLOCO", it.bloco_ala ?? ""], ["ANDAR/COL", it.andar_coluna ?? ""], ["TIPO", tipoPorta(it)], ["FOLHAS", it.informativo_porta ? (it.tipo_referencia ?? "") : ""]] as [string, string][]) {
          doc.setFont("helvetica", "normal"); doc.setFontSize(6.5); doc.setTextColor(...P4); doc.text(r2, M + 4, yy);
          doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.setTextColor(255, 255, 255); doc.text(doc.splitTextToSize(v || "—", c1w - 24)[0] ?? "—", M + 22, yy); yy += 5.2;
        }
        if (n === 0) {   // (nas continuações em outra página, a coluna só repete a identificação)
        doc.setDrawColor(...P2); doc.setLineWidth(0.3); doc.line(M + 4, y + 33, M + c1w - 4, y + 33);
        doc.setFont("helvetica", "bold"); doc.setFontSize(7); doc.setTextColor(...P4); doc.text("ITENS OBRIGATÓRIOS", M + 4, y + 38);
        { const compl = !normaIncompleta(it.itens_norma); let qy = y + 43.5;
          for (const x of ITENS_NORMA) {
            const ok = compl ? it.itens_norma?.[x.k] !== false : null;
            const cor: RGB = ok === null ? [170, 180, 176] : ok ? P4 : [255, 128, 108];
            doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.setTextColor(255, 255, 255); while (doc.getTextWidth(x.l) > c1w - 8 && doc.getFontSize() > 5) doc.setFontSize(doc.getFontSize() - 0.25); doc.text(x.l, M + 4, qy);
            doc.setFillColor(...cor); doc.circle(M + 5, qy + 2.6, 0.9, "F");
            doc.setFont("helvetica", "bold"); doc.setFontSize(7.5); doc.setTextColor(...cor); doc.text(ok === null ? "Não avaliado" : ok ? "Conforme" : "Não conforme", M + 7.5, qy + 3.4);
            qy += 7.4;
          } }
        }
        let ly = y;
        for (let q = n; q < fim; q++) {
          const ln = linhas[q];
          const x0 = M + c1w;
          if (ln.t === "txt") {
            doc.setFont("helvetica", "bold"); doc.setFontSize(7); doc.setTextColor(...P3);
            doc.text("INFORMAÇÃO TÉCNICA", x0 + 4, ly + 7); doc.text("O QUE FOI VISUALIZADO", x0 + c2w + 4, ly + 7);
            doc.setFillColor(...rk === "Baixo" ? P2 : COR_RISCO[rk]); doc.roundedRect(M + LARG - 25, ly + 2.5, 21, 5, 2.5, 2.5, "F");
            doc.setFont("helvetica", "bold"); doc.setFontSize(6.5); doc.setTextColor(255); doc.text(`RISCO ${maiusc(rk)}`, M + LARG - 14.5, ly + 5.9, { align: "center" });
            doc.setDrawColor(...P5); doc.setLineWidth(0.3); doc.line(x0 + c2w, ly + 9, x0 + c2w, ly + ln.h - 4);
            doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor(...P0);
            lInfo.forEach((l, i) => doc.text(l, x0 + 4, ly + 13 + i * 4.1));
            lVisto.forEach((l, i) => {
              if (i === 0 && l.startsWith("Situação:")) {
                doc.setFont("helvetica", "normal"); doc.setTextColor(...P0); doc.text("Situação: ", x0 + c2w + 4, ly + 13);
                const wS = doc.getTextWidth("Situação: "); doc.setFont("helvetica", "bold"); doc.setTextColor(...corSit); doc.text(l.slice("Situação: ".length), x0 + c2w + 4 + wS, ly + 13);
                doc.setFont("helvetica", "normal"); doc.setTextColor(...P0);
              } else doc.text(l, x0 + c2w + 4, ly + 13 + i * 4.1);
            });
          } else if (ln.t === "evt") {
            doc.setDrawColor(...P5); doc.setLineWidth(0.3); doc.line(x0 + 4, ly, M + LARG - 4, ly);
            doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.setTextColor(...P1); doc.text("Evidência fotográfica", x0 + 5, ly + 5.8);
            doc.setDrawColor(...P4); doc.setLineWidth(0.4); doc.line(x0 + 4, ly + 7.5, M + LARG - 4, ly + 7.5);
          } else {
            for (const j of [0, 1, 2]) {
              const f = fotos[(ln.k ?? 0) + j]; if (!f) continue;
              const x = x0 + j * colF;
              doc.setFont("helvetica", "bold"); doc.setFontSize(7.5); doc.setTextColor(...P2); doc.text(f[0], x + 3, ly + 4);
              await imagemNaCelula(f[1], x + 3, ly + 5.5, colF - 6, FHV, true);
            }
          }
          ly += ln.h;
        }
        y += altSeg; n = fim;
        if (n < linhas.length) novaPagina();
      }
      y += 6;
    }
    y += 5;
  }

  if (obs) {
    garantir(24); y += 2;
    doc.setFont("helvetica", "bold"); doc.setFontSize(11); doc.setTextColor(...(vistoria ? ([0, 0, 0] as [number, number, number]) : NAVY)); doc.text("Observações gerais", M, y); y += 6;
    doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(30);
    for (const l of doc.splitTextToSize(obs, LARG) as string[]) { garantir(5); doc.text(l, M, y); y += 4.4; }
  }

  if (vistoria && blocoTrocasFinal) { y += 4; (blocoTrocasFinal as () => void)(); }
  {
    // ── Credenciais e conformidade (última página) — igual no DTS e no DTE; só os textos citam "vistoria" ou "execução"
    type C3 = [number, number, number];
    const FUN: C3 = [241, 243, 242];
    const ico = {
      escudo: (cx: number, cy: number, r: number, cor: C3) => {   // escudo com cadeado (proteção de dados)
        doc.setFillColor(...cor); doc.lines([[r * 0.95, r * 0.25], [0, r * 0.9], [-r * 0.95, r * 0.8], [-r * 0.95, -r * 0.8], [0, -r * 0.9]], cx - r * 0.95 + r * 0.95, cy - r * 1.15 + r * 0.0, [1, 1], "F", true);
        doc.setFillColor(...cor); doc.lines([[r * 0.95, r * 0.25], [0, r * 0.9], [-r * 0.95, r * 0.8], [-r * 0.95, -r * 0.8], [0, -r * 0.9]], cx, cy - r * 1.15, [1, 1], "F", true);
        doc.setFillColor(255, 255, 255); doc.roundedRect(cx - r * 0.42, cy - r * 0.15, r * 0.84, r * 0.62, 0.6, 0.6, "F");
        doc.setDrawColor(255, 255, 255); doc.setLineWidth(r * 0.2); doc.lines([[0, -r * 0.25], [r * 0.5, 0], [0, r * 0.25]], cx - r * 0.25, cy - r * 0.05, [1, 1], "S", false);
        doc.setFillColor(...cor); doc.circle(cx, cy + r * 0.17, r * 0.09, "F");
      },
      escudoCheck: (cx: number, cy: number, r: number, cor: C3) => {   // escudo com visto (integridade)
        doc.setFillColor(...cor); doc.lines([[r * 0.95, r * 0.25], [0, r * 0.9], [-r * 0.95, r * 0.8], [-r * 0.95, -r * 0.8], [0, -r * 0.9]], cx, cy - r * 1.15, [1, 1], "F", true);
        doc.setDrawColor(255, 255, 255); doc.setLineWidth(r * 0.22); doc.lines([[r * 0.3, r * 0.3], [r * 0.6, -r * 0.65]], cx - r * 0.45, cy + r * 0.05, [1, 1], "S", false);
      },
      balanca: (cx: number, cy: number, r: number, cor: C3) => {  // balança da justiça (registro jurídico)
        doc.setDrawColor(...cor); doc.setFillColor(...cor); doc.setLineWidth(r * 0.14);
        doc.line(cx, cy - r * 0.9, cx, cy + r * 0.8); doc.line(cx - r * 0.9, cy - r * 0.6, cx + r * 0.9, cy - r * 0.6); doc.line(cx - r * 0.45, cy + r * 0.85, cx + r * 0.45, cy + r * 0.85);
        doc.setLineWidth(r * 0.08);
        for (const dx of [-0.9, 0.9]) {
          const bx = cx + r * dx; doc.line(bx, cy - r * 0.6, bx - r * 0.38, cy + r * 0.1); doc.line(bx, cy - r * 0.6, bx + r * 0.38, cy + r * 0.1);
          doc.lines([[r * 0.76, 0], [-r * 0.38, r * 0.4]], bx - r * 0.38, cy + r * 0.1, [1, 1], "F", true);
        }
      },
      documento: (cx: number, cy: number, r: number, cor: C3) => {  // documento com selo
        doc.setFillColor(...cor); doc.roundedRect(cx - r * 0.7, cy - r * 0.95, r * 1.4, r * 1.9, 1, 1, "F");
        doc.setDrawColor(255, 255, 255); doc.setLineWidth(r * 0.08);
        for (const k of [-0.55, -0.3, -0.05]) doc.line(cx - r * 0.4, cy + r * k, cx + r * 0.4, cy + r * k);
        doc.setFillColor(255, 255, 255); doc.circle(cx + r * 0.35, cy + r * 0.55, r * 0.34, "F");
        doc.setFillColor(...cor); doc.circle(cx + r * 0.35, cy + r * 0.55, r * 0.24, "F");
        doc.setDrawColor(255, 255, 255); doc.setLineWidth(r * 0.09); doc.lines([[r * 0.1, r * 0.1], [r * 0.2, -r * 0.2]], cx + r * 0.2, cy + r * 0.55, [1, 1], "S", false);
      },
    };
    novaPagina();
    doc.setFont("helvetica", "bold"); doc.setFontSize(18); doc.setTextColor(...P1); doc.text("Credenciais e conformidade", M, y + 4);
    doc.setFillColor(...P3); doc.roundedRect(M, y + 7, 20, 1.2, 0.6, 0.6, "F"); y += 15;
    // autorização do fabricante
    { const h = 41; doc.setFillColor(...P1); doc.roundedRect(M, y, LARG, h, 4, 4, "F");
      doc.setFillColor(255, 255, 255); doc.roundedRect(M + 5, y + 6, 46, 16, 3, 3, "F"); desenharLogo(M + 8, y + 8, 40, 12);
      doc.setFont("helvetica", "bold"); doc.setFontSize(7); doc.setTextColor(...P4); doc.text("AUTORIZAÇÃO PARA EXECUÇÃO DE SERVIÇOS", M + 58, y + 9);
      doc.setFont("helvetica", "bold"); doc.setFontSize(11.5); doc.setTextColor(255, 255, 255); doc.text("Empresa autorizada pela MOCELIN", M + 58, y + 16.5);
      { const bx = M + LARG - 36, by = y + 8; doc.setFillColor(...P2); doc.roundedRect(bx, by, 30, 28, 4, 4, "F"); doc.setDrawColor(...P4); doc.setLineWidth(0.4); doc.roundedRect(bx + 1.5, by + 1.5, 27, 25, 3, 3, "S");
        doc.setFont("helvetica", "bold"); doc.setFontSize(21); doc.setTextColor(255, 255, 255); doc.text("38+", bx + 15, by + 14, { align: "center" });
        doc.setFontSize(6.5); doc.setTextColor(...P5); doc.text("ANOS DE MERCADO", bx + 15, by + 19, { align: "center" }); doc.text("MOCELIN", bx + 15, by + 23, { align: "center" }); }
      doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor(...P5);
      (doc.splitTextToSize("A PORTIBRAS é autorizada pela MOCELIN, fabricante de portas corta-fogo com mais de 38 anos de mercado, a executar a instalação e a manutenção de portas corta-fogo.", LARG - 98) as string[]).forEach((l, i) => doc.text(l, M + 58, y + 23.5 + i * 4.2));
      y += h + 6; }
    // normas de referência (texto; sem uso de marca de terceiros)
    { const gap = 4, w2 = (LARG - gap) / 2, h = 24;
      const normas: [string, string, string][] = [["ABNT NBR 11742:2026", "Porta resistente ao fogo para saída de emergência", vistoria ? "Norma de referência das portas corta-fogo vistoriadas" : "Norma de referência das portas corta-fogo atendidas"], ["ABNT NBR 11785", "Barra antipânico — Requisitos", "Norma de referência das barras antipânico"]];
      normas.forEach(([t, st, d], i) => { const x = M + i * (w2 + gap);
        doc.setFillColor(...FUN); doc.roundedRect(x, y, w2, h, 3.5, 3.5, "F"); doc.setFillColor(...P2); doc.roundedRect(x, y, 2.4, h, 1.2, 1.2, "F");
        doc.setFont("helvetica", "bold"); doc.setFontSize(12.5); doc.setTextColor(...P1); doc.text(t, x + 7, y + 8);
        doc.setFont("helvetica", "bold"); doc.setFontSize(8); doc.setTextColor(...P0); doc.text(doc.splitTextToSize(st, w2 - 12)[0] ?? st, x + 7, y + 13.5);
        doc.setFont("helvetica", "normal"); doc.setFontSize(7.5); doc.setTextColor(...CINZA); doc.text(doc.splitTextToSize(d, w2 - 12)[0] ?? d, x + 7, y + 18.5); });
      y += h + 6; }
    // selos de certificação do fabricante (Mocelin)
    { const h = 36; doc.setFillColor(...FUN); doc.roundedRect(M, y, LARG, h, 3.5, 3.5, "F");
      doc.setFont("helvetica", "bold"); doc.setFontSize(7); doc.setTextColor(...P2); doc.text("CERTIFICAÇÕES DO FABRICANTE MOCELIN", M + 5, y + 6);
      const sw = 46, sh = sw * 0.58, gx = (LARG - 2 * sw - 8) / 2;
      try { doc.addImage(SELO_ISO, "JPEG", M + gx, y + 8.5, sw, sh, undefined, "FAST"); doc.addImage(SELO_ROTARY, "JPEG", M + gx + sw + 8, y + 8.5, sw, sh, undefined, "FAST"); } catch { /* sem selos */ }
      y += h + 6; }
    // emblemas de proteção de dados e documento
    { const gap = 4, w4 = (LARG - 3 * gap) / 4, h = 38;
      const selos: [keyof typeof ico, string, string][] = [["escudo", "Proteção de dados", "Tratamento conforme a LGPD (Lei 13.709/2018)"], ["documento", "Documento rastreável", `Relatório nº ${registro.toUpperCase()}, único e intransferível`], ["escudoCheck", "Integridade verificável", "Cópia arquivada com código de integridade (SHA-256)"], ["balanca", "Registro formal", "Documento técnico com data e responsável"]];
      selos.forEach(([ic, t, d], i) => { const x = M + i * (w4 + gap), cx = x + w4 / 2;
        doc.setFillColor(...FUN); doc.roundedRect(x, y, w4, h, 3.5, 3.5, "F");
        doc.setFillColor(...P2); doc.circle(cx, y + 11.5, 8.6, "F"); doc.setDrawColor(...P4); doc.setLineWidth(0.5); doc.circle(cx, y + 11.5, 7.6, "S");
        doc.setFillColor(255, 255, 255); doc.circle(cx, y + 11.5, 6.4, "F"); ico[ic](cx, y + 11.9, 3.9, P1);
        doc.setFont("helvetica", "bold"); doc.setFontSize(8); doc.setTextColor(...P0); doc.text(t, cx, y + 24, { align: "center" });
        doc.setFont("helvetica", "normal"); doc.setFontSize(6.5); doc.setTextColor(...CINZA); (doc.splitTextToSize(d, w4 - 7) as string[]).slice(0, 3).forEach((l, k) => doc.text(l, cx, y + 28.2 + k * 3.2, { align: "center" })); });
      y += h + 6; }
    // abrangência nacional (bandeira à esquerda) e registro profissional (CREA-RJ à direita)
    { const h = 24; doc.setFillColor(...FUN); doc.roundedRect(M, y, LARG, h, 3.5, 3.5, "F");
      const wf = 20, hf = wf * 0.7; try { doc.addImage(BANDEIRA_BR, "JPEG", M + 8, y + (h - hf) / 2, wf, hf, undefined, "FAST"); } catch { /* sem bandeira */ }
      doc.setDrawColor(210, 214, 212); doc.setLineWidth(0.2); doc.rect(M + 8, y + (h - hf) / 2, wf, hf, "S");
      doc.setFont("helvetica", "bold"); doc.setFontSize(11); doc.setTextColor(...P1); doc.text("Atendimento em todo o território", M + 34, y + 10.5);
      doc.text("nacional", M + 34, y + 15.5);
      doc.setFont("helvetica", "normal"); doc.setFontSize(7.5); doc.setTextColor(...CINZA); doc.text("Portas corta-fogo em qualquer estado do Brasil", M + 34, y + 20.5);
      // divisória e CREA-RJ
      const hl = h - 8, wl = hl * LOGO_CREA_PROP, xl = M + LARG - 6 - wl;
      doc.setDrawColor(210, 214, 212); doc.setLineWidth(0.3); doc.line(M + 106, y + 4, M + 106, y + h - 4);
      doc.setFillColor(255, 255, 255); doc.roundedRect(xl - 1.5, y + 2.5, wl + 3, hl + 3, 2, 2, "F"); try { doc.addImage(LOGO_CREA, "JPEG", xl, y + 4, wl, hl, undefined, "FAST"); } catch { /* sem logo */ }
      doc.setFont("helvetica", "bold"); doc.setFontSize(8); doc.setTextColor(...P0); doc.text("Registro profissional", M + 111, y + 10.5);
      doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.setTextColor(...CINZA); doc.text("Engenharia e Agronomia", M + 111, y + 15); doc.text("do Rio de Janeiro", M + 111, y + 19);
      y += h + 6; }

    // Verificação por QR Code + selo de garantia (próprio da PORTIBRAS)
    { const h = 40, urlV = `https://www.portibras.com.br/verificar?c=${registro.toLowerCase()}`; garantir(h + 4);
      doc.setFillColor(...FUN); doc.roundedRect(M, y, LARG, h, 3.5, 3.5, "F");
      const qr = qrcode(0, "M"); qr.addData(urlV); qr.make(); const n = qr.getModuleCount(), tam = 30, mod = tam / n, qx = M + 6, qy = y + 5;
      doc.setFillColor(255, 255, 255); doc.rect(qx - 1.5, qy - 1.5, tam + 3, tam + 3, "F"); doc.setFillColor(0, 0, 0);
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) doc.rect(qx + c * mod, qy + r * mod, mod + 0.02, mod + 0.02, "F");
      doc.link(qx, qy, tam, tam, { url: urlV });
      doc.setFont("helvetica", "bold"); doc.setFontSize(7); doc.setTextColor(...P2); doc.text("VERIFIQUE ESTE DOCUMENTO", M + 42, y + 9);
      doc.setFont("helvetica", "bold"); doc.setFontSize(11); doc.setTextColor(...P1); doc.text("Aponte a câmera do celular", M + 42, y + 15.5);
      doc.setFont("helvetica", "normal"); doc.setFontSize(7.5); doc.setTextColor(...CINZA);
      (doc.splitTextToSize(`Confirme a autenticidade e a validade. Ou acesse portibras.com.br/verificar e informe o nº ${registro.toUpperCase()}.`, 78) as string[]).forEach((l, i) => doc.text(l, M + 42, y + 21 + i * 3.6));
      // selo de garantia
      const cx = M + LARG - 22, cy = y + h / 2;
      doc.setFillColor(...P2); doc.circle(cx, cy, 15.5, "F"); doc.setDrawColor(...P4); doc.setLineWidth(0.5); doc.circle(cx, cy, 14, "S");
      doc.setFont("helvetica", "bold"); doc.setTextColor(255, 255, 255); doc.setFontSize(6); doc.text("GARANTIA", cx, cy - 6, { align: "center" });
      doc.setFontSize(17); doc.text(String(GARANTIA_MESES), cx, cy + 2.5, { align: "center" });
      doc.setFontSize(7); doc.text("MESES", cx, cy + 7, { align: "center" });
      doc.setFontSize(4.8); doc.setTextColor(...P5); doc.text("PORTIBRAS", cx, cy + 11, { align: "center" });
      y += h + 6; }

    // Termo de sigilo e confidencialidade
    const texto = [
      "Este relatório e os demais documentos emitidos pela PORTIBRAS SISTEMAS CONTRA INCÊNDIO LTDA são confidenciais e destinam-se exclusivamente ao cliente identificado neste documento.",
      "É vedada a reprodução, a divulgação ou o compartilhamento, total ou parcial, a terceiros sem autorização prévia e por escrito da PORTIBRAS.",
      `As informações, imagens e dados coletados durante ${vistoria ? "a vistoria" : "a execução do serviço"} são tratados com sigilo e utilizados apenas para a finalidade deste relatório, em conformidade com a Lei Geral de Proteção de Dados (Lei nº 13.709/2018).`,
      `O número do relatório (${registro.toUpperCase()}) é único, intransferível e não se repete. Para confirmar a autenticidade e a validade deste documento (garantia de ${GARANTIA_MESES} meses, contada da data do serviço), acesse www.portibras.com.br/verificar e informe o número, ou entre em contato: vendas@portibras.com.br.`,
    ];
    doc.setFont("helvetica", "normal"); doc.setFontSize(8);
    const ls = texto.map(t => doc.splitTextToSize(t, LARG - 12) as string[]);
    const hT = 13 + ls.reduce((a, l) => a + l.length * 3.6 + 1.8, 0);
    garantir(hT + 4);
    doc.setFillColor(241, 243, 242); doc.roundedRect(M, y, LARG, hT, 3, 3, "F");
    doc.setFont("helvetica", "bold"); doc.setFontSize(8); doc.setTextColor(...P2); doc.text("TERMO DE SIGILO E CONFIDENCIALIDADE", M + 6, y + 7);
    doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(...P0);
    let ty = y + 12.5; for (const l of ls) { l.forEach(t => { doc.text(t, M + 6, ty); ty += 3.6; }); ty += 1.8; }
    y += hT;
  }

  rodape();
  return doc.output("blob");
}

// totais de materiais aplicados / condenados (somas simples do que foi lançado, sem estimativa)
function resumoMat(itens: Item[]) {
  const materiais: Record<string, number> = {}, condenados: Record<string, number> = {};
  let manutencao = 0;
  for (const i of itens) {
    if (i.execucao_possivel && i.tipo_servico === "manutencao") manutencao += i.qtd_manutencao ?? 1;
    if (temManut(i)) manutencao++;
    for (const [k, v] of Object.entries(i.materiais ?? {})) if (v > 0) materiais[k] = (materiais[k] ?? 0) + v;
    for (const [k, v] of Object.entries(i.condenados ?? {})) if (v > 0 && k !== "manutencao") condenados[k] = (condenados[k] ?? 0) + v;
  }
  return { materiais, condenados, manutencao };
}

export async function baixarPdfServico(servico: Servico, itens?: Item[], opcoes?: OpcoesPdf) {
  const blob = await gerarPdfServico(servico, itens, opcoes);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = nomeArquivoRelatorio(servico); document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
