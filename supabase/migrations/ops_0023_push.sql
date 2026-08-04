-- ops_0023 · Notificações push (Web Push / VAPID), etapa 3 do pedido de PWA.
--
-- Só adição: nenhuma tabela existente muda de formato, então o frontend antigo
-- continua funcionando exatamente igual enquanto o novo não sobe.
--
-- Duas tabelas e cinco funções:
--   ops_push_subscriptions   quem recebe push (um dispositivo/navegador por linha)
--   ops_push_hours_notices   idempotência do único aviso que roda por cron
--   ops_portal_push_subscribe / _unsubscribe   lado cliente, autenticado pelo TOKEN
--   ops_push_targets / ops_push_drop / ops_push_hours_pending / _mark   lado servidor,
--                                                       autenticado por SEGREDO
--
-- Regra que manda no desenho: o client_id de uma inscrição do portal NUNCA vem
-- do navegador. Ele é resolvido no banco a partir do token, toda vez, igual a
-- todas as outras ações do portal (ops_portal_ticket_create e irmãs). É isso
-- que impede notificação de um cliente cair no dispositivo de outro.

-- ---------------------------------------------------------------------------
-- Tabela: inscrições de push
-- ---------------------------------------------------------------------------

create table if not exists public.ops_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  -- O endpoint É a identidade da inscrição (uma pessoa tem vários aparelhos, e
  -- o mesmo aparelho troca de endpoint quando o navegador renova a inscrição).
  -- Por isso o unique é aqui e nunca em user_id/client_id.
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  audience text not null check (audience in ('equipe', 'cliente')),
  user_id uuid references public.ops_profiles(user_id) on delete cascade,
  client_id uuid references public.ops_clients(id) on delete cascade,
  user_agent text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  -- Uma inscrição de equipe pertence a uma pessoa; uma de cliente pertence a um
  -- cliente. Nunca as duas coisas, nunca nenhuma das duas: linha órfã não teria
  -- pra quem mandar e viraria lixo silencioso.
  constraint ops_push_subscriptions_dono check (
    (audience = 'equipe' and user_id is not null and client_id is null)
    or (audience = 'cliente' and client_id is not null and user_id is null)
  )
);

create index if not exists ops_push_subscriptions_audience_idx
  on public.ops_push_subscriptions (audience);
create index if not exists ops_push_subscriptions_client_idx
  on public.ops_push_subscriptions (client_id);
create index if not exists ops_push_subscriptions_user_idx
  on public.ops_push_subscriptions (user_id);

alter table public.ops_push_subscriptions enable row level security;

-- Leitura: só owner, e mesmo o owner não precisa disso pra nada na tela. Quem
-- lê pra disparar é a RPC ops_push_targets (SECURITY DEFINER), nunca o cliente.
drop policy if exists ops_push_subscriptions_owner_select on public.ops_push_subscriptions;
create policy ops_push_subscriptions_owner_select
  on public.ops_push_subscriptions for select to authenticated
  using (public.ops_current_role() = 'owner'::public.ops_role);

-- Escrita pelo lado equipe: a própria pessoa, e só owner. Os avisos de equipe
-- (chamado novo, cliente respondeu, alerta) são todos de telas owner-only, então
-- inscrever um colaborador criaria linha que nunca receberia nada.
drop policy if exists ops_push_subscriptions_self_insert on public.ops_push_subscriptions;
create policy ops_push_subscriptions_self_insert
  on public.ops_push_subscriptions for insert to authenticated
  with check (
    audience = 'equipe'
    and user_id = auth.uid()
    and client_id is null
    and public.ops_current_role() = 'owner'::public.ops_role
  );

drop policy if exists ops_push_subscriptions_self_update on public.ops_push_subscriptions;
create policy ops_push_subscriptions_self_update
  on public.ops_push_subscriptions for update to authenticated
  using (audience = 'equipe' and user_id = auth.uid())
  with check (audience = 'equipe' and user_id = auth.uid() and client_id is null);

drop policy if exists ops_push_subscriptions_self_delete on public.ops_push_subscriptions;
create policy ops_push_subscriptions_self_delete
  on public.ops_push_subscriptions for delete to authenticated
  using (
    (audience = 'equipe' and user_id = auth.uid())
    or public.ops_current_role() = 'owner'::public.ops_role
  );

-- anon não tem policy nenhuma aqui de propósito: o portal escreve pela RPC.

-- ---------------------------------------------------------------------------
-- Tabela: idempotência do aviso de horas (o único disparo por cron)
-- ---------------------------------------------------------------------------

create table if not exists public.ops_push_hours_notices (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.ops_clients(id) on delete cascade,
  -- Competência no formato YYYY-MM (mês de referência das horas contratadas).
  year_month text not null,
  -- Faixa cruzada: '80' (chegando no limite) ou '100' (limite atingido).
  threshold text not null check (threshold in ('80', '100')),
  sent_at timestamptz not null default now(),
  unique (client_id, year_month, threshold)
);

