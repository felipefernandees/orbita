-- ops_0020 · Novo status "cancelado" pra chamados (rodada 9, pedido 2a).
--
-- Isolado numa migration propria de proposito: Postgres nao deixa usar um
-- valor de enum recem-adicionado na MESMA transacao em que ele foi criado.
-- Aplicar isso sozinho primeiro, depois qualquer funcao/UPDATE que use
-- 'cancelado' pode ser aplicada numa migration/chamada seguinte sem erro.
-- Puramente aditivo: nenhuma linha existente muda, nenhum codigo em producao
-- referencia esse valor ainda, entao aplicar antes do frontend nao quebra nada.
ALTER TYPE public.ops_ticket_status ADD VALUE IF NOT EXISTS 'cancelado';
