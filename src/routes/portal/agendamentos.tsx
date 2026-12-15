import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { CalendarPlus, Check } from "lucide-react";
import { Pagina, Cartao, Selo, Vazio, botaoPrimario } from "@/components/portal/ui";
import { type Agendamento } from "@/portal/dados";
import { usePortalDados } from "@/portal/dadosReais";
import { portal } from "@/lib/portalClient";

export const Route = createFileRoute("/portal/agendamentos")({
  component: Agendamentos,
});

function Agendamentos() {
  const dados = usePortalDados();
  const [local, setLocal] = useState<Agendamento[]>([]);
  const lista = [...dados.agendamentos, ...local];
  const [erro, setErro] = useState<string | null>(null);
  const [tipo, setTipo] = useState<Agendamento["tipo"]>("Serviço");
  const [data, setData] = useState("");
  const [obs, setObs] = useState("");
  const [enviado, setEnviado] = useState(false);

  async function solicitar(e: React.FormEvent) {
    e.preventDefault();
    if (!data) return;
    const [a, m, d] = data.split("-");
    setErro(null);
    if (!dados.demo) {
      // O pedido chega à equipe como um chamado, no mesmo atendimento do portal.
      const texto = `Solicitação de ${tipo.toLowerCase()} para ${d}/${m}/${a}. ${obs || "Sem observações."}`;
      const { error } = await portal!.rpc("iniciar_conversa", { p_cnpj: dados.cnpj, p_assunto: "Pedido de visita", p_texto: texto });
      if (error) { setErro("Não foi possível enviar o pedido agora. Tente novamente em instantes."); return; }
      await dados.recarregar();
    }
    setLocal(l => [...l, { id: `n${l.length}`, data: `${d}/${m}/${a}`, hora: "a combinar", tipo, status: "Solicitado", obs: obs || "Sem observações." }]);
    setData(""); setObs(""); setEnviado(true);
    setTimeout(() => setEnviado(false), 4000);
  }

  return (
    <Pagina titulo="Agendamentos" subtitulo="Veja as próximas visitas e peça uma nova data. A Portibras confirma o horário com você.">
      {lista.length === 0 && <Vazio texto="Nenhuma visita agendada. Use o formulário abaixo para pedir uma data." />}
      <div className="space-y-3">
        {lista.map(a => (
          <Cartao key={a.id}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-base font-semibold text-gray-900">{a.data} · {a.hora}</p>
              <div className="flex gap-2">
                <Selo tom="azul">{a.tipo}</Selo>
                <Selo tom={a.status === "Confirmado" ? "verde" : "amarelo"}>{a.status}</Selo>
              </div>
            </div>
            <p className="mt-1.5 text-sm text-gray-500">{a.obs}</p>
          </Cartao>
        ))}
      </div>

      <Cartao>
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-gray-900"><CalendarPlus className="h-4 w-4 text-[#1a6b2f] dark:text-[#5eea8a]" /> Solicitar uma visita</h2>
        <form onSubmit={solicitar} className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label-field">Tipo</label>
            <select value={tipo} onChange={e => setTipo(e.target.value as Agendamento["tipo"])} className="input-field">
              <option>Serviço</option><option>Vistoria</option><option>Retorno</option>
            </select>
          </div>
          <div>
            <label className="label-field">Data preferida</label>
            <input type="date" required value={data} onChange={e => setData(e.target.value)} className="input-field" />
          </div>
          <div className="sm:col-span-2">
            <label className="label-field">Observações</label>
            <textarea rows={3} value={obs} onChange={e => setObs(e.target.value)} className="input-field" placeholder="Ex.: acesso pela portaria, melhor período da manhã." />
          </div>
          <div className="sm:col-span-2 flex items-center gap-3">
            <button className={botaoPrimario}>Enviar pedido</button>
            {enviado && <span className="flex items-center gap-1 text-sm text-[#1a6b2f] dark:text-[#5eea8a]"><Check className="h-4 w-4" /> Pedido registrado{dados.demo ? " (demonstração)" : ". A Portibras vai confirmar o horário"}.</span>}
            {erro && <span className="text-sm text-red-500">{erro}</span>}
          </div>
        </form>
      </Cartao>
    </Pagina>
  );
}
