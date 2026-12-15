import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Building2, Clock, LogOut } from "lucide-react";
import { useAuthPortal } from "@/portal/auth";
import { botaoPrimario, botaoSecundario, Cartao, Selo } from "@/components/portal/ui";

export const Route = createFileRoute("/portal/vincular")({
  component: Vincular,
});

const mascara = (v: string) => {
  const d = v.replace(/\D/g, "").slice(0, 14);
  return d.replace(/^(\d{2})(\d)/, "$1.$2").replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3").replace(/\.(\d{3})(\d)/, ".$1/$2").replace(/(\d{4})(\d)/, "$1-$2");
};

function Vincular() {
  const { session, vinculos, solicitarVinculo, sair } = useAuthPortal();
  const nav = useNavigate();
  const [cnpj, setCnpj] = useState("");
  const [tel, setTel] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setEnviando(true); setErro(null);
    const r = await solicitarVinculo(cnpj, tel || undefined);
    setEnviando(false);
    if (r.erro) setErro(r.erro);
    else if (r.status === "aprovado") nav({ to: "/portal" });
    else setCnpj("");
  }

  const pendentes = vinculos.filter(v => v.status === "pendente");

  return (
    <div className="mx-auto flex min-h-[100dvh] w-full max-w-md flex-col justify-center gap-5 p-6">
      <div>
        <h1 className="text-xl font-bold text-gray-900">Vincule o seu condomínio</h1>
        <p className="mt-1 text-sm text-gray-500">Informe o CNPJ para acessar os serviços e documentos. Conectado como <b>{session?.user.email}</b>.</p>
      </div>

      <form onSubmit={enviar} className="space-y-3">
        <div>
          <label className="label-field" htmlFor="cnpj">CNPJ do condomínio</label>
          <input id="cnpj" inputMode="numeric" required value={cnpj} onChange={e => setCnpj(mascara(e.target.value))} className="input-field" placeholder="00.000.000/0000-00" />
        </div>
        <div>
          <label className="label-field" htmlFor="tel">Telefone de contato (opcional)</label>
          <input id="tel" inputMode="tel" autoComplete="tel" value={tel} onChange={e => setTel(e.target.value)} className="input-field" placeholder="(21) 99999-9999" />
        </div>
        {erro && <p className="text-sm text-red-500" role="alert">{erro}</p>}
        <button disabled={enviando} className={botaoPrimario + " w-full"}><Building2 className="h-4 w-4" /> {enviando ? "Enviando..." : "Vincular CNPJ"}</button>
      </form>

      {pendentes.length > 0 && (
        <Cartao>
          <div className="flex items-start gap-3">
            <Clock className="mt-0.5 h-4 w-4 flex-shrink-0 text-amber-500" />
            <div className="text-sm text-gray-600">
              <p className="font-medium text-gray-900">Pedido em análise <Selo tom="amarelo">Pendente</Selo></p>
              <p className="mt-1">A equipe da Portibras confere o vínculo e libera o acesso. Você recebe um aviso por e-mail.</p>
              <ul className="mt-2 space-y-0.5 text-xs text-gray-500">{pendentes.map(p => <li key={p.id}>CNPJ {mascara(p.cnpj)}</li>)}</ul>
            </div>
          </div>
        </Cartao>
      )}

      <button onClick={sair} className={botaoSecundario + " self-start"}><LogOut className="h-4 w-4" /> Sair</button>
    </div>
  );
}
