-- =====================================================================
-- ops_0016 · Aba de Chamados (Órbita)
--
-- Briefing de chamados, fechado em 2026-07-29.
--
-- Decisão de modelo: tabela própria, NÃO um tipo especial de ops_tasks.
-- O motivo que fecha a questão: o cliente precisa ESCREVER e não tem sessão.
-- Virar task significaria abrir um caminho de INSERT público no meio da
-- tabela mais sensível da operação. Aqui a escrita pública fica confinada a
-- duas RPCs SECURITY DEFINER, com rate limit e teto, sem service role e sem
-- nenhum GRANT de tabela para anon.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Enums
-- ---------------------------------------------------------------------
do $$ begin
  create type public.ops_ticket_status as enum
    ('aberto', 'em_andamento', 'aguardando_cliente', 'resolvido');
exception when duplicate_object then null; end $$;

-- 'automacao' já entra agora, mesmo sem a fase 2 construída: é justamente pra
-- não precisar de migração quando o erro de fluxo do n8n virar chamado.
do $$ begin
  create type public.ops_ticket_source as enum ('cliente', 'automacao', 'interno');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.ops_ticket_author as enum ('cliente', 'equipe');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------
-- 2. Tabelas
-- ---------------------------------------------------------------------
create table if not exists public.ops_tickets (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.ops_clients(id) on delete cascade,
  title text not null,
  description text,
  status public.ops_ticket_status not null default 'aberto',
  source public.ops_ticket_source not null default 'cliente',
  -- Fio deixado pronto pra fase 2: o alerta de n8n que originou o chamado.
  alert_id uuid references public.ops_alerts(id) on delete set null,
  flow_name text,
  payload jsonb,
  -- Quem abriu do lado do cliente (texto livre: o cliente não tem conta).
  opened_by_name text,
  -- Preenchido só quando o chamado nasce internamente (source='interno').
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references auth.users(id) on delete set null
);

create index if not exists ops_tickets_client_idx on public.ops_tickets (client_id, created_at desc);
create index if not exists ops_tickets_status_idx on public.ops_tickets (status);

create table if not exists public.ops_ticket_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.ops_tickets(id) on delete cascade,
  -- Não dá pra reusar ops_comments: lá task_id é NOT NULL e author_id também,
  -- e aqui metade das mensagens vem de alguém sem conta no sistema.
  author_kind public.ops_ticket_author not null,
  author_id uuid references auth.users(id) on delete set null,
  author_name text,
  body text not null,
  created_at timestamptz not null default now()
);

create index if not exists ops_ticket_messages_ticket_idx
  on public.ops_ticket_messages (ticket_id, created_at);

-- ---------------------------------------------------------------------
-- 3. Horas por chamado
--    task_id já era nullable; agora uma entrada de tempo aponta pra uma
--    tarefa OU pra um chamado, nunca pros dois.
-- ---------------------------------------------------------------------
alter table public.ops_time_entries
  add column if not exists ticket_id uuid references public.ops_tickets(id) on delete set null;

create index if not exists ops_time_entries_ticket_idx on public.ops_time_entries (ticket_id);

do $$ begin
  alter table public.ops_time_entries
    add constraint ops_time_entries_alvo_unico
    check (task_id is null or ticket_id is null);
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------
-- 4. updated_at automático
-- ---------------------------------------------------------------------
create or replace function public.ops_tickets_touch()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists ops_tickets_touch_trg on public.ops_tickets;
create trigger ops_tickets_touch_trg
  before update on public.ops_tickets
  for each row execute function public.ops_tickets_touch();

-- ---------------------------------------------------------------------
-- 5. RLS
--    Mesmo desenho do ops_alerts: owner faz tudo, colaborador não entra.
--    O cliente NÃO acessa estas tabelas direto, só pelas RPCs da seção 6.
-- ---------------------------------------------------------------------
alter table public.ops_tickets enable row level security;
alter table public.ops_ticket_messages enable row level security;

drop policy if exists ops_tickets_owner_all on public.ops_tickets;
create policy ops_tickets_owner_all on public.ops_tickets
  as permissive for all to authenticated
  using (public.ops_current_role() = 'owner')
  with check (public.ops_current_role() = 'owner');

