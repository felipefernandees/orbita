-- ops_0022 · Desativar cliente (rodada 9, pedido novo).
--
-- Campo PRÓPRIO, separado de `status` (pipeline: aguardando_assinatura,
-- onboarding, ..., finalizado). `status` responde "em que etapa está",
-- `active` responde "ainda aparece no meu dia a dia". Um cliente finalizado
-- pode continuar sendo consultado; um cliente ativo pode estar em qualquer
-- etapa do pipeline. Default true: toda linha existente continua visível
-- em todo lugar exatamente como estava, zero mudança de comportamento até
-- alguém desativar o primeiro cliente pela tela.
alter table public.ops_clients
  add column if not exists active boolean not null default true;
