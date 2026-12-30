# Carga da base da Receita (condomínios)

Roda sozinha todo mês pelo GitHub Actions ("Base da Receita (condomínios)") e grava no Supabase:
- `receita_resumo`: todos os municípios do Brasil (total de condomínios, com telefone, com 25+ anos);
- `receita_condominios`: detalhe completo só dos estados escolhidos (`ufs`, padrão RJ).

## Se a carga falhar com erro de acesso (401/403/404)
A Receita publica os arquivos num endereço com um código de acesso público que pode mudar.
1. Abra a página de dados abertos do CNPJ (gov.br → Receita Federal → Dados Públicos CNPJ) e copie o novo código do link de download.
2. No GitHub: Settings → Secrets and variables → Actions → aba Variables → crie `RECEITA_TOKENS` com o código novo.
3. Rode o workflow de novo (Actions → Run workflow).

## Teste sem gravar
`DRY_RUN=1 python3 scripts/receita/carregar_receita.py` grava os resultados em `./saida` em vez do banco.