drop policy if exists ops_ticket_messages_owner_all on public.ops_ticket_messages;
create policy ops_ticket_messages_owner_all on public.ops_ticket_messages
  as permissive for all to authenticated
  using (public.ops_current_role() = 'owner')
  with check (public.ops_current_role() = 'owner');

-- anon nunca toca nestas tabelas direto (o portal é público).
revoke all on public.ops_tickets from anon;
revoke all on public.ops_ticket_messages from anon;

-- ---------------------------------------------------------------------
-- 6. RPCs do portal (público, autenticado pelo token do cliente)
-- ---------------------------------------------------------------------

-- Resolve o cliente a partir do token e marca a visita. Uso interno.
create or replace function public.ops_portal_client_id(p_token uuid)
returns uuid
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_client_id uuid;
begin
  if p_token is null then
    return null;
  end if;

  select client_id into v_client_id
  from public.ops_portal_tokens
  where token = p_token and enabled = true;

  if v_client_id is null then
    return null;
  end if;

  update public.ops_portal_tokens set last_seen_at = now() where token = p_token;
  return v_client_id;
end;
$$;

-- Tudo que a tela do cliente precisa, numa chamada só: os chamados dele (com
-- as mensagens e o tempo total gasto em cada um), as entregas em andamento e
-- o total de horas da conta.
create or replace function public.ops_portal_tickets(p_token uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_client_id uuid;
  v_client_name text;
  v_tickets jsonb;
  v_entregas jsonb;
  v_horas_ms bigint;
begin
  v_client_id := public.ops_portal_client_id(p_token);
  if v_client_id is null then
    return null;
  end if;

  select name into v_client_name from public.ops_clients where id = v_client_id;

  -- Chamados + tempo total por chamado + thread.
  select coalesce(jsonb_agg(t order by t.created_at desc), '[]'::jsonb)
  into v_tickets
  from (
    select
      tk.id,
      tk.title,
      tk.description,
      tk.status::text as status,
      tk.source::text as source,
      tk.created_at,
      tk.resolved_at,
      coalesce((
        select sum(te.duration_ms)
        from public.ops_time_entries te
        where te.ticket_id = tk.id and te.ended_at is not null
      ), 0) as tempo_ms,
      coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'autor', m.author_kind::text,
            'nome', m.author_name,
            'texto', m.body,
            'em', m.created_at
          ) order by m.created_at
        )
        from public.ops_ticket_messages m
        where m.ticket_id = tk.id
      ), '[]'::jsonb) as mensagens
    from public.ops_tickets tk
    where tk.client_id = v_client_id
  ) t;

  -- Entregas em andamento: itens de checklist visíveis ainda não concluídos.
  select coalesce(jsonb_agg(jsonb_build_object('nome', x.name) order by x.sort, x.created_at), '[]'::jsonb)
  into v_entregas
  from (
    select i.name, i.sort, i.created_at
    from public.ops_checklist_items i
    join public.ops_checklists c on c.id = i.checklist_id
    where c.client_id = v_client_id
      and i.visible_to_client = true
      and i.done = false
    limit 12
  ) x;

  -- Total de horas da conta: tudo que foi apontado em chamados do cliente e
  -- nas tarefas do board dele.
  select coalesce(sum(te.duration_ms), 0) into v_horas_ms
  from public.ops_time_entries te
  where te.ended_at is not null
    and (
      te.ticket_id in (select id from public.ops_tickets where client_id = v_client_id)
      or te.task_id in (
        select tk.id from public.ops_tasks tk
        join public.ops_boards b on b.id = tk.board_id
        where b.client_id = v_client_id
      )
    );

  return jsonb_build_object(
    'client_name', v_client_name,
    'tickets', v_tickets,
    'entregas', v_entregas,
    'horas_total_ms', v_horas_ms
  );
end;
$$;

