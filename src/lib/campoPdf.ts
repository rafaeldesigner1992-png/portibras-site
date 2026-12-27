// PDF do Serviço de Campo. Funciona offline: usa as fotos guardadas no aparelho.
// Serviço  → D.T.E. – Documento Técnico de Execução (modelo DTE da PORTIBRAS)
// Vistoria → Relatório técnico / DTS (modelo Relatório técnico da PORTIBRAS)
// Tudo aqui é determinístico: só imprime o que foi registrado no formulário, sem texto gerado por IA e sem arredondar medidas.
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { lerFotoLocal, listarItensLocais, nomeMaterial, resumoCondenacoes, urlFoto, ITENS_NORMA, FOTOS_EXTRAS, normaIncompleta, type Item, type Servico, type TipoFoto } from "@/lib/campoOffline";

export const NORMA = "NBR 11.742/18";   // texto do modelo; para mudar o ano da norma em todos os relatórios, altere aqui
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
const local = (it: Item) => [it.bloco_ala, it.andar_coluna, it.tipo_referencia].map(v => (v ?? "").trim()).filter(Boolean).join(" - ");
const temCond = (it: Item) => Object.values(it.condenados ?? {}).some(v => v > 0);
const condTotal = (it: Item) => !it.execucao_possivel && (it.motivo_inviabilidade ?? "").toLowerCase().startsWith("condenação total");

type Y = { lastAutoTable: { finalY: number } };
const fimTab = (doc: jsPDF) => (doc as unknown as Y).lastAutoTable.finalY;

