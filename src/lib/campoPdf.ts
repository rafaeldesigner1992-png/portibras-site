// PDF do Serviço de Campo (DTE). Funciona offline: usa as fotos guardadas no aparelho.
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { lerFotoLocal, listarItensLocais, calcularResumo, nomeMaterial, resumoCondenacoes, urlFoto, ITENS_NORMA, FOTOS_EXTRAS, normaIncompleta, type Item, type Servico, type TipoFoto } from "@/lib/campoOffline";

const VERDE: [number, number, number] = [26, 107, 47];

const blobParaDataUrl = (b: Blob) =>
  new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(b); });

async function foto(item: Item, tipo: TipoFoto): Promise<string | null> {
  try {
    const local = await lerFotoLocal(item.id, tipo);
    if (local) return await blobParaDataUrl(local);
    const campo = tipo === "antes" ? item.foto_antes : tipo === "depois" ? item.foto_depois : tipo === "inviabilidade" ? item.foto_inviabilidade : item.fotos_extra?.[tipo] ?? null;
    const url = await urlFoto(campo);
    if (!url) return null;
    const r = await fetch(url);
    return r.ok ? await blobParaDataUrl(await r.blob()) : null;
  } catch { return null; }
}

const dimensoes = (url: string) => new Promise<{ w: number; h: number }>(res => { const im = new Image(); im.onload = () => res({ w: im.naturalWidth || 4, h: im.naturalHeight || 3 }); im.onerror = () => res({ w: 4, h: 3 }); im.src = url; });

async function logo(): Promise<string | null> {
  try { const r = await fetch("/logo-portibras.png"); return r.ok ? await blobParaDataUrl(await r.blob()) : null; } catch { return null; }
}

const fmtData = (iso: string) => { const [y, m, d] = iso.slice(0, 10).split("-"); return `${d}/${m}/${y}`; };
const fmtHora = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "—");