-- Abertura de chamado pelo cliente. Higiene obrigatória, porque este é um
-- endpoint público: teto de chamados abertos e rate limit por janela.
create or replace function public.ops_portal_ticket_create(
  p_token uuid,
  p_title text,
  p_description text default null,
  p_opened_by text default null
)
returns uuid
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_client_id uuid;
  v_id uuid;
  v_abertos int;
  v_recentes int;
  -- Limites: o projeto aceita o risco de quem tem o link entrar, não o de
  -- alguém inundar o banco pelo endpoint público.
  c_teto_abertos constant int := 20;
  c_max_por_hora constant int := 5;
begin
  v_client_id := public.ops_portal_client_id(p_token);
  if v_client_id is null then
    raise exception 'link_invalido';
  end if;

  if p_title is null or length(trim(p_title)) = 0 then
    raise exception 'titulo_obrigatorio';
  end if;
  if length(p_title) > 160 then
    raise exception 'titulo_longo';
  end if;
  if p_description is not null and length(p_description) > 4000 then
    raise exception 'descricao_longa';
  end if;

  select count(*) into v_abertos
  from public.ops_tickets
  where client_id = v_client_id and status <> 'resolvido';

  if v_abertos >= c_teto_abertos then
    raise exception 'teto_atingido';
  end if;

  select count(*) into v_recentes
  from public.ops_tickets
  where client_id = v_client_id and created_at > now() - interval '1 hour';

  if v_recentes >= c_max_por_hora then
    raise exception 'muitos_chamados';
  end if;

  insert into public.ops_tickets (client_id, title, description, status, source, opened_by_name)
  values (v_client_id, trim(p_title), nullif(trim(coalesce(p_description, '')), ''),
          'aberto', 'cliente', nullif(trim(coalesce(p_opened_by, '')), ''))
  returning id into v_id;

  return v_id;
end;
$$;

-- Resposta do cliente dentro de um chamado dele. Mesmo rate limit de escrita.
create or replace function public.ops_portal_ticket_reply(
  p_token uuid,
  p_ticket_id uuid,
  p_body text,
  p_author_name text default null
)
returns uuid
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_client_id uuid;
  v_dono uuid;
  v_id uuid;
  v_recentes int;
  c_max_msgs_por_hora constant int := 30;
begin
  v_client_id := public.ops_portal_client_id(p_token);
  if v_client_id is null then
    raise exception 'link_invalido';
  end if;

  -- O chamado tem que ser do cliente deste token.
  select client_id into v_dono from public.ops_tickets where id = p_ticket_id;
  if v_dono is null or v_dono <> v_client_id then
    raise exception 'chamado_invalido';
  end if;

  if p_body is null or length(trim(p_body)) = 0 then
    raise exception 'mensagem_vazia';
  end if;
  if length(p_body) > 4000 then
    raise exception 'mensagem_longa';
  end if;

  select count(*) into v_recentes
  from public.ops_ticket_messages m
  join public.ops_tickets t on t.id = m.ticket_id
  where t.client_id = v_client_id
    and m.author_kind = 'cliente'
    and m.created_at > now() - interval '1 hour';

  if v_recentes >= c_max_msgs_por_hora then
    raise exception 'muitas_mensagens';
  end if;

  insert into public.ops_ticket_messages (ticket_id, author_kind, author_name, body)
  values (p_ticket_id, 'cliente', nullif(trim(coalesce(p_author_name, '')), ''), trim(p_body))
  returning id into v_id;

  -- Cliente respondeu: o chamado volta pra fila da equipe.
  update public.ops_tickets
  set status = case when status = 'aguardando_cliente' then 'aberto' else status end
  where id = p_ticket_id;

  return v_id;
end;
$$;

-- ---------------------------------------------------------------------
-- 7. Permissões de execução
--    anon executa só as três RPCs do portal, nunca as tabelas.
-- ---------------------------------------------------------------------
revoke all on function public.ops_portal_client_id(uuid) from public, anon, authenticated;

grant execute on function public.ops_portal_tickets(uuid) to anon, authenticated;
grant execute on function public.ops_portal_ticket_create(uuid, text, text, text) to anon, authenticated;
grant execute on function public.ops_portal_ticket_reply(uuid, uuid, text, text) to anon, authenticated;
