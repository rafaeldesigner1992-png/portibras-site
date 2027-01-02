import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { supabase } from "@/lib/supabase";
import { SELO_ISO, SELO_ROTARY } from "@/lib/campoSelosMocelin";
import { BANDEIRA_BR } from "@/lib/campoBandeiras";

const SAFE_URL = "https://transparencyreport.google.com/safe-browsing/search?url=portibras.com.br&hl=pt_BR";

export const Route = createFileRoute("/verificar")({
  component: Verificar,
  validateSearch: (s: Record<string, unknown>): { c?: string } => ({ c: typeof s.c === "string" ? s.c : undefined }),
  head: () => ({
    meta: [
      { title: "Consultar documento | PORTIBRAS" },
      { name: "description", content: "Confirme a autenticidade e a validade (garantia de 6 meses) de um DTE ou DTS emitido pela PORTIBRAS." },
    ],
  }),
});

type Res = { encontrado: boolean; tipo: "servico" | "vistoria"; registro: string; versao: number; data_servico: string; emitido_em: string; cliente_resumo: string; garantia_meses: number; valido_ate: string; valido: boolean };
const br = (iso: string) => new Date(iso.slice(0, 10) + "T00:00:00").toLocaleDateString("pt-BR");
// "Emitido em" vem com hora (UTC): converte para o horário de Brasília para não mostrar o dia seguinte quando emitido à noite.
const brEmissao = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