alter table public.ops_push_hours_notices enable row level security;

drop policy if exists ops_push_hours_notices_owner_all on public.ops_push_hours_notices;
create policy ops_push_hours_notices_owner_all
  on public.ops_push_hours_notices for all to authenticated
  using (public.ops_current_role() = 'owner'::public.ops_role)
  with check (public.ops_current_role() = 'owner'::public.ops_role);

-- ---------------------------------------------------------------------------
-- Lado cliente (portal): autenticação é o TOKEN, validado aqui dentro
-- ---------------------------------------------------------------------------

create or replace function public.ops_portal_push_subscribe(
  p_token uuid,
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_user_agent text default null
)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_client_id uuid;
begin
  -- Resolve o cliente pelo token (a função já recusa token desabilitado, o que
  -- cobre cliente desativado: desativar desliga ops_portal_tokens.enabled).
  v_client_id := public.ops_portal_client_id(p_token);
  if v_client_id is null then
    raise exception 'link_invalido';
  end if;

  if p_endpoint is null or length(trim(p_endpoint)) = 0
     or p_p256dh is null or p_auth is null then
    raise exception 'inscricao_invalida';
  end if;

  -- Upsert por endpoint. Se este mesmo dispositivo já estava inscrito no portal
  -- de OUTRO cliente, a inscrição migra para o cliente do token usado agora:
  -- o dono é sempre quem o servidor resolveu, nunca o que o navegador mandou.
  insert into public.ops_push_subscriptions
    (endpoint, p256dh, auth, audience, client_id, user_id, user_agent)
  values
    (p_endpoint, p_p256dh, p_auth, 'cliente', v_client_id, null, p_user_agent)
  on conflict (endpoint) do update
    set p256dh = excluded.p256dh,
        auth = excluded.auth,
        audience = 'cliente',
        client_id = excluded.client_id,
        user_id = null,
        user_agent = coalesce(excluded.user_agent, public.ops_push_subscriptions.user_agent),
        last_seen_at = now();
end;
$function$;

create or replace function public.ops_portal_push_unsubscribe(
  p_token uuid,
  p_endpoint text
)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_client_id uuid;
begin
  v_client_id := public.ops_portal_client_id(p_token);
  if v_client_id is null then
    raise exception 'link_invalido';
  end if;

  -- Só apaga o que pertence a este cliente: um token não desinscreve o
  -- dispositivo de outro.
  delete from public.ops_push_subscriptions
  where endpoint = p_endpoint
    and audience = 'cliente'
    and client_id = v_client_id;
end;
$function$;

