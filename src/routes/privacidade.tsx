import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/privacidade")({
  component: Privacidade,
  head: () => ({
    meta: [
      { title: "Política de Privacidade | PORTIBRAS" },
      { name: "description", content: "Como a PORTIBRAS trata dados pessoais e arquivos nos seus sistemas." },
      { property: "og:url", content: "https://www.portibras.com.br/privacidade" },
    ],
    links: [{ rel: "canonical", href: "https://www.portibras.com.br/privacidade" }],
  }),
});

function Privacidade() {
  return (
    <main className="mx-auto max-w-3xl px-5 py-12 text-slate-800">
      <h1 className="text-3xl font-bold">Política de Privacidade</h1>
      <p className="mt-2 text-sm text-slate-500">Última atualização: 27 de dezembro de 2026</p>

      <h2 className="mt-8 text-xl font-semibold">Quem somos</h2>
      <p className="mt-2">
        PORTIBRAS SISTEMAS CONTRA INCÊNDIO LTDA, CNPJ 63.823.452/0001-93, atua com manutenção, instalação e
        fornecimento de portas corta-fogo no Rio de Janeiro. Contato: vendas@portibras.com.br.
      </p>

      <h2 className="mt-8 text-xl font-semibold">Quais dados tratamos</h2>
      <ul className="mt-2 list-disc space-y-1 pl-6">
        <li>Dados de contato e cadastro de clientes: nome, e-mail, telefone, CNPJ e endereço do local atendido.</li>
        <li>Dados dos serviços: agendamentos, fotos, medidas, laudos e relatórios técnicos (DTE e DTS) das vistorias e execuções.</li>
        <li>Dados da equipe: nome, e-mail de acesso e registros de atividade nos sistemas internos.</li>
      </ul>

      <h2 className="mt-8 text-xl font-semibold">Para que usamos</h2>
      <p className="mt-2">
        Para prestar os serviços contratados, emitir laudos e relatórios, manter o histórico técnico exigido pela
        norma ABNT NBR 11742, cobrar e emitir notas fiscais, atender solicitações e cumprir obrigações legais.
      </p>

      <h2 className="mt-8 text-xl font-semibold">Integração com o Google Drive</h2>
      <p className="mt-2">
        Os sistemas da PORTIBRAS usam a API do Google Drive apenas para gravar, em uma pasta da própria empresa, uma
        cópia de segurança dos relatórios técnicos gerados. Não lemos nem acessamos outros arquivos pessoais, não
        vendemos nem compartilhamos esses dados com terceiros e não os usamos para publicidade. O uso das informações
        recebidas do Google segue a Política de Dados do Usuário dos Serviços de API do Google.
      </p>

      <h2 className="mt-8 text-xl font-semibold">Compartilhamento e armazenamento</h2>
      <p className="mt-2">
        Os dados ficam em provedores de infraestrutura contratados pela empresa (hospedagem, banco de dados e
        armazenamento em nuvem), apenas para operar os sistemas. Só compartilhamos dados quando necessário para
        prestar o serviço, por obrigação legal ou com autorização do titular.
      </p>

      <h2 className="mt-8 text-xl font-semibold">Seus direitos (LGPD)</h2>
      <p className="mt-2">
        Você pode pedir confirmação do tratamento, acesso, correção ou exclusão dos seus dados, nos limites da Lei
        13.709/2018. Escreva para vendas@portibras.com.br.
      </p>

      <h2 className="mt-8 text-xl font-semibold">Mudanças nesta política</h2>
      <p className="mt-2">Podemos atualizar este texto. A data de atualização fica no topo desta página.</p>
    </main>
  );
}