export async function gerarPdfServico(servico: Servico, itensEntrada?: Item[]): Promise<Blob> {
  const itens = itensEntrada ?? (await listarItensLocais(servico.id));
  const resumo = calcularResumo(itens);
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 14;

  const lg = await logo();
  const cabecalho = () => {
    doc.setFillColor(...VERDE); doc.rect(0, 0, W, 18, "F");
    if (lg) { try { doc.addImage(lg, "PNG", M, 3, 30, 12, undefined, "FAST"); } catch { /* sem logo */ } }
    doc.setTextColor(255); doc.setFont("helvetica", "bold"); doc.setFontSize(11);
    doc.text(servico.tipo === "vistoria" ? "DTS · Vistoria Técnica" : "DTE · Documento Técnico de Execução", W - M, 11, { align: "right" });
    doc.setTextColor(0);
  };
  const rodape = () => {
    const n = doc.getNumberOfPages();
    for (let p = 1; p <= n; p++) {
      doc.setPage(p); doc.setFontSize(8); doc.setTextColor(120);
      doc.text(`PORTIBRAS · Portas corta-fogo · ${servico.cliente_nome}`, M, H - 7);
      doc.text(`Página ${p} de ${n}`, W - M, H - 7, { align: "right" });
    }
  };

  cabecalho();
  let y = 28;
  doc.setFont("helvetica", "bold"); doc.setFontSize(16); doc.setTextColor(...VERDE);
  doc.text(servico.cliente_nome, M, y, { maxWidth: W - 2 * M }); y += doc.splitTextToSize(servico.cliente_nome, W - 2 * M).length * 7;
  doc.setFont("helvetica", "normal"); doc.setFontSize(10); doc.setTextColor(60);
  if (servico.endereco) { doc.text(servico.endereco, M, y, { maxWidth: W - 2 * M }); y += doc.splitTextToSize(servico.endereco, W - 2 * M).length * 5; }
  y += 2;

  autoTable(doc, {
    startY: y, theme: "plain", styles: { fontSize: 9, cellPadding: 1.2 },
    columnStyles: { 0: { fontStyle: "bold", cellWidth: 38 } },
    body: [
      ["Data", fmtData(servico.data_servico)],
      ["Horário", `${servico.hora_inicio || "—"} às ${servico.hora_termino || "—"}`],
      ["Técnico responsável", servico.tecnico_nome || "—"],
      ...((servico.checklist ?? []).find(c => c.tipo === "padrao")?.valor ? [["Cor padrão das portas", (servico.checklist ?? []).find(c => c.tipo === "padrao")!.valor!]] : []),
      ["Acompanhante", servico.acompanhado ? servico.nome_acompanhante || "Sim" : "Sem acompanhante"],
      ["Descrição do serviço", servico.descricao || "—"],
    ],
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 4;

  // Resumo
  autoTable(doc, {
    startY: y,
    head: [servico.tipo === "vistoria" ? ["Portas", "Conformes", "Com ressalva", "Não conformes", "Condenações"] : ["Portas", "Manutenções", "Instalações", "Inviabilidades", "Condenações"]],
    body: [servico.tipo === "vistoria"
      ? [resumo.portas, itens.filter(i => i.teste_funcionamento === "Conforme").length, itens.filter(i => i.teste_funcionamento === "Com ressalva").length, itens.filter(i => i.teste_funcionamento === "Não conforme").length, resumo.condenacoes]
      : [resumo.portas, resumo.manutencao, resumo.execucoes, resumo.inviabilidades, resumo.condenacoes]],
    headStyles: { fillColor: VERDE }, styles: { halign: "center", fontSize: 10 },
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 4;

  const tabMat = (titulo: string, q: Record<string, number>, cor: [number, number, number]) => {
    const linhas = Object.entries(q).map(([k, v]) => [nomeMaterial(k), String(v)]);
    if (!linhas.length) return;
    autoTable(doc, { startY: y, head: [[titulo, "Qtd"]], body: linhas, headStyles: { fillColor: cor }, styles: { fontSize: 9 }, columnStyles: { 1: { halign: "center", cellWidth: 20 } } });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 4;
  };
  tabMat("Materiais aplicados", resumo.materiais, VERDE);
  tabMat("Materiais condenados", resumo.condenados, [180, 60, 40]);

  if ((servico.checklist ?? []).length) {
    autoTable(doc, {
      startY: y, head: [["Checklist", ""]], headStyles: { fillColor: [90, 90, 90] }, styles: { fontSize: 8.5, cellPadding: 1.2 },
      body: servico.checklist.filter(c => c.tipo !== "padrao").map(c => [c.tipo === "chegada" ? `Chegada comunicada — recebeu: ${c.valor || "—"}` : c.tipo === "acomp" ? `Acompanhamento: ${c.valor === "sim" ? `Sim, por ${c.por || "—"}` : c.valor === "nao" ? "Não" : "—"}` : c.texto, c.feito ? "Feito" : "Não marcado"]), columnStyles: { 1: { cellWidth: 28, halign: "center" } },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 4;
  }

  // Uma seção por porta
  for (let n = 0; n < itens.length; n++) {
    const it = itens[n];
    doc.addPage(); cabecalho(); y = 26;
    doc.setFont("helvetica", "bold"); doc.setFontSize(13); doc.setTextColor(...VERDE);
    const local = [it.bloco_ala && `Bloco/Ala ${it.bloco_ala}`, it.andar_coluna && `Andar ${it.andar_coluna}`, it.informativo_porta, it.tipo_referencia].filter(Boolean).join(" · ");
    doc.text(`Porta ${n + 1}${local ? " — " + local : ""}`, M, y); y += 6;
    doc.setFontSize(9); doc.setFont("helvetica", "normal"); doc.setTextColor(60);

    const linhas: string[][] = [];
    const vistoria = servico.tipo === "vistoria";
    linhas.push([vistoria ? "Situação" : "Execução", !it.execucao_possivel ? "Inviável" : vistoria ? it.teste_funcionamento || "—" : it.tipo_servico === "instalacao" ? "Instalação" : "Manutenção"]);
    if (!it.execucao_possivel) linhas.push(["Motivo", it.motivo_inviabilidade || "—"]);
    if (it.execucao_possivel) {
      if (!vistoria) {
        linhas.push(["Teste de funcionamento", it.teste_funcionamento || "—"]);
        linhas.push(["Antes / Depois", `${fmtHora(it.ts_antes)} / ${fmtHora(it.ts_depois)}`]);
      }
    }
    const mats = Object.entries(it.materiais ?? {}).filter(([, v]) => v > 0).map(([k, v]) => `${v}× ${nomeMaterial(k)}`).join(", ");
    if (mats) linhas.push(["Materiais aplicados", mats]);
    const cond = Object.entries(it.condenados ?? {}).filter(([, v]) => v > 0).map(([k, v]) => `${v}× ${nomeMaterial(k)}`).join(", ");
    if (servico.tipo === "vistoria" && !normaIncompleta(it.itens_norma)) {
      linhas.push(["Itens obrigatórios (NBR 11.742/26)", ITENS_NORMA.map(x => `${x.l}: ${it.itens_norma?.[x.k] ? "conforme" : "NÃO CONFORME"}`).join("  |  ")]);
    }
    if (cond) linhas.push(["Materiais condenados", cond]);
    if (it.motivo_falha) linhas.push(["Motivo da falha", it.motivo_falha]);
    if (it.solucao_proposta) linhas.push(["Solução proposta", it.solucao_proposta]);
    if (it.medida_largura || it.medida_altura) linhas.push(["Medidas (L × A × E)", `${it.medida_largura ?? "—"} × ${it.medida_altura ?? "—"} × ${it.medida_espessura ?? "—"}${it.cor ? " · " + it.cor : ""}`]);
    autoTable(doc, { startY: y, theme: "plain", styles: { fontSize: 9, cellPadding: 1.2 }, columnStyles: { 0: { fontStyle: "bold", cellWidth: 42 } }, body: linhas });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 4;

    const vist = servico.tipo === "vistoria";
    const fotosVist: [string, string | null][] = [];
    if (vist && it.teste_funcionamento && it.teste_funcionamento !== "Conforme") {
      fotosVist.push(["Foto da porta", await foto(it, "antes")]);
      const d1 = await foto(it, "depois"); if (d1) fotosVist.push(["Foto do defeito 1", d1]);
      for (const [n, t] of FOTOS_EXTRAS.entries()) { const e = await foto(it, t); if (e) fotosVist.push([`Foto do defeito ${n + 2}`, e]); }
    }
    if (vist && (it.condenados?.pintura_de_porta ?? 0) > 0) fotosVist.push([`Cor da porta${it.cor ? ": " + it.cor : ""}`, await foto(it, "cor")]);
    const fotos: [string, string | null][] = it.execucao_possivel
      ? (vist ? fotosVist : [["Antes", await foto(it, "antes")], ["Depois", await foto(it, "depois")]])
      : [["Evidência da inviabilidade", await foto(it, "inviabilidade")]];
    const colW = (W - 2 * M - 6) / 2;
    const muitas = fotos.length > 2;
    const imgH = muitas ? 62 : Math.min(95, H - y - 16);
    for (const [idx, [rot, img]] of fotos.entries()) {
      const col = idx % 2;
      if (col === 0 && idx > 0) {
        y += imgH + 10;
        if (y + imgH + 8 > H - 16) { doc.addPage(); cabecalho(); y = 26; }
      }
      const x = M + col * (colW + 6);
      doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.setTextColor(...VERDE); doc.text(rot, x, y);
      if (img) {
        // mantém a proporção da foto (sem esticar), centralizada na área
        const { w, h } = await dimensoes(img);
        const esc = Math.min(colW / w, imgH / h); const dw = w * esc, dh = h * esc;
        try { doc.addImage(img, "JPEG", x + (colW - dw) / 2, y + 2, dw, dh, undefined, "FAST"); } catch { /* imagem inválida */ }
      }
      else { doc.setDrawColor(210); doc.rect(x, y + 2, colW, imgH); doc.setFont("helvetica", "normal"); doc.setTextColor(150); doc.text("sem foto", x + colW / 2, y + imgH / 2, { align: "center" }); }
    }
  }

  const rcPdf = resumoCondenacoes(itens);
  if (rcPdf.length) {
    doc.addPage(); cabecalho();
    doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.setTextColor(...VERDE); doc.text("Resumo de condenações", M, 28);
    autoTable(doc, {
      startY: 32, head: [["Material", "Qtd.", "Portas"]], headStyles: { fillColor: VERDE }, styles: { fontSize: 9.5, cellPadding: 1.8 },
      body: rcPdf.map(r => [r.l, String(r.total), r.portas.join(", ")]), columnStyles: { 1: { cellWidth: 20, halign: "center" } },
    });
  }

  if (servico.observacoes) {
    doc.addPage(); cabecalho();
    doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.setTextColor(...VERDE); doc.text("Observações", M, 28);
    doc.setFont("helvetica", "normal"); doc.setFontSize(10); doc.setTextColor(40);
    doc.text(servico.observacoes, M, 36, { maxWidth: W - 2 * M });
  }

  rodape();
  return doc.output("blob");
}

export async function baixarPdfServico(servico: Servico, itens?: Item[]) {
  const blob = await gerarPdfServico(servico, itens);
  const nome = `${servico.tipo === "vistoria" ? "DTS" : "DTE"} ${servico.cliente_nome} ${fmtData(servico.data_servico).replace(/\//g, "-")}.pdf`.replace(/[^\p{L}\p{N} ._-]/gu, "");
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
