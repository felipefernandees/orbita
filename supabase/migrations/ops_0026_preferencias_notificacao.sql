-- ops_0026 · Escolher quais notificações receber.
--
-- Pedido de quem usa: poder escolher QUAIS notificações receber, em vez de
-- ligar e desligar tudo de uma vez.
--
-- Duas regras que moldaram o desenho:
--
-- 1. A preferência mora na CONTA, não no aparelho. A pergunta aqui é "isso me
--    interessa", que vale em qualquer dispositivo. Por isso a chave é o dono
--    (usuário da equipe, ou cliente no caso do portal) e nunca o endpoint da
--    inscrição, que é por navegador.
--
-- 2. O filtro acontece no MOMENTO DO DISPARO, dentro da ops_push_targets. Se o
--    push saísse e o aparelho só decidisse não mostrar, o iPhone já teria
--    vibrado e acendido a tela: desligar não teria servido pra nada.
--
-- Ausência de linha significa LIGADO. Tudo nasce ligado porque quem instalou o
-- app e ativou notificação fez isso justamente pra receber.

create table if not exists public.ops_notification_prefs (
  id uuid primary key default gen_random_uuid(),
  -- Dono da preferência: uma pessoa da equipe OU um cliente (portal), nunca os
  -- dois. O portal não tem usuário, então lá o dono é o próprio cliente.
  user_id uuid references public.ops_profiles(user_id) on delete cascade,
  client_id uuid references public.ops_clients(id) on delete cascade,
  kind text not null,
  enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  constraint ops_notification_prefs_dono check (
    (user_id is not null and client_id is null)
    or (client_id is not null and user_id is null)
  )
);

-- Unique parcial em vez de unique composta: no Postgres, (null,'x') não
-- conflita com (null,'x'), então a unique comum deixaria duplicar do lado que
-- estivesse nulo.
create unique index if not exists ops_notification_prefs_user_kind
  on public.ops_notification_prefs (user_id, kind) where user_id is not null;
create unique index if not exists ops_notification_prefs_client_kind
  on public.ops_notification_prefs (client_id, kind) where client_id is not null;

alter table public.ops_notification_prefs enable row level security;

-- Cada um mexe no que é seu; owner enxerga tudo (é quem dá suporte). O portal
-- não toca nesta tabela direto: passa pelas RPCs abaixo, autenticadas por token.
drop policy if exists ops_notification_prefs_self on public.ops_notification_prefs;
create policy ops_notification_prefs_self
  on public.ops_notification_prefs for all to authenticated
  using (user_id = auth.uid() or public.ops_current_role() = 'owner'::public.ops_role)
  with check (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Destinatários: agora com filtro por tipo
-- ---------------------------------------------------------------------------
-- Assinatura muda (ganha p_kind), então precisa dropar antes de recriar.

drop function if exists public.ops_push_targets(text, text, uuid, uuid);

create or replace function public.ops_push_targets(
  p_secret text,
  p_audience text,
  p_client_id uuid default null,
  p_exclude_user_id uuid default null,
  p_kind text default null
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
        and (p_exclude_user_id is null or s.user_id is distinct from p_exclude_user_id)
        -- Desligou este tipo: não recebe. Sem linha = ligado.
        and (
          p_kind is null
          or not exists (
            select 1 from public.ops_notification_prefs np
            where np.user_id = s.user_id
              and np.kind = p_kind
              and np.enabled = false
          )
        );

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
        )
        and (
          p_kind is null
          or not exists (
            select 1 from public.ops_notification_prefs np
            where np.client_id = s.client_id
              and np.kind = p_kind
              and np.enabled = false
          )
        );
  end if;
end;
$function$;

revoke all on function public.ops_push_targets(text, text, uuid, uuid, text) from public;
grant execute on function public.ops_push_targets(text, text, uuid, uuid, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Aviso de horas: quem desligou não entra na fila, e por isso não é marcado
-- ---------------------------------------------------------------------------
-- IMPORTANTE: o filtro entra na SELEÇÃO dos pendentes, não no envio. Assim, um
-- cliente que desligou o aviso simplesmente não aparece, e nada é gravado em
-- ops_push_hours_notices. Se ele religar no mesmo mês e ainda estiver na faixa,
-- volta a aparecer e recebe. Se o filtro fosse depois, o cron marcaria como
-- "já avisado" e o aviso sumiria pra sempre.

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
            te.ticket_id in (
              select t.id from public.ops_tickets t
              where t.client_id = c.id and t.discount_from_package = true
            )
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
      and exists (
        select 1 from public.ops_push_subscriptions s
        where s.audience = 'cliente' and s.client_id = c.id
      )
      -- Desligou o aviso de horas: fica fora da fila (ver comentário acima).
      and not exists (
        select 1 from public.ops_notification_prefs np
        where np.client_id = c.id
          and np.kind = 'horas_acabando'
          and np.enabled = false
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

-- ---------------------------------------------------------------------------
-- Portal: ler e gravar as preferências do cliente, autenticado pelo token
-- ---------------------------------------------------------------------------

create or replace function public.ops_portal_push_prefs(p_token uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_client_id uuid;
  v_prefs jsonb;
begin
  v_client_id := public.ops_portal_client_id(p_token);
  if v_client_id is null then
    raise exception 'link_invalido';
  end if;

  select coalesce(jsonb_object_agg(np.kind, np.enabled), '{}'::jsonb)
  into v_prefs
  from public.ops_notification_prefs np
  where np.client_id = v_client_id;

  return v_prefs;
end;
$function$;

create or replace function public.ops_portal_push_pref_set(
  p_token uuid,
  p_kind text,
  p_enabled boolean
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

  -- Allowlist dos tipos que o cliente pode mexer. Sem isto, o navegador
  -- poderia gravar qualquer string e sujar a tabela.
  if p_kind not in ('chamado_andamento', 'horas_acabando') then
    raise exception 'tipo_invalido';
  end if;

  insert into public.ops_notification_prefs (client_id, kind, enabled)
  values (v_client_id, p_kind, p_enabled)
  on conflict (client_id, kind) where client_id is not null
  do update set enabled = excluded.enabled, updated_at = now();
end;
$function$;

revoke all on function public.ops_portal_push_prefs(uuid) from public;
grant execute on function public.ops_portal_push_prefs(uuid) to anon, authenticated;
revoke all on function public.ops_portal_push_pref_set(uuid, text, boolean) from public;
grant execute on function public.ops_portal_push_pref_set(uuid, text, boolean) to anon, authenticated;
