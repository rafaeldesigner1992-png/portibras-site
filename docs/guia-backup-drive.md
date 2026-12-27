# Backup dos relatórios no Google Drive — passo a passo

O que acontece: ao finalizar um serviço ou vistoria, o sistema gera o PDF, guarda o arquivo sem possibilidade de alteração (com impressão digital SHA-256), anexa ao card do cliente e copia para o Drive em `<pasta raiz>/<cliente>/DTE` (ou `DTS`). Antes de enviar ele confere a impressão digital, e depois de enviar baixa a cópia do Drive para conferir que ela é idêntica.

## 1. Rodar o SQL
No Supabase → SQL Editor, rode `20270114_relatorios_arquivados.sql`.

## 2. Escolher a pasta raiz
É a pasta do Drive onde ficam as pastas dos clientes. Abra a pasta no navegador: o endereço termina com `/folders/XXXXXXXX`. O `XXXXXXXX` é o ID da pasta.

## 3. Escolher como o sistema entra no Drive (uma das duas)

**A) Drive compartilhado + conta de serviço (usa a credencial que já existe do Google Sheets)**
1. A pasta raiz precisa estar dentro de um **Drive compartilhado** (o Google não deixa conta de serviço gravar em pasta comum do Meu Drive).
2. Compartilhe a pasta raiz com o e-mail da conta de serviço (campo `client_email` do JSON do segredo `GOOGLE_SERVICE_ACCOUNT_JSON`), como **Editor**.
3. No Google Cloud do mesmo projeto, ative a **Google Drive API**.

**B) Pasta comum do Meu Drive (autorização da sua conta Google)**
1. No Google Cloud, crie um ID de cliente OAuth (tipo "Aplicativo da Web"), com a Drive API ativada.
2. Gere um *refresh token* com escopo `https://www.googleapis.com/auth/drive` (por exemplo no OAuth Playground do Google, usando as suas credenciais).
3. Guarde nos segredos: `GOOGLE_DRIVE_CLIENT_ID`, `GOOGLE_DRIVE_CLIENT_SECRET`, `GOOGLE_DRIVE_REFRESH_TOKEN`.

## 4. Segredo da pasta raiz
Supabase → Edge Functions → Secrets: `DRIVE_ROOT_FOLDER_ID` = ID da pasta raiz.

## 5. Publicar a função
Publicar `supabase/functions/drive-backup-relatorio` (pode deixar "Verify JWT" ligado).

## Como o sistema acha a pasta do cliente
- Se o cliente já tem pasta vinculada, usa ela.
- Se não: procura na pasta raiz uma pasta com o **CNPJ (14 dígitos)** no nome, por exemplo `63823452000193 - NOME DO CLIENTE`. Se não achar, cria essa pasta. O nome do cliente não é usado para achar a pasta (clientes diferentes podem ter o mesmo nome). Cliente sem CNPJ cadastrado não é enviado ao Drive até cadastrar o CNPJ ou vincular a pasta.
- Para um cliente que já tem pasta com outro nome (ex.: `RF2047 - COND. EDIF. GLOBAL PARK`), abra o card do cliente → aba Visitas e cole o link da pasta em "Vincular". Os próximos relatórios vão para ela.

## Se o Drive falhar
O relatório continua guardado e anexado ao card. No card aparece "Drive pendente, enviar": é só clicar. Quando o app de campo sincroniza, ele também tenta de novo sozinho.
