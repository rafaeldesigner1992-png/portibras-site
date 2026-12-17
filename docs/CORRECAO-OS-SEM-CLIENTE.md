# Correção manual das OS com o nome no lugar do ID do cliente

Na planilha **Master Serviços → aba EXECUCAO_PAI**, coluna **Condominio**, troque o nome pelo ID abaixo (o ID é o `ID_Cliente` da BASE_CLIENTES).

| ID_Execucao | Condominio (hoje) | Trocar por (ID_Cliente) |
|---|---|---|
| 11218230 | CONDOMINIO DO EDIFICIO VIEIRA SOUTO | `895d4e5a-b2ff-4049-bd0c-055dfc392b32` |
| 4b7b5a5a | CONDOMINIO DO EDIFICIO PEDRA GRANDE | `785cbe3a-d159-473a-844d-69a01e944a67` |
| 44d593ea | CONDOMINIO DO EDIFICIO ROSA DA PRAIA | `b5cb8b96-5817-4d95-aafa-893e7f88becd` |
| 05d118b5 | CONDOMINIO DO EDIFICIO PRINCIPADO DE LIECHTENSTEIN | `5afcc15c-8ff7-4101-affd-ba9442b97379` |
| 16f91851 | CONDOMINIO DO EDIFICIO FRANCO | `a94047f2-9dcd-4a8f-aeb0-8be9a368d155` |
| ec3e4914 | CONDOMINIO EDIF.VALENTE XVI | `c81b0d81-6311-44c4-901b-f2a24bd4cfe3` |

## Clientes que ainda não estão na BASE_CLIENTES
Primeiro garanta que existem no Banco de Clientes do painel (com CNPJ) e rode o sync do Google Sheets; depois pegue o ID na BASE_CLIENTES.

| ID_Execucao | Condominio |
|---|---|
| 1d71dd37 | CONDOMINIO DO EDIFICIO NELITO ANDRADE |
| 997f13ce | CONDOMINIO DO EDIFICIO SOLAR DA VILA DA PENHA |
| b1de63ed | CONDOMINIO DO EDIFICIO SOLAR PRINCESA CRISTIANA |
| daf5d7c3 | Condomínio Edifício Enseada Ville |

Depois de trocar, o PDF do DTE sai com o cliente e o CNPJ.
