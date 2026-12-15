# Portal do Cliente — banco separado na Neon

Projeto Neon **portibras-portal** (região São Paulo), separado do sistema interno e dos outros bancos.
Usa **Neon Auth** (login) + **Data API** (consultas), tudo protegido por regras de linha (RLS).

- `001_schema.sql`: tabelas, funções e regras. **Já aplicado** no projeto (15/12/2026). Testado em Postgres local
  (cliente só lê CNPJ aprovado; não escreve direto; limite de 5 pedidos de vínculo/hora; anônimo não acessa nada).

## Configuração já feita
- Login por **link de e-mail** (magic link, expira em 10 min) e **Google**. **Senha desligada.**
- Plugin de organizações desligado. Domínio permitido: `https://portibras.com.br`.

## Para ligar o portal do site a este banco (Vercel → Settings → Environment Variables)
- `VITE_PORTAL_AUTH_URL` = `https://ep-misty-band-b60nrcsj.neonauth.c-2.sa-east-1.aws.neon.tech/neondb/auth`
- `VITE_PORTAL_DATA_API_URL` = `https://ep-misty-band-b60nrcsj.apirest.c-2.sa-east-1.aws.neon.tech/neondb/rest/v1`
Depois, **Redeploy**. Enquanto essas variáveis não existirem, o portal fica em modo demonstração.
(Essas URLs são públicas; não há senha nem chave secreta no site.)

## Pendências antes de abrir para clientes
1. **Google em produção:** o login do Google usa credenciais compartilhadas da Neon (só para testes).
   Criar credencial OAuth própria no Google Cloud (URI de retorno: `<auth-url>/callback/google`) e cadastrar na Neon.
2. **E-mail com a marca:** os links saem de `auth@mail.myneon.app`. Configurar SMTP próprio (ex.: Resend) para sair como Portibras.
3. **Equipe:** após o primeiro login de cada pessoa, inserir em `equipe_portal` (quem aprova vínculos e responde o chat).
4. **Dados reais:** rotina que copia clientes, contatos, serviços e vistorias aprovadas do sistema interno.