function Verificar() {
  const inicial = Route.useSearch().c ?? "";
  const [codigo, setCodigo] = useState(inicial);
  const [carregando, setCarregando] = useState(false);
  const [res, setRes] = useState<Res | null | "nao">(null);
  const [erro, setErro] = useState("");

  useEffect(() => { if (/^[0-9a-fA-F]{8}$/.test(inicial.trim())) void consultar(); /* vindo do QR Code */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function consultar(e?: React.FormEvent) {
    e?.preventDefault();
    const c = codigo.trim().toLowerCase();
    setErro(""); setRes(null);
    if (!/^[0-9a-f]{8}$/.test(c)) { setErro("O número do documento tem 8 letras/números (ex.: cb378ca4). Ele fica no rodapé de cada página do PDF."); return; }
    setCarregando(true);
    const { data, error } = await supabase.rpc("verificar_documento", { p_codigo: c });
    setCarregando(false);
    if (error) { setErro("Não foi possível consultar agora. Tente novamente em instantes ou fale com vendas@portibras.com.br."); return; }
    const linha = (Array.isArray(data) ? data[0] : data) as Res | undefined;
    setRes(linha?.encontrado ? linha : "nao");
  }

  return (
    <main className="mx-auto max-w-xl px-5 py-12 text-slate-800">
      <img src="/logo-portibras.png" alt="PORTIBRAS" className="mb-5 h-14 w-auto" />
      <p className="text-sm font-semibold uppercase tracking-wide text-emerald-700">PORTIBRAS Sistemas contra Incêndio</p>
      <h1 className="mt-1 text-3xl font-bold">Consultar documento</h1>
      <p className="mt-2 text-slate-600">Confirme se o seu DTE (execução de serviço) ou DTS (vistoria) é autêntico e se a garantia de 6 meses, contada da data do serviço, continua valendo.</p>

      <form onSubmit={consultar} className="mt-6">
        <label htmlFor="cod" className="text-sm font-semibold">Número do documento</label>
        <div className="mt-1 flex gap-2">
          <input id="cod" value={codigo} onChange={e => setCodigo(e.target.value)} placeholder="Ex.: cb378ca4" autoComplete="off" autoCapitalize="none" maxLength={12}
            className="h-12 min-w-0 flex-1 rounded-lg border border-slate-300 px-3 text-lg uppercase tracking-widest" />
          <button type="submit" disabled={carregando} className="h-12 rounded-lg bg-emerald-700 px-5 font-bold text-white disabled:opacity-50">{carregando ? "Consultando…" : "Consultar"}</button>
        </div>
        <p className="mt-1 text-xs text-slate-500">Está no rodapé de cada página do PDF, junto da sigla DTE ou DTS.</p>
      </form>

      {erro && <p className="mt-5 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{erro}</p>}
      {res === "nao" && <p className="mt-5 rounded-lg bg-red-50 p-4 text-sm text-red-800"><b>Documento não encontrado.</b> Confira o número. Se estiver correto, entre em contato: vendas@portibras.com.br.</p>}
      {res && res !== "nao" && (
        <section className={`mt-5 rounded-xl border-2 p-5 ${res.valido ? "border-emerald-600 bg-emerald-50" : "border-red-500 bg-red-50"}`}>
          <p className={`text-xl font-bold ${res.valido ? "text-emerald-800" : "text-red-700"}`}>{res.valido ? "✓ Documento autêntico e dentro da validade" : "Documento autêntico, mas com a validade vencida"}</p>
          <dl className="mt-3 space-y-1.5 text-sm">
            <div className="flex justify-between gap-3"><dt className="text-slate-500">Documento</dt><dd className="font-semibold">{res.tipo === "vistoria" ? "DTS · Documento Técnico de Vistoria" : "DTE · Documento Técnico de Execução"} · nº {res.registro.toUpperCase()}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-slate-500">Cliente</dt><dd className="font-semibold">{res.cliente_resumo}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-slate-500">Data do serviço</dt><dd className="font-semibold">{br(res.data_servico)}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-slate-500">Emitido em</dt><dd className="font-semibold">{brEmissao(res.emitido_em)} (versão {res.versao})</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-slate-500">Garantia / validade</dt><dd className="font-semibold">{res.garantia_meses} meses · até {br(res.valido_ate)}</dd></div>
          </dl>
          {!res.valido && <p className="mt-3 text-sm text-red-800">Para renovar a manutenção e a vistoria periódica das portas corta-fogo, fale com vendas@portibras.com.br.</p>}
        </section>
      )}
      <section className="mt-8 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
        <p className="font-bold">Fique atento</p>
        <p className="mt-1">Somente a PORTIBRAS emite documentos com este sistema de verificação. Nenhum documento emitido por outra empresa é atestado por nós.</p>
        <p className="mt-1">Se alguma empresa disser que é associada ou filial da PORTIBRAS, confira aqui o código do documento que ela emitiu. Sem consulta válida, desconfie.</p>
      </section>

      <section className="mt-6 flex items-center gap-4 rounded-2xl bg-slate-100 p-4">
        <div className="flex h-24 w-24 flex-shrink-0 flex-col items-center justify-center rounded-full border-4 border-[#7fe0c7] bg-[#0f6b5b] text-white">
          <span className="text-[9px] font-bold">GARANTIA</span><span className="text-3xl font-extrabold leading-none">6</span><span className="text-[10px] font-bold">MESES</span>
        </div>
        <div>
          <p className="font-bold text-[#0f3d36]">Garantia PORTIBRAS de 6 meses</p>
          <p className="text-xs text-slate-600">Contada da data do serviço, conforme consta no documento (DTE ou DTS). Confirme a validade pelo número do documento.</p>
        </div>
      </section>

      <section className="mt-6 rounded-2xl bg-[#0f3d36] p-5 text-white">
        <div className="flex items-start gap-4">
          <div className="rounded-xl bg-white p-2"><img src="/logo-portibras.png" alt="PORTIBRAS" className="h-10 w-auto" /></div>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#7fe0c7]">Autorização para execução de serviços</p>
            <p className="mt-1 text-lg font-bold">Empresa autorizada pela MOCELIN</p>
          </div>
          <div className="flex-shrink-0 rounded-xl border border-[#7fe0c7]/60 bg-[#0f6b5b] px-3 py-2 text-center">
            <p className="text-2xl font-extrabold leading-none">38+</p>
            <p className="mt-1 text-[8px] font-bold leading-tight text-[#cff5ea]">ANOS DE MERCADO<br />MOCELIN</p>
          </div>
        </div>
        <p className="mt-3 text-sm text-[#cff5ea]">A PORTIBRAS é autorizada pela MOCELIN, fabricante de portas corta-fogo com mais de 38 anos de mercado, a executar a instalação e a manutenção de portas corta-fogo.</p>
      </section>

      <section className="mt-4 rounded-2xl bg-slate-100 p-4">
        <p className="text-[10px] font-bold uppercase tracking-wider text-[#0f6b5b]">Certificações do fabricante Mocelin</p>
        <div className="mt-2 flex items-center justify-center gap-4">
          <img src={SELO_ISO} alt="Selo ISO do fabricante" className="h-20 w-auto" />
          <img src={SELO_ROTARY} alt="Selo Rotary do fabricante" className="h-20 w-auto" />
        </div>
      </section>

      <section className="mt-4 flex items-center gap-4 rounded-2xl bg-slate-100 p-4">
        <img src={BANDEIRA_BR} alt="Bandeira do Brasil" className="h-14 w-20 flex-shrink-0 border border-slate-300 object-cover" />
        <div>
          <p className="font-bold text-[#0f3d36]">Atendimento em todo o território nacional</p>
          <p className="text-xs text-slate-500">Portas corta-fogo em qualquer estado do Brasil</p>
        </div>
      </section>

      <section className="mt-6 rounded-xl border border-slate-200 p-4 text-sm">
        <p className="font-semibold">Site verificado pelo Google Navegação Segura</p>
        <p className="mt-1 text-slate-600">Confira você mesmo a situação de segurança de portibras.com.br no relatório público do Google.</p>
        <a href={SAFE_URL} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block font-semibold text-emerald-700 underline">Ver relatório do Google</a>
      </section>

      <p className="mt-8 text-xs text-slate-500">Por sigilo, mostramos só o nome resumido do cliente. Esta consulta não exibe fotos, endereço nem valores.</p>
    </main>
  );
}
