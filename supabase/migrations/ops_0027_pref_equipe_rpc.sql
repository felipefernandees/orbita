-- ops_0027 · Gravar preferência de notificação da equipe por RPC.
--
-- Conserta um bug que só apareceu clicando no interruptor de verdade em
-- produção: a action usava .upsert() do PostgREST com onConflict
-- "user_id,kind", e isso NÃO funciona aqui. O índice único de
-- ops_notification_prefs é PARCIAL (where user_id is not null, porque a mesma
-- tabela guarda preferência de cliente com user_id nulo), e ON CONFLICT em
-- índice parcial exige repetir o predicado, coisa que o PostgREST não expõe.
-- Resultado: todo clique voltava "Não consegui salvar a preferência".
--
-- A saída é a mesma que o lado do portal já usava: SQL de verdade dentro de
-- uma função, onde dá pra escrever o ON CONFLICT completo.
--
-- SECURITY INVOKER (o padrão, sem SECURITY DEFINER): roda como o usuário
-- logado, então a RLS de ops_notification_prefs continua sendo quem manda, e
-- auth.uid() garante que ninguém grava preferência no nome de outro.

create or replace function public.ops_set_notification_pref(
  p_kind text,
  p_enabled boolean
)
returns void
language plpgsql
set search_path to ''
as $function$
begin
  if auth.uid() is null then
    raise exception 'sem_sessao';
  end if;

  -- Allowlist dos tipos da equipe. Espelha lib/notification-kinds.ts: tipo
  -- novo entra aqui junto, senão o interruptor aparece na tela e não grava.
  if p_kind not in ('chamado_novo', 'cliente_respondeu', 'alerta_novo') then
    raise exception 'tipo_invalido';
  end if;

  insert into public.ops_notification_prefs (user_id, client_id, kind, enabled)
  values (auth.uid(), null, p_kind, p_enabled)
  on conflict (user_id, kind) where user_id is not null
  do update set enabled = excluded.enabled, updated_at = now();
end;
$function$;

revoke all on function public.ops_set_notification_pref(text, boolean) from public;
grant execute on function public.ops_set_notification_pref(text, boolean) to authenticated;
