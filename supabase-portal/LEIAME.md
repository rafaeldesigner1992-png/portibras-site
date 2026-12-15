# Portal do Cliente — banco separado (passo a passo)

> Este banco é **independente** do sistema interno. Nunca misture os dois.

## 1. Criar o projeto
1. supabase.com → **New project** → nome `portibras-portal`, região **South America (São Paulo)**, senha forte (guarde no gerenciador de senhas).
2. Plano Free serve para começar. Para vídeos, migrar para Pro depois.

## 2. Criar as tabelas e regras de segurança
1. Menu **SQL Editor** → **New query**.
2. Cole **todo** o conteúdo de `001_schema.sql` e clique **Run**. Deve terminar sem erro.

## 3. Ajustes de segurança (Authentication)
- **Sign In / Providers → Email:** ligado, **"Confirm email" ligado**.
- **Sign In / Providers → Anonymous sign-ins:** **desligado**.
- **URL Configuration:** *Site URL* = `https://portibras.com.br` ; *Redirect URLs* = `https://portibras.com.br/portal`.
- **Google (opcional agora):** Google Cloud Console → Credenciais → ID do cliente OAuth (aplicativo da Web).
  URI de redirecionamento autorizado = `https://SEU-ID.supabase.co/auth/v1/callback`.
  Cole o *Client ID* e *Secret* em Supabase → Providers → Google.

## 4. Cadastrar a equipe (quem aprova vínculos e responde o chat)
1. Entre uma vez no portal com o seu e-mail (isso cria o usuário).
2. Em **SQL Editor**, rode (troque o e-mail):
   ```sql
   insert into equipe_portal (user_id, nome)
   select id, 'Rafael' from auth.users where email = 'SEU-EMAIL@gmail.com';
   ```
   Repita para a sua esposa.

## 5. Ligar o portal do site a este banco
No **Vercel** → projeto do site → Settings → Environment Variables:
- `VITE_PORTAL_SUPABASE_URL` = *Project URL* (Supabase → Settings → API)
- `VITE_PORTAL_SUPABASE_ANON_KEY` = chave **anon public** (nunca a `service_role`)

Depois faça **Redeploy**. Enquanto essas variáveis não existirem, o portal continua em modo demonstração.

## Regras de segurança já testadas
- Cliente nunca escreve direto nas tabelas; tudo passa por funções validadas.
- Cliente só lê dados de CNPJ com vínculo **aprovado**.
- Vínculo é aprovado sozinho **somente** se o e-mail verificado do login já consta como contato do CNPJ; senão fica pendente para a equipe.
- Limite de 5 pedidos de vínculo por hora por usuário; CNPJ validado pelos dígitos verificadores.
- Vistorias (DTS) só aparecem depois de marcadas como aprovadas.
- Anônimo não acessa nada.
