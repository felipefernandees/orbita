-- ops_0019 · Horas contratadas e custo mensal por cliente (rodada 9, item 6).
--
-- Estende ops_client_financials com 2 colunas simples, nao uma tabela filha:
-- o pedido era "visualizar de forma facil" um cruzamento de horas
-- consumidas x contratadas e um "resultado do mes" (receita - custo). Um
-- unico numero de custo mensal ja resolve essa conta. O projeto deixou a
-- porta aberta pra tabela filha "se o custo precisar de varios itens", mas
-- nao ha evidencia disso hoje (nenhum cliente tem custo detalhado em lugar
-- nenhum do sistema) - abrir uma tabela nova, tela de CRUD de itens e join
-- novo pra um caso hipotetico seria complexidade sem necessidade comprovada.
-- Se um dia precisar de item a item, migra pra tabela filha então.
--
-- Sem grant novo: ops_client_financials ja tem GRANT de tabela (nao por
-- coluna) pra authenticated/anon, e RLS (ops_client_financials_owner_all) ja
-- bloqueia a LINHA inteira pra quem nao e owner - colunas novas herdam a
-- mesma protecao automaticamente, sem migration extra de RLS/grant.
alter table public.ops_client_financials
  add column if not exists horas_contratadas_mes numeric,
  add column if not exists custo_mensal numeric;