export async function gerarPdfServico(servico: Servico, itensEntrada?: Item[], opcoes: OpcoesPdf = {}): Promise<Blob> {
  const itens = itensEntrada ?? (await listarItensLocais(servico.id));
  const vistoria = servico.tipo === "vistoria";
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
        [{ content: "Materiais Utilizados na Execução", styles: { fillColor: AZUL, textColor: 255, fontStyle: "bold" } }, utilizados.length ? utilizados.map(x => `• ${x}`).join(" ") : "—"],
        [{ content: "Materiais Condenados / Para Substituição", styles: { fillColor: VERM, textColor: 255, fontStyle: "bold" } }, { content: listaMat(condenados).length ? listaMat(condenados).map(x => `• ${x}`).join(" ") : "—", styles: { fillColor: VERM, textColor: 255 } }],
      ],
      columnStyles: { 0: { cellWidth: LARG * 0.42 } },
    });
    y = fimTab(doc) + 6;

    // 6. Condenações (resumo por material + portas)
    barra("6. DAS CONDENAÇÕES");
    {
      const linhas = resumoCond.length ? resumoCond.map(r => `${r.total} – ${r.l} – ${r.portas.join(" ")}`) : ["Nenhuma condenação registrada."];
      doc.setFontSize(8.5); doc.setFont("helvetica", "normal");
      const quebradas = linhas.flatMap(l => doc.splitTextToSize(l, LARG - 4) as string[]);
      const h = 9 + quebradas.length * 4.2; garantir(h + 4);
      doc.setDrawColor(0); doc.rect(M, y, LARG, h);
      doc.setFont("helvetica", "bold"); doc.setTextColor(...NAVY); doc.text("RESUMO TOTAL DE MATERIAIS PARA ORÇAMENTO:", M + 2, y + 4.2);
      doc.setFont("helvetica", "normal"); doc.setTextColor(20);
      let yy = y + 8.4; for (const l of quebradas) { doc.text(l, M + 2, yy); yy += 4.2; }
      y += h + 4.5;
    }

    // 7. Relatório completo
    barra("7. RELATÓRIO COMPLETO DE EXECUÇÃO");
    y += 3;
    const cw = LARG / 3, FH = 56;
    for (const [n, it] of itens.entries()) {
      const c1: [string, string][] = [["Bloco / Ala:", it.bloco_ala ?? ""], ["Andar / Col:", it.andar_coluna ?? ""], ["Tipo:", it.tipo_referencia ?? ""], ...(it.informativo_porta ? [["Informativo:", it.informativo_porta] as [string, string]] : []), ["Foi possível Executar o serviço:", it.execucao_possivel ? "Sim" : "Não"]];
      const ok = (it.teste_funcionamento ?? "") === "OK";
      const c2: [string, string, ([number, number, number] | undefined)?][] = it.execucao_possivel
        ? [["Serviço:", it.tipo_servico === "instalacao" ? "Instalação" : "Manutenção"], ["Teste Funcionamento:", it.teste_funcionamento ?? "", ok ? VERDE : VERM], ["Motivo Falha:", it.motivo_falha ?? ""], ["Solução:", it.solucao_proposta ?? ""]]
        : [["Serviço:", it.tipo_servico === "instalacao" ? "Instalação" : "Manutenção"], ["Status Visita:", "Não"]];
      const c3: [string, string, ([number, number, number] | undefined)?][] = [];
      if (it.execucao_possivel) c3.push(["Confirmação:", ok ? "Confirmo que todos os testes mecânicos e de fechamento automático foram realizados com sucesso." : "Informo que ainda há problemas a serem resolvidos nesta porta"]);
      else c3.push(["Motivo:", it.motivo_inviabilidade ?? ""]);
      c3.push(["Condenados:", listaMat(it.condenados).join(", "), undefined]);
      const hCol = (lista: { r: string; v: string }[], w: number) => lista.reduce((a, x) => a + alturaRot(w - 4, x.r, x.v), 0);
      const h1 = hCol(c1.map(([r, v]) => ({ r, v })), cw), h2 = hCol(c2.map(([r, v]) => ({ r, v })), cw), h3 = hCol(c3.map(([r, v]) => ({ r, v })), cw);
      const hCorpo = Math.max(h1, h2, h3) + 3;
      garantir(7 + hCorpo + 6 + FH + 4);
      // cabeçalho
      doc.setFillColor(...NAVY); doc.rect(M, y, LARG, 6, "F");
      doc.setTextColor(255); doc.setFont("helvetica", "bold"); doc.setFontSize(8);
      ["IDENTIFICAÇÃO DA PORTA", "DIAGNÓSTICO / SOLUÇÃO", "EXECUTADO / CONDENADO"].forEach((t, i) => doc.text(t, M + cw * i + cw / 2, y + 4, { align: "center" }));
      y += 6;
      // corpo
      doc.setFillColor(...AZUL_CLARO); doc.rect(M, y, cw, hCorpo, "F");
      doc.setDrawColor(0); doc.setLineWidth(0.2); doc.rect(M, y, LARG, hCorpo); doc.line(M + cw, y, M + cw, y + hCorpo); doc.line(M + 2 * cw, y, M + 2 * cw, y + hCorpo);
      let a = y + 4.5; for (const [r, v] of c1) a = rot(M + 2, a, cw - 4, r, v);
      a = y + 4.5; for (const [r, v, cor] of c2) a = rot(M + cw + 2, a, cw - 4, r, v, cor);
      a = y + 4.5; for (const [r, v] of c3) a = rot(M + 2 * cw + 2, a, cw - 4, r, v, r === "Condenados:" ? VERM : undefined, r === "Condenados:" ? VERM : NAVY);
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
    y = 16;
    doc.setFont("helvetica", "bold"); doc.setFontSize(26); doc.setTextColor(...P1); doc.text("RELATÓRIO TÉCNICO", M, y + 10);
    doc.setFillColor(...P3); doc.roundedRect(M, y + 14, 26, 1.4, 0.7, 0.7, "F");
    desenharLogo(W - M, y - 3, 62, 22, "r");
    doc.setFont("helvetica", "bold"); doc.setFontSize(8.5); doc.setTextColor(...P2); doc.text(NORMA, W - M, y + 24, { align: "right" });
    y += 32;
    doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(20);
    { const a = "Vistoria realizada no dia ", b = fmtData(servico.data_servico); doc.setFont("helvetica", "bold"); const wb = doc.getTextWidth(b); doc.setFont("helvetica", "normal"); const wa = doc.getTextWidth(a); doc.text(a, W - M - wa - wb, y); doc.setFont("helvetica", "bold"); doc.text(b, W - M - wb, y); }
    y += 3;
    // caixa "Aos Cuidados"
    const nomeCnpj = `${servico.cliente_nome}${opcoes.cnpj ? ` | ${opcoes.cnpj}` : ""}`;
    doc.setFont("helvetica", "bold"); doc.setFontSize(11);
    const lNome = doc.splitTextToSize(nomeCnpj, LARG - 6) as string[];
    doc.setFont("helvetica", "normal"); doc.setFontSize(8.5);
    const lEnd = servico.endereco ? (doc.splitTextToSize(servico.endereco, LARG - 6) as string[]) : [];
    const hVerde = 8 + lNome.length * 5 + lEnd.length * 4;
    doc.setFillColor(...P1); doc.roundedRect(M, y, LARG, hVerde, 3, 3, "F");
    doc.setTextColor(255); doc.setFontSize(8.5); doc.text("Aos Cuidados", M + 3, y + 4.5);
    doc.setFont("helvetica", "bold"); doc.setFontSize(11); lNome.forEach((l, i) => doc.text(l, M + 3, y + 9.5 + i * 5));
    doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); lEnd.forEach((l, i) => doc.text(l, M + 3, y + 9.5 + lNome.length * 5 + i * 4 - 0.5));
    y += hVerde + 4;
    const intro = [["Dobradiças", " - mínimo obrigatório, estado de conservação e funcionamento."], ["Fechadura ou barra", " - mínimo obrigatório, estado de conservação e funcionamento."], ["Sinalização", " - mínimo obrigatório, estado de conservação e funcionamento."], ["Folha da porta e Contramarco", " - estado de conservação e funcionamento."]];
    doc.setDrawColor(...P4); doc.setLineWidth(0.4); doc.roundedRect(M, y, LARG, 34, 3, 3, "S");
    doc.setTextColor(20); doc.setFont("helvetica", "normal"); doc.setFontSize(9.5);
    doc.text(doc.splitTextToSize(`Todo processo de vistoria realizada seguiu todos os padrões de funcionamento concernente à norma ${NORMA}. Considerando:`, LARG - 6), M + 3, y + 5);
    intro.forEach(([b, t], i) => { const yy = y + 17 + i * 5; doc.setFont("helvetica", "bold"); const wb = doc.getTextWidth(b); doc.text(b, M + 10, yy); doc.setFont("helvetica", "normal"); doc.text(t, M + 10 + wb, yy); });
    y += 40;
    // obrigatoriedades
    doc.setDrawColor(...P4); doc.setFillColor(...VERDE_CLARO); doc.setLineWidth(0.4); doc.roundedRect(M, y, LARG, 40, 3, 3, "FD");
    doc.setFont("helvetica", "bold"); doc.setFontSize(9.5); doc.setTextColor(20); doc.text("Salientamos que as obrigatoriedades normativas são:", M + 3, y + 5);
    doc.setFont("helvetica", "normal"); doc.setFontSize(8);
    doc.text("5.1.5.1 São considerados ferragens obrigatórias das portas corta-fogo de uma folha os seguintes componentes:", M + 8, y + 10);
    doc.text("a) dobradiças: três iguais por folha, no mínimo;", M + 12, y + 15);
    doc.text(doc.splitTextToSize("b) fechadura específica para porta corta-fogo, dotada de maçaneta de alavanca ou barra antipânico, conforme a NBR 11785;", LARG - 18), M + 12, y + 19.5);
    doc.text("c) dispositivo de fechamento automático de folha, incorporado ou não à dobradiça.", M + 12, y + 28);
    doc.setFont("helvetica", "italic"); doc.setTextColor(...VERDE);
    doc.text(doc.splitTextToSize("Certifique-se de estar em conformidade com a norma, para que não tenham complicações futuras com relação a seguro ou mesmo implicações legais.", LARG - 8), M + 4, y + 34);
    y += 46;
    doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(20);
    doc.text(`Vistoria realizada pelo técnico: ${servico.tecnico_nome || ""}`, W - M, y, { align: "right" });
    y += 9;
    // Resumo
    doc.setFillColor(...P2); doc.roundedRect(M, y, 31, 9.5, 2.5, 2.5, "F"); doc.setTextColor(255); doc.setFont("helvetica", "bold"); doc.setFontSize(18); doc.text("Resumo", M + 1.5, y + 7);
    doc.setTextColor(...VERDE); doc.text("da vistoria", M + 33, y + 7);
    y += 15;
    doc.setFont("helvetica", "normal"); doc.setFontSize(9.5); doc.setTextColor(20);
    { const p = ["No dia ", fmtData(servico.data_servico), " foi realizada a vistoria em um total de ", String(itens.length), " portas corta fogo."];
      let x = M; p.forEach((t, i) => { doc.setFont("helvetica", i === 1 || i === 3 ? "bold" : "normal"); doc.text(t, x, y); x += doc.getTextWidth(t); }); }
    y += 5; doc.setFont("helvetica", "normal"); doc.text("Temos os seguintes números:", M, y); y += 8;
    doc.setFont("helvetica", "bold"); doc.setTextColor(...VERDE); doc.text("Quadro geral de trocas e serviços a serem executados:", M, y);
    doc.setDrawColor(...VERDE); doc.setLineWidth(0.2); doc.line(M, y + 1, M + doc.getTextWidth("Quadro geral de trocas e serviços a serem executados:"), y + 1);
    y += 3;
    const r = resumoMat(itens);
    const manut = itens.filter(i => i.execucao_possivel && !((i.condenados?.porta_corta_fogo ?? 0) > 0) && !((i.condenados?.contramarco ?? 0) > 0)).length;
    const quadro = [`Manutenção: ${manut}`, ...Object.entries(r.condenados).map(([k, v]) => `${nomeMaterial(k)}: ${v}`)].map(x => `• ${x}`).join(" ");
    doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(20);
    const lq = doc.splitTextToSize(quadro, LARG - 6) as string[];
    doc.setLineDashPattern([1.2, 1.2], 0); doc.setDrawColor(...P3); doc.roundedRect(M, y, LARG, 5 + lq.length * 4.2, 2.5, 2.5, "S"); doc.setLineDashPattern([], 0);
    lq.forEach((l, i) => doc.text(l, M + 3, y + 4.5 + i * 4.2));
    y += 5 + lq.length * 4.2 + 10;

    // Medidas
    const trocas = itens.filter(i => (i.condenados?.porta_corta_fogo ?? 0) > 0 || (i.condenados?.contramarco ?? 0) > 0);
    garantir(14);
    doc.setFont("helvetica", "bold"); doc.setFontSize(13); doc.setTextColor(30); doc.text("Resumo de medidas das portas evidenciadas para troca:", W / 2, y, { align: "center" });
    y += 8;
    if (!trocas.length) { doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(...CINZA); doc.text("Nenhuma porta com troca de folha ou de contramarco.", M, y); y += 8; }
    for (const it of trocas) {
      garantir(16);
      const espec = [(it.condenados?.porta_corta_fogo ?? 0) > 0 ? `Trocar ${String(it.condenados.porta_corta_fogo ?? 0).padStart(2, "0")} folha` : "", (it.condenados?.contramarco ?? 0) > 0 ? "Contramarco" : ""].filter(Boolean).join(" · ");
      doc.setFontSize(8.5);
      let yy = rot(M, y, LARG, "Local:", `${local(it) || "—"}  |  Especificação: ${espec}`, undefined, VERDE_ESC);
      const dim = [med(it.medida_largura) && `${med(it.medida_largura)} (L)`, med(it.medida_altura) && `${med(it.medida_altura)} (A)`, med(it.medida_espessura) && `${med(it.medida_espessura)} (E)`].filter(Boolean).join(" x ");
      yy = rot(M, yy, LARG, "Medida Porta:", `Dimensões: ${dim || "—"}${it.cor ? `  |  Cor: ${it.cor}` : ""}`, undefined, VERDE_ESC);
      doc.setTextColor(150); doc.setFont("helvetica", "normal"); doc.text("-------------------------------------------", M, yy);
      y = yy + 5;
    }

    // Referência
    y += 2; garantir(46);
    doc.setFillColor(...P1); doc.roundedRect(M, y, 85, 7, 2.5, 2.5, "F"); doc.setTextColor(255); doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.text("Referência para leitura do documento:", M + 3, y + 4.8);
    y += 12; doc.setTextColor(20); doc.setFontSize(9); doc.text("Tipo de porta:", M, y); y += 5;
    for (const [b, t] of [["Externa:", " São as portas localizadas nos acessos aos apartamentos, elevadores, halls e áreas externas."], ["Interna:", " São as portas localizadas na parte interna nas escadas de emergência."], ["Única:", " É quando só há uma porta para andar."], ["Extra:", " Se refere às portas que não se enquadram em “Externas” e “Internas”."], ["Acesso:", " São as portas de acesso a ambientes técnicos, terraços, e áreas industriais."]]) {
      doc.setFont("helvetica", "bold"); const wb = doc.getTextWidth(b); doc.text(b, M + 8, y); doc.setFont("helvetica", "normal"); doc.text(t, M + 8 + wb, y); y += 4.6;
    }
    y += 8; doc.setDrawColor(190); doc.line(M, y, W - M, y); y += 10;
    doc.setFont("helvetica", "bold"); doc.setFontSize(20); doc.setTextColor(...P0); doc.text("Detalhamento da vistoria:", M, y); y += 8;

    const c1w = 34, c2w = 50, c3w = 42, c4w = LARG - c1w - c2w - c3w;
    const NAVYV: [number, number, number] = [0, 0, 0];
    for (const it of itens) {
      const cond = temCond(it);
      const sit = it.teste_funcionamento ?? "";
      const info: string[] = [];
      if (!cond && (sit === "Conforme" || sit === "Com ressalva" || !sit) && !it.motivo_falha && !it.solucao_proposta) info.push(`Porta apresenta viabilidade funcional para realizar a manutenção preventiva dos materiais existentes. (Ref: ${NORMA})`);
      else { if (it.motivo_falha) info.push(it.motivo_falha); if (it.solucao_proposta) info.push(`Solução proposta: ${it.solucao_proposta}`); if (!info.length) info.push("Porta com materiais condenados."); info[info.length - 1] += ` (Ref: ${NORMA})`; }
      const visto: string[] = [`Situação: ${sit || "—"}`];
      const dimTxt = [med(it.medida_largura) && `${med(it.medida_largura)} (L)`, med(it.medida_altura) && `${med(it.medida_altura)} (A)`, med(it.medida_espessura) && `${med(it.medida_espessura)} (E)`].filter(Boolean).join(" x ");
      for (const [k, q] of Object.entries(it.condenados ?? {})) {
        if (!(q > 0)) continue;
        let t = `• ${nomeMaterial(k)} (${q} un)`;
        if ((k === "porta_corta_fogo" || k === "contramarco") && dimTxt) t += ` - Medida: Dimensões: ${dimTxt}`;
        if (k === "pintura_de_porta" && it.cor) t += ` - Cor: ${it.cor}`;
        visto.push(t);
      }
      doc.setFontSize(8.5); doc.setFont("helvetica", "normal");
      const lInfo = doc.splitTextToSize(info.join(" | "), c2w - 8) as string[];
      const lVisto = visto.flatMap(v => doc.splitTextToSize(v, c3w - 8) as string[]);
      const hLinha = Math.max(12.5 + 3 * 10.5 - 4, 14 + ITENS_NORMA.length * 8.6, 11 + lInfo.length * 4.1 + 4, 11 + lVisto.length * 4.1 + 4);
      // fotos
      const fotos: [string, string | null][] = [];
      if (sit && sit !== "Conforme") {
        const f0 = await foto(it, "antes"); if (f0) fotos.push(["Foto da porta", f0]);
        const d1 = await foto(it, "depois"); if (d1) fotos.push(["Foto do defeito 1", d1]);
        for (const [i, t] of FOTOS_EXTRAS.entries()) { const e = await foto(it, t); if (e) fotos.push([`Foto do defeito ${i + 2}`, e]); }
      }
      if ((it.condenados?.pintura_de_porta ?? 0) > 0) { const fc = await foto(it, "cor"); if (fc) fotos.push([`Cor da porta${it.cor ? `: ${it.cor}` : ""}`, fc]); }
      const colF = (LARG - c1w) / 3, FHV = 46;
      // linhas do cartão: texto, título "Evidência fotográfica" e uma linha para cada par de fotos
      type Linha = { t: "txt" | "evt" | "foto"; h: number; k?: number };
      const linhas: Linha[] = [{ t: "txt", h: hLinha }];
      if (fotos.length) { linhas.push({ t: "evt", h: 10 }); for (let k = 0; k < fotos.length; k += 3) linhas.push({ t: "foto", h: FHV + 9, k }); }
      const RAIO = 3;
      const corSit = sit === "Não conforme" ? VERM : sit === "Com ressalva" ? ([176, 112, 0] as [number, number, number]) : P2;
      let n = 0;
      while (n < linhas.length) {
        garantir(linhas[n].h + (linhas[n].t === "evt" && linhas[n + 1] ? linhas[n + 1].h : 0));
        let altSeg = 0, fim = n;
        while (fim < linhas.length && y + altSeg + linhas[fim].h <= H - 18) { altSeg += linhas[fim].h; fim++; }
        if (fim === n) { altSeg = linhas[n].h; fim = n + 1; }
        if (fim > n + 1 && linhas[fim - 1].t === "evt") { altSeg -= linhas[fim - 1].h; fim--; }   // título das fotos nunca fica sozinho no fim da página
        // cartão arredondado, com a coluna de identificação mesclada na lateral esquerda
        doc.setFillColor(255, 255, 255); doc.roundedRect(M, y, LARG, altSeg, RAIO, RAIO, "F");
        doc.setFillColor(...P1); doc.roundedRect(M, y, c1w + 2 * RAIO, altSeg, RAIO, RAIO, "F");
        doc.setFillColor(255, 255, 255); doc.rect(M + c1w, y + 0.2, 2 * RAIO + 1, altSeg - 0.4, "F");
        doc.setDrawColor(...P2); doc.setLineWidth(0.35); doc.roundedRect(M, y, LARG, altSeg, RAIO, RAIO, "S");
        // identificação (esquerda)
        doc.setFont("helvetica", "bold"); doc.setFontSize(7); doc.setTextColor(...P4); doc.text("IDENTIFICAÇÃO", M + 4, y + 6.5);
        let yy = y + 12.5;
        for (const [r2, v] of [["Bloco", it.bloco_ala ?? ""], ["Andar/Col", it.andar_coluna ?? ""], ["Tipo", it.tipo_referencia ?? ""]] as [string, string][]) {
          doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.setTextColor(...P4); doc.text(r2.toUpperCase(), M + 4, yy);
          doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(255, 255, 255); doc.text(doc.splitTextToSize(v || "—", c1w - 8)[0] ?? "—", M + 4, yy + 4.4);
          yy += 10.5;
        }
        let ly = y;
        for (let q = n; q < fim; q++) {
          const ln = linhas[q];
          const x0 = M + c1w;
          if (ln.t === "txt") {
            doc.setFont("helvetica", "bold"); doc.setFontSize(7); doc.setTextColor(...P3);
            doc.text("INFORMAÇÃO TÉCNICA", x0 + 4, ly + 7); doc.text("O QUE FOI VISUALIZADO", x0 + c2w + 4, ly + 7); doc.text("ITENS OBRIGATÓRIOS", x0 + c2w + c3w + 4, ly + 7);
            doc.setDrawColor(...P5); doc.setLineWidth(0.3); doc.line(x0 + c2w, ly + 4, x0 + c2w, ly + ln.h - 4); doc.line(x0 + c2w + c3w, ly + 4, x0 + c2w + c3w, ly + ln.h - 4);
            // 4ª coluna: conforme / não conforme de cada item obrigatório da norma
            { const compl = !normaIncompleta(it.itens_norma); let qy = ly + 13;
              for (const x of ITENS_NORMA) {
                const v = it.itens_norma?.[x.k];
                doc.setFont("helvetica", "normal"); doc.setFontSize(7.5); doc.setTextColor(...P0);
                doc.text(doc.splitTextToSize(x.l, c4w - 9)[0] ?? x.l, x0 + c2w + c3w + 4, qy);
                const ok = compl ? v !== false : null;
                const cor: [number, number, number] = ok === null ? CINZA : ok ? P2 : VERM;
                doc.setFillColor(...cor); doc.circle(x0 + c2w + c3w + 5.2, qy + 3.2, 1, "F");
                doc.setFont("helvetica", "bold"); doc.setFontSize(8); doc.setTextColor(...cor); doc.text(ok === null ? "Não avaliado" : ok ? "Conforme" : "Não conforme", x0 + c2w + c3w + 8, qy + 4);
                qy += 8.6;
              } }
            doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor(...P0);
            lInfo.forEach((l, i) => doc.text(l, x0 + 4, ly + 12 + i * 4.1));
            lVisto.forEach((l, i) => {
              if (i === 0 && l.startsWith("Situação:")) {
                doc.setFont("helvetica", "normal"); doc.setTextColor(...P0); doc.text("Situação: ", x0 + c2w + 4, ly + 12);
                const wS = doc.getTextWidth("Situação: "); doc.setFont("helvetica", "bold"); doc.setTextColor(...corSit); doc.text(l.slice("Situação: ".length), x0 + c2w + 4 + wS, ly + 12);
                doc.setFont("helvetica", "normal"); doc.setTextColor(...P0);
              } else doc.text(l, x0 + c2w + 4, ly + 12 + i * 4.1);
            });
          } else if (ln.t === "evt") {
            doc.setDrawColor(...P5); doc.setLineWidth(0.3); doc.line(x0 + 4, ly, M + LARG - 4, ly);
            doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.setTextColor(...P1); doc.text("Evidência fotográfica", x0 + 5, ly + 6.5);
            doc.setDrawColor(...P4); doc.setLineWidth(0.4); doc.line(x0 + 4, ly + 8.5, M + LARG - 4, ly + 8.5);
          } else {
            for (const j of [0, 1, 2]) {
              const f = fotos[(ln.k ?? 0) + j]; if (!f) continue;
              const x = x0 + j * colF;
              doc.setFont("helvetica", "bold"); doc.setFontSize(8); doc.setTextColor(...P2); doc.text(f[0], x + 3, ly + 4.5);
              await imagemNaCelula(f[1], x + 3, ly + 6, colF - 6, FHV, true);
            }
          }
          ly += ln.h;
        }
        y += altSeg; n = fim;
        if (n < linhas.length) novaPagina();
      }
      y += 6;
    }
    // Resumo de condenações (por material) ao final
    if (resumoCond.length) {
      garantir(20);
      doc.setFont("helvetica", "bold"); doc.setFontSize(13); doc.setTextColor(0); doc.text("Resumo de condenações:", M, y); y += 6;
      doc.setFont("helvetica", "normal"); doc.setFontSize(9);
      for (const rc of resumoCond) { const ls = doc.splitTextToSize(`${rc.total} – ${rc.l} – ${rc.portas.join(" ")}`, LARG) as string[]; garantir(ls.length * 4.4 + 1); ls.forEach(l => { doc.text(l, M, y); y += 4.4; }); }
      y += 4;
    }
  }

  if (obs) {
    garantir(24); y += 2;
    doc.setFont("helvetica", "bold"); doc.setFontSize(11); doc.setTextColor(...(vistoria ? ([0, 0, 0] as [number, number, number]) : NAVY)); doc.text("Observações gerais", M, y); y += 6;
    doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(30);
    for (const l of doc.splitTextToSize(obs, LARG) as string[]) { garantir(5); doc.text(l, M, y); y += 4.4; }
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
    for (const [k, v] of Object.entries(i.materiais ?? {})) if (v > 0) materiais[k] = (materiais[k] ?? 0) + v;
    for (const [k, v] of Object.entries(i.condenados ?? {})) if (v > 0) condenados[k] = (condenados[k] ?? 0) + v;
  }
  return { materiais, condenados, manutencao };
}

export async function baixarPdfServico(servico: Servico, itens?: Item[], opcoes?: OpcoesPdf) {
  const blob = await gerarPdfServico(servico, itens, opcoes);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = nomeArquivoRelatorio(servico); document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