revoke all on function public.ops_portal_push_subscribe(uuid, text, text, text, text) from public;
grant execute on function public.ops_portal_push_subscribe(uuid, text, text, text, text) to anon, authenticated;
revoke all on function public.ops_portal_push_unsubscribe(uuid, text) from public;
grant execute on function public.ops_portal_push_unsubscribe(uuid, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Lado servidor (disparo): autenticação é um SEGREDO em ops_app_config
-- ---------------------------------------------------------------------------
-- Mesmo padrão de ops_ingest_alert: o Node nunca decide sozinho se pode ler,
-- ele apresenta o segredo e o banco decide. Sem service role key no app.

create or replace function public.ops_push_assert_secret(p_secret text)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_expected text;
begin
  select value into v_expected
  from public.ops_app_config
  where key = 'push_dispatch_secret';

  if v_expected is null or v_expected = '' or p_secret is distinct from v_expected then
    raise exception 'unauthorized';
  end if;
end;
$function$;

revoke all on function public.ops_push_assert_secret(text) from public;

/**
 * Destinatários de um push.
 *   audience 'equipe'  → inscrições de owners ativos, menos p_exclude_user_id
 *                        (nunca notificar alguém da ação que ele mesmo fez).
 *   audience 'cliente' → inscrições do p_client_id, e SÓ se o cliente ainda
 *                        está ativo e com portal habilitado. A checagem é feita
 *                        aqui, no momento do disparo, porque a inscrição pode
 *                        ter sido criada antes de o cliente ser desativado.
 */
create or replace function public.ops_push_targets(
  p_secret text,
  p_audience text,
  p_client_id uuid default null,
  p_exclude_user_id uuid default null
)
returns table (endpoint text, p256dh text, auth text)
language plpgsql
security definer
set search_path to ''
as $function$
begin
  perform public.ops_push_assert_secret(p_secret);

  if p_audience = 'equipe' then
    return query
      select s.endpoint, s.p256dh, s.auth
      from public.ops_push_subscriptions s
      join public.ops_profiles pr on pr.user_id = s.user_id
      where s.audience = 'equipe'
        and pr.active = true
        and pr.role = 'owner'::public.ops_role
        and (p_exclude_user_id is null or s.user_id is distinct from p_exclude_user_id);

  elsif p_audience = 'cliente' then
    if p_client_id is null then
      return;
    end if;
    return query
      select s.endpoint, s.p256dh, s.auth
      from public.ops_push_subscriptions s
      join public.ops_clients c on c.id = s.client_id
      where s.audience = 'cliente'
        and s.client_id = p_client_id
        and c.active = true
        and exists (
          select 1 from public.ops_portal_tokens t
          where t.client_id = c.id and t.enabled = true
        );
  end if;
end;
$function$;

revoke all on function public.ops_push_targets(text, text, uuid, uuid) from public;
grant execute on function public.ops_push_targets(text, text, uuid, uuid) to anon, authenticated;

/** Apaga inscrição morta (o serviço de push respondeu 404 ou 410). */
create or replace function public.ops_push_drop(p_secret text, p_endpoint text)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
begin
  perform public.ops_push_assert_secret(p_secret);
  delete from public.ops_push_subscriptions where endpoint = p_endpoint;
end;
$function$;

revoke all on function public.ops_push_drop(text, text) from public;
grant execute on function public.ops_push_drop(text, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Aviso de horas contratadas acabando (único disparo por cron)
-- ---------------------------------------------------------------------------
/**
 * Clientes que cruzaram uma faixa de consumo do mês corrente e ainda não foram
 * avisados dela. Toda a matemática mora aqui, no mesmo critério da tela: soma
 * o tempo apontado no mês (fuso de São Paulo) em tarefas dos boards do cliente
 * e em chamados do cliente, sem filtrar billable, exatamente como o
 * ContractedHoursStrip e o portal mostram.
 *
 * Devolve no máximo uma faixa por cliente, a mais alta cruzada ainda não
 * avisada, pra ninguém receber dois pushes seguidos.
 */
drop function if exists public.ops_push_hours_pending(text);
create or replace function public.ops_push_hours_pending(p_secret text)
returns table (
  client_id uuid,
  client_name text,
  year_month text,
  threshold text,
  contracted_hours numeric,
  consumed_ms bigint,
  portal_token uuid
)
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_month_start timestamptz;
  v_month_end timestamptz;
  v_year_month text;
begin
  perform public.ops_push_assert_secret(p_secret);

  v_month_start := date_trunc('month', (now() at time zone 'America/Sao_Paulo'))
                     at time zone 'America/Sao_Paulo';
  v_month_end := v_month_start + interval '1 month';
  v_year_month := to_char((now() at time zone 'America/Sao_Paulo'), 'YYYY-MM');

  return query
  with consumo as (
    select
      c.id as cid,
      c.name as cname,
      f.horas_contratadas_mes as contratadas,
      coalesce((
        select sum(te.duration_ms)
        from public.ops_time_entries te
        where te.started_at >= v_month_start
          and te.started_at < v_month_end
          and te.duration_ms is not null
          and (
            te.ticket_id in (select t.id from public.ops_tickets t where t.client_id = c.id)
            or te.task_id in (
              select tk.id from public.ops_tasks tk
              join public.ops_boards b on b.id = tk.board_id
              where b.client_id = c.id
            )
          )
      ), 0)::bigint as usado_ms
    from public.ops_clients c
    join public.ops_client_financials f on f.client_id = c.id
    where c.active = true
      and f.horas_contratadas_mes is not null
      and f.horas_contratadas_mes > 0
      -- Sem inscrição de push não há pra quem avisar: nem calcula.
      and exists (
        select 1 from public.ops_push_subscriptions s
        where s.audience = 'cliente' and s.client_id = c.id
      )
  ),
  faixa as (
    select
      cid, cname, contratadas, usado_ms,
      case
        when usado_ms >= contratadas * 3600000 then '100'
        when usado_ms >= contratadas * 3600000 * 0.8 then '80'
        else null
      end as nivel
    from consumo
  )
  select
    f.cid, f.cname, v_year_month, f.nivel, f.contratadas, f.usado_ms,
    -- Link que a notificação abre: o portal do próprio cliente.
    (select t.token from public.ops_portal_tokens t
      where t.client_id = f.cid and t.enabled = true limit 1)
  from faixa f
  where f.nivel is not null
    and not exists (
      select 1 from public.ops_push_hours_notices n
      where n.client_id = f.cid
        and n.year_month = v_year_month
        and n.threshold = f.nivel
    );
end;
$function$;

revoke all on function public.ops_push_hours_pending(text) from public;
grant execute on function public.ops_push_hours_pending(text) to anon, authenticated;

/** Carimba que a faixa já foi avisada neste mês (idempotência do cron). */
create or replace function public.ops_push_hours_mark(
  p_secret text,
  p_client_id uuid,
  p_year_month text,
  p_threshold text
)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
begin
  perform public.ops_push_assert_secret(p_secret);
  insert into public.ops_push_hours_notices (client_id, year_month, threshold)
  values (p_client_id, p_year_month, p_threshold)
  on conflict (client_id, year_month, threshold) do nothing;
end;
$function$;

revoke all on function public.ops_push_hours_mark(text, uuid, text, text) from public;
grant execute on function public.ops_push_hours_mark(text, uuid, text, text) to anon, authenticated;
