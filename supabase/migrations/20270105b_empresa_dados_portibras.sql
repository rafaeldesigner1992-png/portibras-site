-- Preenche "Dados da empresa" (Contabilidade) com o Cartão CNPJ, o Contrato Social e o QSA.
-- Rode DEPOIS de 20270105_administracao.sql. Regime e nº de funcionários informados pelo administrador; sindicato segue em branco.
insert into public.empresa_dados (id) values (1) on conflict (id) do nothing;
update public.empresa_dados set
  razao_social = 'PORTIBRAS SISTEMAS CONTRA INCENDIO LTDA',
  cnpj = '63.823.452/0001-93',
  cnae_principal = '43.22-3-03 - Instalações de sistema de prevenção contra incêndio',
  cnaes_secundarios = '33.14-7-99 - Manutenção e reparação de outras máquinas e equipamentos para usos industriais não especificados anteriormente; 47.89-0-99 - Comércio varejista de outros produtos não especificados anteriormente',
  regime_tributario = 'simples',
  num_funcionarios = 0,
  uf = 'RJ',
  municipio = 'Rio de Janeiro',
  observacoes = 'Nome fantasia: PORTIBRAS. Natureza jurídica: 206-2 Sociedade Empresária Limitada. Porte: ME (Microempresa, enquadramento pelo art. 3º, I, da LC 123/2006 no contrato social). NIRE 33.2.1441915-8 (JUCERJA). Abertura: 26/11/2025; situação cadastral ATIVA. Matriz: R Visconde de Pirajá, 414, sala 718, Ipanema, Rio de Janeiro/RJ, CEP 22.410-905. Capital social: R$ 15.000,00 em 15.000 quotas de R$ 1,00, integralizado em dinheiro. Quadro societário: Rafael Nunes de Oliveira, sócio-administrador, 100% das quotas, administração isolada. Objeto social: segurança contra incêndio (serviços), comércio varejista de equipamentos contra incêndio, reparação de equipamentos contra incêndio. Regime tributário: Simples Nacional (informado pelo administrador; anexo a confirmar com o contador). Funcionários CLT: 0 (apenas o sócio-administrador).',
  atualizado_em = now()
where id = 1;
