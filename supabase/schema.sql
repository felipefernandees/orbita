-- =====================================================================
-- Órbita · schema do banco (tabelas ops_*)
--
-- ESTE ARQUIVO INSTALA O SISTEMA INTEIRO. Rodar ele num projeto Supabase
-- novo, de cima a baixo, deixa o banco pronto: enums, tabelas, constraints,
-- índices, funções, triggers, RLS, policies, grants, buckets de arquivo e o
-- gatilho que cria o perfil de quem se cadastra. Não é preciso rodar mais
-- nada. A pasta migrations/ ao lado é histórico, e só interessa a quem já
-- tem uma instalação antiga para atualizar.
--
-- TUDO aqui é prefixado ops_, e o prefixo não é enfeite: ele existe para que
-- este sistema possa dividir um projeto Supabase com outro sem colidir. Se
-- você instalar num projeto dedicado, o prefixo continua sem atrapalhar.
--
-- As três exceções ao prefixo, e são exceções obrigatórias:
--   1. o gatilho ops_on_auth_user_created, que vive em auth.users;
--   2. as linhas de storage.buckets dos dois buckets do sistema;
--   3. as policies em storage.objects.
-- Nenhuma delas apaga nem substitui o que já existir nesses lugares.
--
-- A maior parte do DDL abaixo saiu dos catálogos do Postgres, via
-- pg_get_constraintdef / pg_get_indexdef / pg_get_functiondef /
-- pg_get_triggerdef, então é o DDL real e não uma reescrita à mão.
--
-- Ordem do arquivo, que é a ordem de aplicação: enums, tabelas, constraints,
-- índices, funções, triggers, RLS, policies, grants, e por último os blocos
-- que dependem de tudo isso.
--
-- ATENÇÃO ao restaurar:
--   1. As funções abaixo são SECURITY DEFINER e sustentam as regras de
-- ENUMS
create type public.ops_alert_source as enum ('manual', 'webhook');
create type public.ops_alert_status as enum ('aberto', 'resolvido');
create type public.ops_board_type as enum ('cliente', 'interno', 'conteudo', 'crm', 'outro');
create type public.ops_checklist_responsible as enum ('equipe', 'cliente');
create type public.ops_client_status as enum ('aguardando_assinatura', 'onboarding', 'aguardando_acessos', 'desenvolvimento', 'monitoramento', 'aguardando_cliente', 'recorrencia_mensal', 'finalizado');
create type public.ops_credential_action as enum ('view', 'copy');
create type public.ops_role as enum ('owner', 'collaborator');
create type public.ops_status_group as enum ('open', 'active', 'done', 'closed');
create type public.ops_task_priority as enum ('baixa', 'media', 'alta', 'urgente');
create type public.ops_ticket_author as enum ('cliente', 'equipe');
create type public.ops_ticket_source as enum ('cliente', 'automacao', 'interno');
create type public.ops_ticket_status as enum ('aberto', 'em_andamento', 'aguardando_cliente', 'resolvido', 'cancelado');

-- TABELAS
create table if not exists public.ops_activity_log (
  id uuid default gen_random_uuid() not null,
  entity_type text not null,
  entity_id uuid,
  actor_id uuid,
  action text not null,
  payload jsonb,
  at timestamp with time zone default now() not null
);
create table if not exists public.ops_alerts (
  id uuid default gen_random_uuid() not null,
  client_id uuid,
  title text not null,
  description text,
  flow_name text,
  status ops_alert_status default 'aberto'::ops_alert_status not null,
  source ops_alert_source default 'manual'::ops_alert_source not null,
  payload jsonb,
  created_by uuid,
  created_at timestamp with time zone default now() not null,
  resolved_at timestamp with time zone,
  resolved_by uuid
);
create table if not exists public.ops_app_config (
  key text not null,
  value text not null
);
create table if not exists public.ops_attachments (
  id uuid default gen_random_uuid() not null,
  task_id uuid,
  client_id uuid,
  storage_path text not null,
  filename text not null,
  size bigint,
  uploaded_by uuid,
  created_at timestamp with time zone default now() not null,
  visible_to_client boolean default false not null
);
create table if not exists public.ops_board_members (
  board_id uuid not null,
  user_id uuid not null,
  added_at timestamp with time zone default now() not null
);
create table if not exists public.ops_board_statuses (
  id uuid default gen_random_uuid() not null,
  board_id uuid not null,
  name text not null,
  color text,
  sort integer default 0 not null,
  group_kind ops_status_group default 'open'::ops_status_group not null
);
create table if not exists public.ops_boards (
  id uuid default gen_random_uuid() not null,
  name text not null,
  type ops_board_type default 'outro'::ops_board_type not null,
  client_id uuid,
  archived boolean default false not null,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
);
create table if not exists public.ops_checklist_items (
  id uuid default gen_random_uuid() not null,
  checklist_id uuid not null,
  name text not null,
  done boolean default false not null,
  parent_item_id uuid,
  sort integer default 0 not null,
  visible_to_client boolean default false not null,
  created_at timestamp with time zone default now() not null,
  responsible ops_checklist_responsible default 'equipe'::ops_checklist_responsible not null
);
create table if not exists public.ops_checklists (
  id uuid default gen_random_uuid() not null,
  task_id uuid,
  client_id uuid,
  name text not null,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.ops_client_financials (
  id uuid default gen_random_uuid() not null,
  client_id uuid not null,
  valor_contrato numeric,
  recorrencia_mensal numeric,
  notas text,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null,
  horas_contratadas_mes numeric,
  custo_mensal numeric
);
create table if not exists public.ops_clients (
  id uuid default gen_random_uuid() not null,
  name text not null,
  slug text not null,
  status ops_client_status default 'aguardando_assinatura'::ops_client_status not null,
  cnpj text,
  cpf text,
  email text,
  whatsapp text,
  endereco text,
  socio_admin text,
  produto text,
  tempo_implementacao text,
  start_date date,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null,
  active boolean default true not null
);
create table if not exists public.ops_comments (
  id uuid default gen_random_uuid() not null,
  task_id uuid not null,
  author_id uuid not null,
  body text not null,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.ops_credential_access_log (
  id uuid default gen_random_uuid() not null,
  credential_id uuid not null,
  user_id uuid not null,
  action ops_credential_action not null,
  at timestamp with time zone default now() not null
);
create table if not exists public.ops_credential_grants (
  credential_id uuid not null,
  user_id uuid not null,
  granted_by uuid,
  granted_at timestamp with time zone default now() not null
);
create table if not exists public.ops_credential_portal_access_log (
  id uuid default gen_random_uuid() not null,
  credential_id uuid not null,
  client_id uuid not null,
  portal_token uuid not null,
  revealed_at timestamp with time zone default now() not null
);
create table if not exists public.ops_credential_portal_grants (
  credential_id uuid not null,
  client_id uuid not null,
  granted_by uuid,
  granted_at timestamp with time zone default now() not null
);
create table if not exists public.ops_credentials (
  id uuid default gen_random_uuid() not null,
  client_id uuid,
  tool_name text not null,
  label text,
  username text,
  secret_ciphertext text not null,
  notes text,
  created_by uuid,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
);
create table if not exists public.ops_invite_roles (
  email text not null,
  role ops_role not null,
  hourly_rate numeric,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.ops_portal_tokens (
  id uuid default gen_random_uuid() not null,
  client_id uuid not null,
  token uuid default gen_random_uuid() not null,
  enabled boolean default true not null,
  created_at timestamp with time zone default now() not null,
  last_seen_at timestamp with time zone
);
create table if not exists public.ops_profiles (
  user_id uuid not null,
  name text not null,
  email text not null,
  role ops_role not null,
  hourly_rate numeric,
  active boolean default true not null,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
);
create table if not exists public.ops_tasks (
  id uuid default gen_random_uuid() not null,
  board_id uuid not null,
  title text not null,
  description text,
  status_id uuid,
  priority ops_task_priority default 'media'::ops_task_priority not null,
  due_date date,
  start_date date,
  assignee_id uuid,
  parent_task_id uuid,
  sort integer default 0 not null,
  visible_to_client boolean default false not null,
  payload jsonb,
  created_by uuid,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null,
  closed_at timestamp with time zone
);
create table if not exists public.ops_ticket_messages (
  id uuid default gen_random_uuid() not null,
  ticket_id uuid not null,
  author_kind ops_ticket_author not null,
  author_id uuid,
  author_name text,
  body text not null,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.ops_tickets (
  id uuid default gen_random_uuid() not null,
  client_id uuid not null,
  title text not null,
  description text,
  status ops_ticket_status default 'aberto'::ops_ticket_status not null,
  source ops_ticket_source default 'cliente'::ops_ticket_source not null,
  alert_id uuid,
  flow_name text,
  payload jsonb,
  opened_by_name text,
  created_by uuid,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null,
  resolved_at timestamp with time zone,
  resolved_by uuid
);
create table if not exists public.ops_time_entries (
  id uuid default gen_random_uuid() not null,
  task_id uuid,
  user_id uuid not null,
  description text,
  started_at timestamp with time zone default now() not null,
  ended_at timestamp with time zone,
  duration_ms bigint generated always as (
CASE
    WHEN (ended_at IS NULL) THEN NULL::bigint
    ELSE (round((EXTRACT(epoch FROM (ended_at - started_at)) * (1000)::numeric)))::bigint
END) stored,
  billable boolean default true not null,
  created_at timestamp with time zone default now() not null,
  ticket_id uuid
);

-- CONSTRAINTS
alter table public.ops_activity_log add constraint ops_activity_log_pkey PRIMARY KEY (id);
alter table public.ops_alerts add constraint ops_alerts_pkey PRIMARY KEY (id);
alter table public.ops_app_config add constraint ops_app_config_pkey PRIMARY KEY (key);
alter table public.ops_attachments add constraint ops_attachments_pkey PRIMARY KEY (id);
alter table public.ops_board_members add constraint ops_board_members_pkey PRIMARY KEY (board_id, user_id);
alter table public.ops_board_statuses add constraint ops_board_statuses_pkey PRIMARY KEY (id);
alter table public.ops_boards add constraint ops_boards_pkey PRIMARY KEY (id);
alter table public.ops_checklist_items add constraint ops_checklist_items_pkey PRIMARY KEY (id);
alter table public.ops_checklists add constraint ops_checklists_pkey PRIMARY KEY (id);
alter table public.ops_client_financials add constraint ops_client_financials_pkey PRIMARY KEY (id);
alter table public.ops_clients add constraint ops_clients_pkey PRIMARY KEY (id);
alter table public.ops_comments add constraint ops_comments_pkey PRIMARY KEY (id);
alter table public.ops_credential_access_log add constraint ops_credential_access_log_pkey PRIMARY KEY (id);
alter table public.ops_credential_grants add constraint ops_credential_grants_pkey PRIMARY KEY (credential_id, user_id);
alter table public.ops_credential_portal_access_log add constraint ops_credential_portal_access_log_pkey PRIMARY KEY (id);
alter table public.ops_credential_portal_grants add constraint ops_credential_portal_grants_pkey PRIMARY KEY (credential_id, client_id);
alter table public.ops_credentials add constraint ops_credentials_pkey PRIMARY KEY (id);
alter table public.ops_invite_roles add constraint ops_invite_roles_pkey PRIMARY KEY (email);
alter table public.ops_portal_tokens add constraint ops_portal_tokens_pkey PRIMARY KEY (id);
alter table public.ops_profiles add constraint ops_profiles_pkey PRIMARY KEY (user_id);
alter table public.ops_tasks add constraint ops_tasks_pkey PRIMARY KEY (id);
alter table public.ops_ticket_messages add constraint ops_ticket_messages_pkey PRIMARY KEY (id);
alter table public.ops_tickets add constraint ops_tickets_pkey PRIMARY KEY (id);
alter table public.ops_time_entries add constraint ops_time_entries_pkey PRIMARY KEY (id);
alter table public.ops_client_financials add constraint ops_client_financials_client_id_key UNIQUE (client_id);
alter table public.ops_clients add constraint ops_clients_slug_key UNIQUE (slug);
alter table public.ops_portal_tokens add constraint ops_portal_tokens_client_id_key UNIQUE (client_id);
alter table public.ops_portal_tokens add constraint ops_portal_tokens_token_key UNIQUE (token);
alter table public.ops_activity_log add constraint ops_activity_log_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES ops_profiles(user_id) ON DELETE SET NULL;
alter table public.ops_alerts add constraint ops_alerts_client_id_fkey FOREIGN KEY (client_id) REFERENCES ops_clients(id) ON DELETE CASCADE;
alter table public.ops_alerts add constraint ops_alerts_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table public.ops_alerts add constraint ops_alerts_resolved_by_fkey FOREIGN KEY (resolved_by) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table public.ops_attachments add constraint ops_attachments_client_id_fkey FOREIGN KEY (client_id) REFERENCES ops_clients(id) ON DELETE CASCADE;
alter table public.ops_attachments add constraint ops_attachments_task_id_fkey FOREIGN KEY (task_id) REFERENCES ops_tasks(id) ON DELETE CASCADE;
alter table public.ops_attachments add constraint ops_attachments_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES ops_profiles(user_id) ON DELETE SET NULL;
alter table public.ops_board_members add constraint ops_board_members_board_id_fkey FOREIGN KEY (board_id) REFERENCES ops_boards(id) ON DELETE CASCADE;
alter table public.ops_board_members add constraint ops_board_members_user_id_fkey FOREIGN KEY (user_id) REFERENCES ops_profiles(user_id) ON DELETE CASCADE;
alter table public.ops_board_statuses add constraint ops_board_statuses_board_id_fkey FOREIGN KEY (board_id) REFERENCES ops_boards(id) ON DELETE CASCADE;
alter table public.ops_boards add constraint ops_boards_client_id_fkey FOREIGN KEY (client_id) REFERENCES ops_clients(id) ON DELETE SET NULL;
alter table public.ops_checklist_items add constraint ops_checklist_items_checklist_id_fkey FOREIGN KEY (checklist_id) REFERENCES ops_checklists(id) ON DELETE CASCADE;
alter table public.ops_checklist_items add constraint ops_checklist_items_parent_item_id_fkey FOREIGN KEY (parent_item_id) REFERENCES ops_checklist_items(id) ON DELETE CASCADE;
alter table public.ops_checklists add constraint ops_checklists_client_id_fkey FOREIGN KEY (client_id) REFERENCES ops_clients(id) ON DELETE CASCADE;
alter table public.ops_checklists add constraint ops_checklists_task_id_fkey FOREIGN KEY (task_id) REFERENCES ops_tasks(id) ON DELETE CASCADE;
alter table public.ops_client_financials add constraint ops_client_financials_client_id_fkey FOREIGN KEY (client_id) REFERENCES ops_clients(id) ON DELETE CASCADE;
alter table public.ops_comments add constraint ops_comments_author_id_fkey FOREIGN KEY (author_id) REFERENCES ops_profiles(user_id) ON DELETE CASCADE;
alter table public.ops_comments add constraint ops_comments_task_id_fkey FOREIGN KEY (task_id) REFERENCES ops_tasks(id) ON DELETE CASCADE;
alter table public.ops_credential_access_log add constraint ops_credential_access_log_credential_id_fkey FOREIGN KEY (credential_id) REFERENCES ops_credentials(id) ON DELETE CASCADE;
alter table public.ops_credential_access_log add constraint ops_credential_access_log_user_id_fkey FOREIGN KEY (user_id) REFERENCES ops_profiles(user_id) ON DELETE CASCADE;
alter table public.ops_credential_grants add constraint ops_credential_grants_credential_id_fkey FOREIGN KEY (credential_id) REFERENCES ops_credentials(id) ON DELETE CASCADE;
alter table public.ops_credential_grants add constraint ops_credential_grants_granted_by_fkey FOREIGN KEY (granted_by) REFERENCES ops_profiles(user_id) ON DELETE SET NULL;
alter table public.ops_credential_grants add constraint ops_credential_grants_user_id_fkey FOREIGN KEY (user_id) REFERENCES ops_profiles(user_id) ON DELETE CASCADE;
alter table public.ops_credential_portal_access_log add constraint ops_credential_portal_access_log_client_id_fkey FOREIGN KEY (client_id) REFERENCES ops_clients(id) ON DELETE CASCADE;
alter table public.ops_credential_portal_access_log add constraint ops_credential_portal_access_log_credential_id_fkey FOREIGN KEY (credential_id) REFERENCES ops_credentials(id) ON DELETE CASCADE;
alter table public.ops_credential_portal_grants add constraint ops_credential_portal_grants_client_id_fkey FOREIGN KEY (client_id) REFERENCES ops_clients(id) ON DELETE CASCADE;
alter table public.ops_credential_portal_grants add constraint ops_credential_portal_grants_credential_id_fkey FOREIGN KEY (credential_id) REFERENCES ops_credentials(id) ON DELETE CASCADE;
alter table public.ops_credential_portal_grants add constraint ops_credential_portal_grants_granted_by_fkey FOREIGN KEY (granted_by) REFERENCES ops_profiles(user_id);
alter table public.ops_credentials add constraint ops_credentials_client_id_fkey FOREIGN KEY (client_id) REFERENCES ops_clients(id) ON DELETE CASCADE;
alter table public.ops_credentials add constraint ops_credentials_created_by_fkey FOREIGN KEY (created_by) REFERENCES ops_profiles(user_id) ON DELETE SET NULL;
alter table public.ops_portal_tokens add constraint ops_portal_tokens_client_id_fkey FOREIGN KEY (client_id) REFERENCES ops_clients(id) ON DELETE CASCADE;
alter table public.ops_profiles add constraint ops_profiles_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.ops_tasks add constraint ops_tasks_assignee_id_fkey FOREIGN KEY (assignee_id) REFERENCES ops_profiles(user_id) ON DELETE SET NULL;
alter table public.ops_tasks add constraint ops_tasks_board_id_fkey FOREIGN KEY (board_id) REFERENCES ops_boards(id) ON DELETE CASCADE;
alter table public.ops_tasks add constraint ops_tasks_created_by_fkey FOREIGN KEY (created_by) REFERENCES ops_profiles(user_id) ON DELETE SET NULL;
alter table public.ops_tasks add constraint ops_tasks_parent_task_id_fkey FOREIGN KEY (parent_task_id) REFERENCES ops_tasks(id) ON DELETE SET NULL;
alter table public.ops_tasks add constraint ops_tasks_status_id_fkey FOREIGN KEY (status_id) REFERENCES ops_board_statuses(id) ON DELETE SET NULL;
alter table public.ops_ticket_messages add constraint ops_ticket_messages_author_id_fkey FOREIGN KEY (author_id) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table public.ops_ticket_messages add constraint ops_ticket_messages_ticket_id_fkey FOREIGN KEY (ticket_id) REFERENCES ops_tickets(id) ON DELETE CASCADE;
alter table public.ops_tickets add constraint ops_tickets_alert_id_fkey FOREIGN KEY (alert_id) REFERENCES ops_alerts(id) ON DELETE SET NULL;
alter table public.ops_tickets add constraint ops_tickets_client_id_fkey FOREIGN KEY (client_id) REFERENCES ops_clients(id) ON DELETE CASCADE;
alter table public.ops_tickets add constraint ops_tickets_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table public.ops_tickets add constraint ops_tickets_resolved_by_fkey FOREIGN KEY (resolved_by) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table public.ops_time_entries add constraint ops_time_entries_task_id_fkey FOREIGN KEY (task_id) REFERENCES ops_tasks(id) ON DELETE SET NULL;
alter table public.ops_time_entries add constraint ops_time_entries_ticket_id_fkey FOREIGN KEY (ticket_id) REFERENCES ops_tickets(id) ON DELETE SET NULL;
alter table public.ops_time_entries add constraint ops_time_entries_user_id_fkey FOREIGN KEY (user_id) REFERENCES ops_profiles(user_id) ON DELETE CASCADE;
alter table public.ops_attachments add constraint ops_attachments_owner_xor CHECK (((((task_id IS NOT NULL))::integer + ((client_id IS NOT NULL))::integer) = 1));
alter table public.ops_checklists add constraint ops_checklists_owner_xor CHECK (((((task_id IS NOT NULL))::integer + ((client_id IS NOT NULL))::integer) = 1));
alter table public.ops_time_entries add constraint ops_time_entries_alvo_unico CHECK (((task_id IS NULL) OR (ticket_id IS NULL)));

-- INDICES (fora os criados por constraint)
CREATE INDEX ops_activity_log_entity_idx ON public.ops_activity_log USING btree (entity_type, entity_id);
CREATE INDEX ops_alerts_client_idx ON public.ops_alerts USING btree (client_id);
CREATE INDEX ops_alerts_created_idx ON public.ops_alerts USING btree (created_at DESC);
CREATE INDEX ops_alerts_status_idx ON public.ops_alerts USING btree (status);
CREATE INDEX ops_attachments_client_id_idx ON public.ops_attachments USING btree (client_id);
CREATE INDEX ops_attachments_task_id_idx ON public.ops_attachments USING btree (task_id);
CREATE INDEX ops_board_members_user_id_idx ON public.ops_board_members USING btree (user_id);
CREATE INDEX ops_board_statuses_board_id_idx ON public.ops_board_statuses USING btree (board_id);
CREATE INDEX ops_boards_client_id_idx ON public.ops_boards USING btree (client_id);
CREATE INDEX ops_checklist_items_checklist_id_idx ON public.ops_checklist_items USING btree (checklist_id);
CREATE INDEX ops_checklists_client_id_idx ON public.ops_checklists USING btree (client_id);
CREATE INDEX ops_checklists_task_id_idx ON public.ops_checklists USING btree (task_id);
CREATE INDEX ops_clients_status_idx ON public.ops_clients USING btree (status);
CREATE INDEX ops_comments_task_id_idx ON public.ops_comments USING btree (task_id);
CREATE INDEX ops_credential_access_log_credential_id_idx ON public.ops_credential_access_log USING btree (credential_id);
CREATE INDEX ops_credential_grants_user_id_idx ON public.ops_credential_grants USING btree (user_id);
CREATE INDEX ops_credentials_client_id_idx ON public.ops_credentials USING btree (client_id);
CREATE INDEX ops_portal_tokens_client_id_idx ON public.ops_portal_tokens USING btree (client_id);
CREATE INDEX ops_tasks_assignee_id_idx ON public.ops_tasks USING btree (assignee_id);
CREATE INDEX ops_tasks_board_id_idx ON public.ops_tasks USING btree (board_id);
CREATE INDEX ops_tasks_parent_task_id_idx ON public.ops_tasks USING btree (parent_task_id);
CREATE INDEX ops_tasks_status_id_idx ON public.ops_tasks USING btree (status_id);
CREATE INDEX ops_ticket_messages_ticket_idx ON public.ops_ticket_messages USING btree (ticket_id, created_at);
CREATE INDEX ops_tickets_client_idx ON public.ops_tickets USING btree (client_id, created_at DESC);
CREATE INDEX ops_tickets_status_idx ON public.ops_tickets USING btree (status);
CREATE UNIQUE INDEX ops_time_entries_one_running_per_user ON public.ops_time_entries USING btree (user_id) WHERE (ended_at IS NULL);
CREATE INDEX ops_time_entries_task_id_idx ON public.ops_time_entries USING btree (task_id);
CREATE INDEX ops_time_entries_ticket_idx ON public.ops_time_entries USING btree (ticket_id);
CREATE INDEX ops_time_entries_user_id_idx ON public.ops_time_entries USING btree (user_id);

-- FUNCOES
CREATE OR REPLACE FUNCTION public.ops_client_member(p_client_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.ops_boards b
    join public.ops_board_members bm on bm.board_id = b.id
    where b.client_id = p_client_id and bm.user_id = auth.uid()
  );
$function$
;
CREATE OR REPLACE FUNCTION public.ops_current_role()
 RETURNS ops_role
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select role from public.ops_profiles where user_id = auth.uid();
$function$
;
CREATE OR REPLACE FUNCTION public.ops_email_invited(p_email text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.ops_invite_roles
    where lower(email) = lower(p_email)
  );
$function$
;
CREATE OR REPLACE FUNCTION public.ops_handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_role public.ops_role;
  v_rate numeric;
begin
  select role, hourly_rate into v_role, v_rate
  from public.ops_invite_roles
  where email = new.email;

  if v_role is not null then
    insert into public.ops_profiles (user_id, name, email, role, hourly_rate, active)
    values (
      new.id,
      coalesce(new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)),
      new.email,
      v_role,
      v_rate,
      true
    )
    on conflict (user_id) do nothing;
  end if;

  return new;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.ops_ingest_alert(p_secret text, p_client_id uuid, p_title text, p_description text DEFAULT NULL::text, p_flow_name text DEFAULT NULL::text, p_payload jsonb DEFAULT NULL::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_id uuid;
  v_expected text;
begin
  select value into v_expected from public.ops_app_config where key = 'alert_ingest_secret';
  if v_expected is null or v_expected = '' or p_secret is distinct from v_expected then
    raise exception 'unauthorized';
  end if;
  if p_title is null or length(trim(p_title)) = 0 then
    raise exception 'title obrigatorio';
  end if;

  insert into public.ops_alerts (client_id, title, description, flow_name, status, source, payload)
  values (p_client_id, p_title, p_description, p_flow_name, 'aberto', 'webhook', p_payload)
  returning id into v_id;

  return v_id;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.ops_is_board_member(p_board_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.ops_board_members
    where board_id = p_board_id and user_id = auth.uid()
  );
$function$
;
CREATE OR REPLACE FUNCTION public.ops_portal_client_id(p_token uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$
;
CREATE OR REPLACE FUNCTION public.ops_portal_credential_reveal(p_token uuid, p_credential_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_client_id uuid;
  v_ciphertext text;
  v_tool_name text;
  v_label text;
  v_username text;
  v_recent_count int;
begin
  v_client_id := public.ops_portal_client_id(p_token);
  if v_client_id is null then
    raise exception 'link_invalido';
  end if;

  if not exists (
    select 1
    from public.ops_credential_portal_grants g
    join public.ops_credentials c on c.id = g.credential_id
    where g.credential_id = p_credential_id
      and g.client_id = v_client_id
      and c.client_id = v_client_id
  ) then
    raise exception 'sem_acesso';
  end if;

  select count(*) into v_recent_count
  from public.ops_credential_portal_access_log
  where client_id = v_client_id
    and revealed_at > now() - interval '1 hour';

  if v_recent_count >= 20 then
    raise exception 'muitas_revelacoes';
  end if;

  select c.secret_ciphertext, c.tool_name, c.label, c.username
  into v_ciphertext, v_tool_name, v_label, v_username
  from public.ops_credentials c
  where c.id = p_credential_id;

  if v_ciphertext is null then
    raise exception 'credencial_nao_encontrada';
  end if;

  insert into public.ops_credential_portal_access_log (credential_id, client_id, portal_token)
  values (p_credential_id, v_client_id, p_token);

  return jsonb_build_object(
    'ciphertext', v_ciphertext,
    'tool_name', v_tool_name,
    'label', v_label,
    'username', v_username
  );
end;
$function$
;
CREATE OR REPLACE FUNCTION public.ops_portal_data(p_token uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_token_row public.ops_portal_tokens%rowtype;
  v_client public.ops_clients%rowtype;
  v_board_id uuid;
  v_client_status_label text;
  v_checklists jsonb;
  v_tasks jsonb;
  v_progress_total int;
  v_progress_done int;
  v_progress_percent int;
begin
  if p_token is null then
    return null;
  end if;

  select * into v_token_row
  from public.ops_portal_tokens
  where token = p_token and enabled = true;

  if not found then
    return null;
  end if;

  select * into v_client from public.ops_clients where id = v_token_row.client_id;
  if not found then
    return null;
  end if;

  update public.ops_portal_tokens
  set last_seen_at = now()
  where id = v_token_row.id;

  v_client_status_label := case v_client.status::text
    when 'aguardando_assinatura' then 'Aguardando assinatura'
    when 'onboarding' then 'Onboarding'
    when 'aguardando_acessos' then 'Aguardando acessos'
    when 'desenvolvimento' then 'Desenvolvimento'
    when 'monitoramento' then 'Monitoramento'
    when 'aguardando_cliente' then 'Aguardando cliente'
    when 'recorrencia_mensal' then 'Recorrência mensal'
    when 'finalizado' then 'Finalizado'
    else v_client.status::text
  end;

  select b.id into v_board_id
  from public.ops_boards b
  where b.client_id = v_client.id and b.type = 'cliente'
  limit 1;

  -- Itens visiveis de todas as checklists do cliente (entregas).
  with visible_items as (
    select
      i.checklist_id,
      i.name,
      i.done,
      (i.parent_item_id is not null) as is_child,
      i.sort,
      i.created_at
    from public.ops_checklist_items i
    join public.ops_checklists c on c.id = i.checklist_id
    where c.client_id = v_client.id
      and i.visible_to_client = true
  ),
  checklists_agg as (
    select
      c.id,
      c.name,
      coalesce(
        (
          select jsonb_agg(
            jsonb_build_object('name', vi.name, 'done', vi.done, 'is_child', vi.is_child)
            order by vi.sort, vi.created_at
          )
          from visible_items vi
          where vi.checklist_id = c.id
        ),
        '[]'::jsonb
      ) as items
    from public.ops_checklists c
    where c.client_id = v_client.id
  )
  select
    coalesce(
      jsonb_agg(jsonb_build_object('name', name, 'items', items) order by name)
        filter (where jsonb_array_length(items) > 0),
      '[]'::jsonb
    )
  into v_checklists
  from checklists_agg;

  select count(*), count(*) filter (where done)
  into v_progress_total, v_progress_done
  from (
    select
      i.done
    from public.ops_checklist_items i
    join public.ops_checklists c on c.id = i.checklist_id
    where c.client_id = v_client.id
      and i.visible_to_client = true
  ) t;

  v_progress_percent := case
    when coalesce(v_progress_total, 0) = 0 then 0
    else round(v_progress_done * 100.0 / v_progress_total)
  end;

  -- Tarefas visiveis do board deste cliente, agrupaveis por status no client.
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'title', t.title,
        'status_name', s.name,
        'priority', t.priority::text,
        'due_date', t.due_date
      )
      order by s.sort nulls last, t.sort, t.created_at
    ),
    '[]'::jsonb
  )
  into v_tasks
  from public.ops_tasks t
  left join public.ops_board_statuses s on s.id = t.status_id
  where t.board_id = v_board_id
    and t.visible_to_client = true;

  return jsonb_build_object(
    'client_name', v_client.name,
    'client_status_label', v_client_status_label,
    'progress_percent', v_progress_percent,
    'checklists', v_checklists,
    'tasks', v_tasks
  );
end;
$function$
;
CREATE OR REPLACE FUNCTION public.ops_portal_ticket_create(p_token uuid, p_title text, p_description text DEFAULT NULL::text, p_opened_by text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$
;
CREATE OR REPLACE FUNCTION public.ops_portal_ticket_reply(p_token uuid, p_ticket_id uuid, p_body text, p_author_name text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$
;
CREATE OR REPLACE FUNCTION public.ops_portal_tickets(p_token uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_client_id uuid;
  v_client public.ops_clients%rowtype;
  v_client_status_label text;
  v_board_id uuid;
  v_tickets jsonb;
  v_horas_ms bigint;
  v_progress_total int;
  v_progress_done int;
  v_progress_percent int;
  v_entregas jsonb;
  v_tarefas jsonb;
  v_o_que_fazer jsonb;
  v_documentos jsonb;
  v_credenciais jsonb;
begin
  v_client_id := public.ops_portal_client_id(p_token);
  if v_client_id is null then
    return null;
  end if;

  select * into v_client from public.ops_clients where id = v_client_id;

  v_client_status_label := case v_client.status::text
    when 'aguardando_assinatura' then 'Aguardando assinatura'
    when 'onboarding' then 'Onboarding'
    when 'aguardando_acessos' then 'Aguardando acessos'
    when 'desenvolvimento' then 'Desenvolvimento'
    when 'monitoramento' then 'Monitoramento'
    when 'aguardando_cliente' then 'Aguardando cliente'
    when 'recorrencia_mensal' then 'Recorrência mensal'
    when 'finalizado' then 'Finalizado'
    else v_client.status::text
  end;

  select b.id into v_board_id
  from public.ops_boards b
  where b.client_id = v_client_id and b.type = 'cliente'
  limit 1;

  -- Chamados + tempo total por chamado + thread (sem alteração de escopo).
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
      and tk.source != 'interno'
  ) t;

  -- Progresso: mesma base de calculo da antiga ops_portal_data (itens
  -- visiveis de todas as checklists do cliente).
  select count(*), count(*) filter (where done)
  into v_progress_total, v_progress_done
  from public.ops_checklist_items i
  join public.ops_checklists c on c.id = i.checklist_id
  where c.client_id = v_client_id
    and i.visible_to_client = true;

  v_progress_percent := case
    when coalesce(v_progress_total, 0) = 0 then 0
    else round(v_progress_done * 100.0 / v_progress_total)
  end;

  -- Entregas em andamento: itens visiveis, nao concluidos, sob
  -- responsabilidade da EQUIPE.
  select coalesce(jsonb_agg(jsonb_build_object('nome', x.name) order by x.sort, x.created_at), '[]'::jsonb)
  into v_entregas
  from (
    select i.name, i.sort, i.created_at
    from public.ops_checklist_items i
    join public.ops_checklists c on c.id = i.checklist_id
    where c.client_id = v_client_id
      and i.visible_to_client = true
      and i.done = false
      and i.responsible = 'equipe'
    limit 12
  ) x;

  -- O que o cliente precisa fazer: mesma fonte, responsavel CLIENTE.
  select coalesce(jsonb_agg(jsonb_build_object('nome', x.name) order by x.sort, x.created_at), '[]'::jsonb)
  into v_o_que_fazer
  from (
    select i.name, i.sort, i.created_at
    from public.ops_checklist_items i
    join public.ops_checklists c on c.id = i.checklist_id
    where c.client_id = v_client_id
      and i.visible_to_client = true
      and i.done = false
      and i.responsible = 'cliente'
    limit 20
  ) x;

  -- Tarefas visiveis do board do cliente (resgate da antiga ops_portal_data).
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'titulo', t.title,
        'status_nome', s.name,
        'prioridade', t.priority::text,
        'prazo', t.due_date
      )
      order by s.sort nulls last, t.sort, t.created_at
    ),
    '[]'::jsonb
  )
  into v_tarefas
  from public.ops_tasks t
  left join public.ops_board_statuses s on s.id = t.status_id
  where t.board_id = v_board_id
    and t.visible_to_client = true;

  -- Documentos liberados: anexos de nivel cliente (task_id nulo) com
  -- visible_to_client = true. storage_path vai no payload so porque a
  -- assinatura da URL acontece client-side via Supabase Storage, com a
  -- policy da secao 4 como trava.
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', a.id,
        'nome', a.filename,
        'tamanho', a.size,
        'em', a.created_at,
        'caminho', a.storage_path
      )
      order by a.created_at desc
    ),
    '[]'::jsonb
  )
  into v_documentos
  from public.ops_attachments a
  where a.client_id = v_client_id
    and a.task_id is null
    and a.visible_to_client = true;

  -- Credenciais liberadas: so metadados (nunca o ciphertext). A
  -- revelacao de verdade e um passo separado, ops_portal_credential_reveal.
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', c.id,
        'ferramenta', c.tool_name,
        'rotulo', c.label,
        'usuario', c.username
      )
      order by c.tool_name
    ),
    '[]'::jsonb
  )
  into v_credenciais
  from public.ops_credential_portal_grants g
  join public.ops_credentials c on c.id = g.credential_id
  where g.client_id = v_client_id;

  -- Total de horas da conta: chamados + tarefas do board do cliente.
  select coalesce(sum(te.duration_ms), 0) into v_horas_ms
  from public.ops_time_entries te
  where te.ended_at is not null
    and (
      te.ticket_id in (
        select id from public.ops_tickets
        where client_id = v_client_id and source != 'interno'
      )
      or te.task_id in (
        select tk.id from public.ops_tasks tk
        join public.ops_boards b on b.id = tk.board_id
        where b.client_id = v_client_id
      )
    );

  return jsonb_build_object(
    'client_name', v_client.name,
    'tickets', v_tickets,
    'horas_total_ms', v_horas_ms,
    'status_projeto', jsonb_build_object(
      'label', v_client_status_label,
      'progress_percent', v_progress_percent,
      'entregas', v_entregas,
      'tarefas', v_tarefas
    ),
    'o_que_fazer', v_o_que_fazer,
    'documentos', v_documentos,
    'credenciais', v_credenciais
  );
end;
$function$
;
CREATE OR REPLACE FUNCTION public.ops_reveal_ciphertext(p_credential_id uuid, p_kind text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_role public.ops_role;
  v_ciphertext text;
  v_allowed boolean;
begin
  if v_uid is null then
    raise exception 'Não autenticado.';
  end if;

  if p_kind not in ('view', 'copy') then
    raise exception 'Ação inválida: %', p_kind;
  end if;

  select role into v_role from public.ops_profiles where user_id = v_uid;

  select exists (
    select 1
    from public.ops_credentials c
    where c.id = p_credential_id
      and (
        v_role = 'owner'
        or exists (
          select 1 from public.ops_credential_grants g
          where g.credential_id = c.id and g.user_id = v_uid
        )
      )
  ) into v_allowed;

  if not v_allowed then
    raise exception 'Sem acesso a esta credencial.';
  end if;

  select c.secret_ciphertext into v_ciphertext
  from public.ops_credentials c
  where c.id = p_credential_id;

  if v_ciphertext is null then
    raise exception 'Credencial não encontrada.';
  end if;

  insert into public.ops_credential_access_log (credential_id, user_id, action)
  values (p_credential_id, v_uid, p_kind::public.ops_credential_action);

  return v_ciphertext;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.ops_set_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  new.updated_at = now();
  return new;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.ops_task_member(p_task_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.ops_tasks t
    where t.id = p_task_id and public.ops_is_board_member(t.board_id)
  );
$function$
;
CREATE OR REPLACE FUNCTION public.ops_tickets_touch()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
begin
  new.updated_at := now();
  return new;
end;
$function$
;

-- TRIGGERS
CREATE TRIGGER ops_boards_set_updated_at BEFORE UPDATE ON public.ops_boards FOR EACH ROW EXECUTE FUNCTION ops_set_updated_at();
CREATE TRIGGER ops_client_financials_set_updated_at BEFORE UPDATE ON public.ops_client_financials FOR EACH ROW EXECUTE FUNCTION ops_set_updated_at();
CREATE TRIGGER ops_clients_set_updated_at BEFORE UPDATE ON public.ops_clients FOR EACH ROW EXECUTE FUNCTION ops_set_updated_at();
CREATE TRIGGER ops_credentials_set_updated_at BEFORE UPDATE ON public.ops_credentials FOR EACH ROW EXECUTE FUNCTION ops_set_updated_at();
CREATE TRIGGER ops_profiles_set_updated_at BEFORE UPDATE ON public.ops_profiles FOR EACH ROW EXECUTE FUNCTION ops_set_updated_at();
CREATE TRIGGER ops_tasks_set_updated_at BEFORE UPDATE ON public.ops_tasks FOR EACH ROW EXECUTE FUNCTION ops_set_updated_at();
CREATE TRIGGER ops_tickets_touch_trg BEFORE UPDATE ON public.ops_tickets FOR EACH ROW EXECUTE FUNCTION ops_tickets_touch();

-- RLS
alter table public.ops_activity_log enable row level security;
alter table public.ops_alerts enable row level security;
alter table public.ops_app_config enable row level security;
alter table public.ops_attachments enable row level security;
alter table public.ops_board_members enable row level security;
alter table public.ops_board_statuses enable row level security;
alter table public.ops_boards enable row level security;
alter table public.ops_checklist_items enable row level security;
alter table public.ops_checklists enable row level security;
alter table public.ops_client_financials enable row level security;
alter table public.ops_clients enable row level security;
alter table public.ops_comments enable row level security;
alter table public.ops_credential_access_log enable row level security;
alter table public.ops_credential_grants enable row level security;
alter table public.ops_credential_portal_access_log enable row level security;
alter table public.ops_credential_portal_grants enable row level security;
alter table public.ops_credentials enable row level security;
alter table public.ops_invite_roles enable row level security;
alter table public.ops_portal_tokens enable row level security;
alter table public.ops_profiles enable row level security;
alter table public.ops_tasks enable row level security;
alter table public.ops_ticket_messages enable row level security;
alter table public.ops_tickets enable row level security;
alter table public.ops_time_entries enable row level security;

-- POLICIES
create policy ops_activity_log_owner_all on public.ops_activity_log as PERMISSIVE for ALL to public using ((ops_current_role() = 'owner'::ops_role)) with check ((ops_current_role() = 'owner'::ops_role));
create policy ops_alerts_owner_all on public.ops_alerts as PERMISSIVE for ALL to authenticated using ((ops_current_role() = 'owner'::ops_role)) with check ((ops_current_role() = 'owner'::ops_role));
create policy ops_attachments_delete on public.ops_attachments as PERMISSIVE for DELETE to public using (((ops_current_role() = 'owner'::ops_role) OR ((task_id IS NOT NULL) AND ops_task_member(task_id)) OR ((client_id IS NOT NULL) AND ops_client_member(client_id))));
create policy ops_attachments_insert on public.ops_attachments as PERMISSIVE for INSERT to public with check (((ops_current_role() = 'owner'::ops_role) OR ((task_id IS NOT NULL) AND ops_task_member(task_id)) OR ((client_id IS NOT NULL) AND ops_client_member(client_id))));
create policy ops_attachments_select on public.ops_attachments as PERMISSIVE for SELECT to public using (((ops_current_role() = 'owner'::ops_role) OR ((task_id IS NOT NULL) AND ops_task_member(task_id)) OR ((client_id IS NOT NULL) AND ops_client_member(client_id))));
create policy ops_attachments_update on public.ops_attachments as PERMISSIVE for UPDATE to public using (((ops_current_role() = 'owner'::ops_role) OR ((task_id IS NOT NULL) AND ops_task_member(task_id)) OR ((client_id IS NOT NULL) AND ops_client_member(client_id)))) with check (((ops_current_role() = 'owner'::ops_role) OR ((task_id IS NOT NULL) AND ops_task_member(task_id)) OR ((client_id IS NOT NULL) AND ops_client_member(client_id))));
create policy ops_board_members_owner_delete on public.ops_board_members as PERMISSIVE for DELETE to public using ((ops_current_role() = 'owner'::ops_role));
create policy ops_board_members_owner_update on public.ops_board_members as PERMISSIVE for UPDATE to public using ((ops_current_role() = 'owner'::ops_role)) with check ((ops_current_role() = 'owner'::ops_role));
create policy ops_board_members_owner_write on public.ops_board_members as PERMISSIVE for INSERT to public with check ((ops_current_role() = 'owner'::ops_role));
create policy ops_board_members_select on public.ops_board_members as PERMISSIVE for SELECT to public using (((ops_current_role() = 'owner'::ops_role) OR (user_id = auth.uid()) OR ops_is_board_member(board_id)));
create policy ops_board_statuses_owner_delete on public.ops_board_statuses as PERMISSIVE for DELETE to public using ((ops_current_role() = 'owner'::ops_role));
create policy ops_board_statuses_owner_update on public.ops_board_statuses as PERMISSIVE for UPDATE to public using ((ops_current_role() = 'owner'::ops_role)) with check ((ops_current_role() = 'owner'::ops_role));
create policy ops_board_statuses_owner_write on public.ops_board_statuses as PERMISSIVE for INSERT to public with check ((ops_current_role() = 'owner'::ops_role));
create policy ops_board_statuses_select on public.ops_board_statuses as PERMISSIVE for SELECT to public using (((ops_current_role() = 'owner'::ops_role) OR ops_is_board_member(board_id)));
create policy ops_boards_owner_delete on public.ops_boards as PERMISSIVE for DELETE to public using ((ops_current_role() = 'owner'::ops_role));
create policy ops_boards_owner_update on public.ops_boards as PERMISSIVE for UPDATE to public using ((ops_current_role() = 'owner'::ops_role)) with check ((ops_current_role() = 'owner'::ops_role));
create policy ops_boards_owner_write on public.ops_boards as PERMISSIVE for INSERT to public with check ((ops_current_role() = 'owner'::ops_role));
create policy ops_boards_select on public.ops_boards as PERMISSIVE for SELECT to public using (((ops_current_role() = 'owner'::ops_role) OR ops_is_board_member(id)));
create policy ops_checklist_items_delete on public.ops_checklist_items as PERMISSIVE for DELETE to public using ((EXISTS ( SELECT 1
   FROM ops_checklists c
  WHERE ((c.id = ops_checklist_items.checklist_id) AND ((ops_current_role() = 'owner'::ops_role) OR ((c.task_id IS NOT NULL) AND ops_task_member(c.task_id)) OR ((c.client_id IS NOT NULL) AND ops_client_member(c.client_id)))))));
create policy ops_checklist_items_insert on public.ops_checklist_items as PERMISSIVE for INSERT to public with check ((EXISTS ( SELECT 1
   FROM ops_checklists c
  WHERE ((c.id = ops_checklist_items.checklist_id) AND ((ops_current_role() = 'owner'::ops_role) OR ((c.task_id IS NOT NULL) AND ops_task_member(c.task_id)) OR ((c.client_id IS NOT NULL) AND ops_client_member(c.client_id)))))));
create policy ops_checklist_items_select on public.ops_checklist_items as PERMISSIVE for SELECT to public using ((EXISTS ( SELECT 1
   FROM ops_checklists c
  WHERE ((c.id = ops_checklist_items.checklist_id) AND ((ops_current_role() = 'owner'::ops_role) OR ((c.task_id IS NOT NULL) AND ops_task_member(c.task_id)) OR ((c.client_id IS NOT NULL) AND ops_client_member(c.client_id)))))));
create policy ops_checklist_items_update on public.ops_checklist_items as PERMISSIVE for UPDATE to public using ((EXISTS ( SELECT 1
   FROM ops_checklists c
  WHERE ((c.id = ops_checklist_items.checklist_id) AND ((ops_current_role() = 'owner'::ops_role) OR ((c.task_id IS NOT NULL) AND ops_task_member(c.task_id)) OR ((c.client_id IS NOT NULL) AND ops_client_member(c.client_id))))))) with check ((EXISTS ( SELECT 1
   FROM ops_checklists c
  WHERE ((c.id = ops_checklist_items.checklist_id) AND ((ops_current_role() = 'owner'::ops_role) OR ((c.task_id IS NOT NULL) AND ops_task_member(c.task_id)) OR ((c.client_id IS NOT NULL) AND ops_client_member(c.client_id)))))));
create policy ops_checklists_delete on public.ops_checklists as PERMISSIVE for DELETE to public using (((ops_current_role() = 'owner'::ops_role) OR ((task_id IS NOT NULL) AND ops_task_member(task_id)) OR ((client_id IS NOT NULL) AND ops_client_member(client_id))));
create policy ops_checklists_insert on public.ops_checklists as PERMISSIVE for INSERT to public with check (((ops_current_role() = 'owner'::ops_role) OR ((task_id IS NOT NULL) AND ops_task_member(task_id)) OR ((client_id IS NOT NULL) AND ops_client_member(client_id))));
create policy ops_checklists_select on public.ops_checklists as PERMISSIVE for SELECT to public using (((ops_current_role() = 'owner'::ops_role) OR ((task_id IS NOT NULL) AND ops_task_member(task_id)) OR ((client_id IS NOT NULL) AND ops_client_member(client_id))));
create policy ops_checklists_update on public.ops_checklists as PERMISSIVE for UPDATE to public using (((ops_current_role() = 'owner'::ops_role) OR ((task_id IS NOT NULL) AND ops_task_member(task_id)) OR ((client_id IS NOT NULL) AND ops_client_member(client_id)))) with check (((ops_current_role() = 'owner'::ops_role) OR ((task_id IS NOT NULL) AND ops_task_member(task_id)) OR ((client_id IS NOT NULL) AND ops_client_member(client_id))));
create policy ops_client_financials_owner_all on public.ops_client_financials as PERMISSIVE for ALL to public using ((ops_current_role() = 'owner'::ops_role)) with check ((ops_current_role() = 'owner'::ops_role));
create policy ops_clients_owner_delete on public.ops_clients as PERMISSIVE for DELETE to public using ((ops_current_role() = 'owner'::ops_role));
create policy ops_clients_owner_update on public.ops_clients as PERMISSIVE for UPDATE to public using ((ops_current_role() = 'owner'::ops_role)) with check ((ops_current_role() = 'owner'::ops_role));
create policy ops_clients_owner_write on public.ops_clients as PERMISSIVE for INSERT to public with check ((ops_current_role() = 'owner'::ops_role));
create policy ops_clients_select on public.ops_clients as PERMISSIVE for SELECT to public using (((ops_current_role() = 'owner'::ops_role) OR ops_client_member(id)));
create policy ops_comments_delete on public.ops_comments as PERMISSIVE for DELETE to public using (((ops_current_role() = 'owner'::ops_role) OR ((author_id = auth.uid()) AND ops_task_member(task_id))));
create policy ops_comments_insert on public.ops_comments as PERMISSIVE for INSERT to public with check (((author_id = auth.uid()) AND ((ops_current_role() = 'owner'::ops_role) OR ops_task_member(task_id))));
create policy ops_comments_select on public.ops_comments as PERMISSIVE for SELECT to public using (((ops_current_role() = 'owner'::ops_role) OR ops_task_member(task_id)));
create policy ops_comments_update on public.ops_comments as PERMISSIVE for UPDATE to public using (((ops_current_role() = 'owner'::ops_role) OR ((author_id = auth.uid()) AND ops_task_member(task_id)))) with check (((ops_current_role() = 'owner'::ops_role) OR ((author_id = auth.uid()) AND ops_task_member(task_id))));
create policy ops_credential_access_log_insert on public.ops_credential_access_log as PERMISSIVE for INSERT to public with check ((user_id = auth.uid()));
create policy ops_credential_access_log_select on public.ops_credential_access_log as PERMISSIVE for SELECT to public using ((ops_current_role() = 'owner'::ops_role));
create policy ops_credential_grants_owner_delete on public.ops_credential_grants as PERMISSIVE for DELETE to public using ((ops_current_role() = 'owner'::ops_role));
create policy ops_credential_grants_owner_update on public.ops_credential_grants as PERMISSIVE for UPDATE to public using ((ops_current_role() = 'owner'::ops_role)) with check ((ops_current_role() = 'owner'::ops_role));
create policy ops_credential_grants_owner_write on public.ops_credential_grants as PERMISSIVE for INSERT to public with check ((ops_current_role() = 'owner'::ops_role));
create policy ops_credential_grants_select on public.ops_credential_grants as PERMISSIVE for SELECT to public using (((ops_current_role() = 'owner'::ops_role) OR (user_id = auth.uid())));
create policy ops_credential_portal_access_log_select on public.ops_credential_portal_access_log as PERMISSIVE for SELECT to public using ((ops_current_role() = 'owner'::ops_role));
create policy ops_credential_portal_grants_owner_all on public.ops_credential_portal_grants as PERMISSIVE for ALL to public using ((ops_current_role() = 'owner'::ops_role)) with check ((ops_current_role() = 'owner'::ops_role));
create policy ops_credentials_owner_delete on public.ops_credentials as PERMISSIVE for DELETE to public using ((ops_current_role() = 'owner'::ops_role));
create policy ops_credentials_owner_update on public.ops_credentials as PERMISSIVE for UPDATE to public using ((ops_current_role() = 'owner'::ops_role)) with check ((ops_current_role() = 'owner'::ops_role));
create policy ops_credentials_owner_write on public.ops_credentials as PERMISSIVE for INSERT to public with check ((ops_current_role() = 'owner'::ops_role));
create policy ops_credentials_select on public.ops_credentials as PERMISSIVE for SELECT to public using (((ops_current_role() = 'owner'::ops_role) OR (EXISTS ( SELECT 1
   FROM ops_credential_grants g
  WHERE ((g.credential_id = ops_credentials.id) AND (g.user_id = auth.uid()))))));
create policy ops_invite_roles_owner_all on public.ops_invite_roles as PERMISSIVE for ALL to public using ((ops_current_role() = 'owner'::ops_role)) with check ((ops_current_role() = 'owner'::ops_role));
create policy ops_portal_tokens_owner_all on public.ops_portal_tokens as PERMISSIVE for ALL to public using ((ops_current_role() = 'owner'::ops_role)) with check ((ops_current_role() = 'owner'::ops_role));
create policy ops_profiles_owner_delete on public.ops_profiles as PERMISSIVE for DELETE to public using ((ops_current_role() = 'owner'::ops_role));
create policy ops_profiles_owner_update on public.ops_profiles as PERMISSIVE for UPDATE to public using ((ops_current_role() = 'owner'::ops_role)) with check ((ops_current_role() = 'owner'::ops_role));
create policy ops_profiles_owner_write on public.ops_profiles as PERMISSIVE for INSERT to public with check ((ops_current_role() = 'owner'::ops_role));
create policy ops_profiles_select on public.ops_profiles as PERMISSIVE for SELECT to public using (((user_id = auth.uid()) OR (ops_current_role() = 'owner'::ops_role) OR (EXISTS ( SELECT 1
   FROM (ops_board_members bm1
     JOIN ops_board_members bm2 ON ((bm2.board_id = bm1.board_id)))
  WHERE ((bm1.user_id = auth.uid()) AND (bm2.user_id = ops_profiles.user_id))))));
create policy ops_tasks_delete on public.ops_tasks as PERMISSIVE for DELETE to authenticated using (((ops_current_role() = 'owner'::ops_role) OR ((created_by = auth.uid()) AND ops_is_board_member(board_id))));
create policy ops_tasks_insert on public.ops_tasks as PERMISSIVE for INSERT to public with check (((ops_current_role() = 'owner'::ops_role) OR ops_is_board_member(board_id)));
create policy ops_tasks_select on public.ops_tasks as PERMISSIVE for SELECT to public using (((ops_current_role() = 'owner'::ops_role) OR ops_is_board_member(board_id)));
create policy ops_tasks_update on public.ops_tasks as PERMISSIVE for UPDATE to public using (((ops_current_role() = 'owner'::ops_role) OR ops_is_board_member(board_id))) with check (((ops_current_role() = 'owner'::ops_role) OR ops_is_board_member(board_id)));
create policy ops_ticket_messages_owner_all on public.ops_ticket_messages as PERMISSIVE for ALL to authenticated using ((ops_current_role() = 'owner'::ops_role)) with check ((ops_current_role() = 'owner'::ops_role));
create policy ops_tickets_owner_all on public.ops_tickets as PERMISSIVE for ALL to authenticated using ((ops_current_role() = 'owner'::ops_role)) with check ((ops_current_role() = 'owner'::ops_role));
create policy ops_time_entries_delete on public.ops_time_entries as PERMISSIVE for DELETE to public using (((ops_current_role() = 'owner'::ops_role) OR (user_id = auth.uid())));
create policy ops_time_entries_insert on public.ops_time_entries as PERMISSIVE for INSERT to public with check (((ops_current_role() = 'owner'::ops_role) OR (user_id = auth.uid())));
create policy ops_time_entries_select on public.ops_time_entries as PERMISSIVE for SELECT to public using (((ops_current_role() = 'owner'::ops_role) OR (user_id = auth.uid())));
create policy ops_time_entries_update on public.ops_time_entries as PERMISSIVE for UPDATE to public using (((ops_current_role() = 'owner'::ops_role) OR (user_id = auth.uid()))) with check (((ops_current_role() = 'owner'::ops_role) OR (user_id = auth.uid())));

-- GRANTS DE TABELA
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_activity_log to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_activity_log to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_activity_log to service_role;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_alerts to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_alerts to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_alerts to service_role;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_app_config to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_app_config to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_app_config to service_role;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_attachments to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_attachments to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_attachments to service_role;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_board_members to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_board_members to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_board_members to service_role;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_board_statuses to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_board_statuses to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_board_statuses to service_role;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_boards to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_boards to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_boards to service_role;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_checklist_items to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_checklist_items to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_checklist_items to service_role;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_checklists to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_checklists to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_checklists to service_role;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_client_financials to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_client_financials to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_client_financials to service_role;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_clients to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_clients to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_clients to service_role;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_comments to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_comments to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_comments to service_role;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_credential_access_log to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_credential_access_log to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_credential_access_log to service_role;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_credential_grants to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_credential_grants to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_credential_grants to service_role;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_credential_portal_access_log to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_credential_portal_access_log to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_credential_portal_access_log to service_role;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_credential_portal_grants to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_credential_portal_grants to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_credential_portal_grants to service_role;
grant DELETE, INSERT, REFERENCES, TRIGGER, TRUNCATE, UPDATE on public.ops_credentials to anon;
grant DELETE, INSERT, REFERENCES, TRIGGER, TRUNCATE, UPDATE on public.ops_credentials to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_credentials to service_role;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_invite_roles to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_invite_roles to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_invite_roles to service_role;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_portal_tokens to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_portal_tokens to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_portal_tokens to service_role;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_profiles to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_profiles to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_profiles to service_role;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_tasks to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_tasks to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_tasks to service_role;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_ticket_messages to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_ticket_messages to service_role;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_tickets to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_tickets to service_role;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_time_entries to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_time_entries to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.ops_time_entries to service_role;

-- GRANTS DE COLUNA (o REVOKE que protege secret_ciphertext)
grant INSERT (action, actor_id, at, entity_id, entity_type, id, payload) on public.ops_activity_log to anon;
grant REFERENCES (action, actor_id, at, entity_id, entity_type, id, payload) on public.ops_activity_log to anon;
grant SELECT (action, actor_id, at, entity_id, entity_type, id, payload) on public.ops_activity_log to anon;
grant UPDATE (action, actor_id, at, entity_id, entity_type, id, payload) on public.ops_activity_log to anon;
grant INSERT (action, actor_id, at, entity_id, entity_type, id, payload) on public.ops_activity_log to authenticated;
grant REFERENCES (action, actor_id, at, entity_id, entity_type, id, payload) on public.ops_activity_log to authenticated;
grant SELECT (action, actor_id, at, entity_id, entity_type, id, payload) on public.ops_activity_log to authenticated;
grant UPDATE (action, actor_id, at, entity_id, entity_type, id, payload) on public.ops_activity_log to authenticated;
grant INSERT (client_id, created_at, created_by, description, flow_name, id, payload, resolved_at, resolved_by, source, status, title) on public.ops_alerts to anon;
grant REFERENCES (client_id, created_at, created_by, description, flow_name, id, payload, resolved_at, resolved_by, source, status, title) on public.ops_alerts to anon;
grant SELECT (client_id, created_at, created_by, description, flow_name, id, payload, resolved_at, resolved_by, source, status, title) on public.ops_alerts to anon;
grant UPDATE (client_id, created_at, created_by, description, flow_name, id, payload, resolved_at, resolved_by, source, status, title) on public.ops_alerts to anon;
grant INSERT (client_id, created_at, created_by, description, flow_name, id, payload, resolved_at, resolved_by, source, status, title) on public.ops_alerts to authenticated;
grant REFERENCES (client_id, created_at, created_by, description, flow_name, id, payload, resolved_at, resolved_by, source, status, title) on public.ops_alerts to authenticated;
grant SELECT (client_id, created_at, created_by, description, flow_name, id, payload, resolved_at, resolved_by, source, status, title) on public.ops_alerts to authenticated;
grant UPDATE (client_id, created_at, created_by, description, flow_name, id, payload, resolved_at, resolved_by, source, status, title) on public.ops_alerts to authenticated;
grant INSERT (key, value) on public.ops_app_config to anon;
grant REFERENCES (key, value) on public.ops_app_config to anon;
grant SELECT (key, value) on public.ops_app_config to anon;
grant UPDATE (key, value) on public.ops_app_config to anon;
grant INSERT (key, value) on public.ops_app_config to authenticated;
grant REFERENCES (key, value) on public.ops_app_config to authenticated;
grant SELECT (key, value) on public.ops_app_config to authenticated;
grant UPDATE (key, value) on public.ops_app_config to authenticated;
grant INSERT (client_id, created_at, filename, id, size, storage_path, task_id, uploaded_by, visible_to_client) on public.ops_attachments to anon;
grant REFERENCES (client_id, created_at, filename, id, size, storage_path, task_id, uploaded_by, visible_to_client) on public.ops_attachments to anon;
grant SELECT (client_id, created_at, filename, id, size, storage_path, task_id, uploaded_by, visible_to_client) on public.ops_attachments to anon;
grant UPDATE (client_id, created_at, filename, id, size, storage_path, task_id, uploaded_by, visible_to_client) on public.ops_attachments to anon;
grant INSERT (client_id, created_at, filename, id, size, storage_path, task_id, uploaded_by, visible_to_client) on public.ops_attachments to authenticated;
grant REFERENCES (client_id, created_at, filename, id, size, storage_path, task_id, uploaded_by, visible_to_client) on public.ops_attachments to authenticated;
grant SELECT (client_id, created_at, filename, id, size, storage_path, task_id, uploaded_by, visible_to_client) on public.ops_attachments to authenticated;
grant UPDATE (client_id, created_at, filename, id, size, storage_path, task_id, uploaded_by, visible_to_client) on public.ops_attachments to authenticated;
grant INSERT (added_at, board_id, user_id) on public.ops_board_members to anon;
grant REFERENCES (added_at, board_id, user_id) on public.ops_board_members to anon;
grant SELECT (added_at, board_id, user_id) on public.ops_board_members to anon;
grant UPDATE (added_at, board_id, user_id) on public.ops_board_members to anon;
grant INSERT (added_at, board_id, user_id) on public.ops_board_members to authenticated;
grant REFERENCES (added_at, board_id, user_id) on public.ops_board_members to authenticated;
grant SELECT (added_at, board_id, user_id) on public.ops_board_members to authenticated;
grant UPDATE (added_at, board_id, user_id) on public.ops_board_members to authenticated;
grant INSERT (board_id, color, group_kind, id, name, sort) on public.ops_board_statuses to anon;
grant REFERENCES (board_id, color, group_kind, id, name, sort) on public.ops_board_statuses to anon;
grant SELECT (board_id, color, group_kind, id, name, sort) on public.ops_board_statuses to anon;
grant UPDATE (board_id, color, group_kind, id, name, sort) on public.ops_board_statuses to anon;
grant INSERT (board_id, color, group_kind, id, name, sort) on public.ops_board_statuses to authenticated;
grant REFERENCES (board_id, color, group_kind, id, name, sort) on public.ops_board_statuses to authenticated;
grant SELECT (board_id, color, group_kind, id, name, sort) on public.ops_board_statuses to authenticated;
grant UPDATE (board_id, color, group_kind, id, name, sort) on public.ops_board_statuses to authenticated;
grant INSERT (archived, client_id, created_at, id, name, type, updated_at) on public.ops_boards to anon;
grant REFERENCES (archived, client_id, created_at, id, name, type, updated_at) on public.ops_boards to anon;
grant SELECT (archived, client_id, created_at, id, name, type, updated_at) on public.ops_boards to anon;
grant UPDATE (archived, client_id, created_at, id, name, type, updated_at) on public.ops_boards to anon;
grant INSERT (archived, client_id, created_at, id, name, type, updated_at) on public.ops_boards to authenticated;
grant REFERENCES (archived, client_id, created_at, id, name, type, updated_at) on public.ops_boards to authenticated;
grant SELECT (archived, client_id, created_at, id, name, type, updated_at) on public.ops_boards to authenticated;
grant UPDATE (archived, client_id, created_at, id, name, type, updated_at) on public.ops_boards to authenticated;
grant INSERT (checklist_id, created_at, done, id, name, parent_item_id, responsible, sort, visible_to_client) on public.ops_checklist_items to anon;
grant REFERENCES (checklist_id, created_at, done, id, name, parent_item_id, responsible, sort, visible_to_client) on public.ops_checklist_items to anon;
grant SELECT (checklist_id, created_at, done, id, name, parent_item_id, responsible, sort, visible_to_client) on public.ops_checklist_items to anon;
grant UPDATE (checklist_id, created_at, done, id, name, parent_item_id, responsible, sort, visible_to_client) on public.ops_checklist_items to anon;
grant INSERT (checklist_id, created_at, done, id, name, parent_item_id, responsible, sort, visible_to_client) on public.ops_checklist_items to authenticated;
grant REFERENCES (checklist_id, created_at, done, id, name, parent_item_id, responsible, sort, visible_to_client) on public.ops_checklist_items to authenticated;
grant SELECT (checklist_id, created_at, done, id, name, parent_item_id, responsible, sort, visible_to_client) on public.ops_checklist_items to authenticated;
grant UPDATE (checklist_id, created_at, done, id, name, parent_item_id, responsible, sort, visible_to_client) on public.ops_checklist_items to authenticated;
grant INSERT (client_id, created_at, id, name, task_id) on public.ops_checklists to anon;
grant REFERENCES (client_id, created_at, id, name, task_id) on public.ops_checklists to anon;
grant SELECT (client_id, created_at, id, name, task_id) on public.ops_checklists to anon;
grant UPDATE (client_id, created_at, id, name, task_id) on public.ops_checklists to anon;
grant INSERT (client_id, created_at, id, name, task_id) on public.ops_checklists to authenticated;
grant REFERENCES (client_id, created_at, id, name, task_id) on public.ops_checklists to authenticated;
grant SELECT (client_id, created_at, id, name, task_id) on public.ops_checklists to authenticated;
grant UPDATE (client_id, created_at, id, name, task_id) on public.ops_checklists to authenticated;
grant INSERT (client_id, created_at, id, notas, recorrencia_mensal, updated_at, valor_contrato) on public.ops_client_financials to anon;
grant REFERENCES (client_id, created_at, id, notas, recorrencia_mensal, updated_at, valor_contrato) on public.ops_client_financials to anon;
grant SELECT (client_id, created_at, id, notas, recorrencia_mensal, updated_at, valor_contrato) on public.ops_client_financials to anon;
grant UPDATE (client_id, created_at, id, notas, recorrencia_mensal, updated_at, valor_contrato) on public.ops_client_financials to anon;
grant INSERT (client_id, created_at, id, notas, recorrencia_mensal, updated_at, valor_contrato) on public.ops_client_financials to authenticated;
grant REFERENCES (client_id, created_at, id, notas, recorrencia_mensal, updated_at, valor_contrato) on public.ops_client_financials to authenticated;
grant SELECT (client_id, created_at, id, notas, recorrencia_mensal, updated_at, valor_contrato) on public.ops_client_financials to authenticated;
grant UPDATE (client_id, created_at, id, notas, recorrencia_mensal, updated_at, valor_contrato) on public.ops_client_financials to authenticated;
grant INSERT (cnpj, cpf, created_at, email, endereco, id, name, produto, slug, socio_admin, start_date, status, tempo_implementacao, updated_at, whatsapp) on public.ops_clients to anon;
grant REFERENCES (cnpj, cpf, created_at, email, endereco, id, name, produto, slug, socio_admin, start_date, status, tempo_implementacao, updated_at, whatsapp) on public.ops_clients to anon;
grant SELECT (cnpj, cpf, created_at, email, endereco, id, name, produto, slug, socio_admin, start_date, status, tempo_implementacao, updated_at, whatsapp) on public.ops_clients to anon;
grant UPDATE (cnpj, cpf, created_at, email, endereco, id, name, produto, slug, socio_admin, start_date, status, tempo_implementacao, updated_at, whatsapp) on public.ops_clients to anon;
grant INSERT (cnpj, cpf, created_at, email, endereco, id, name, produto, slug, socio_admin, start_date, status, tempo_implementacao, updated_at, whatsapp) on public.ops_clients to authenticated;
grant REFERENCES (cnpj, cpf, created_at, email, endereco, id, name, produto, slug, socio_admin, start_date, status, tempo_implementacao, updated_at, whatsapp) on public.ops_clients to authenticated;
grant SELECT (cnpj, cpf, created_at, email, endereco, id, name, produto, slug, socio_admin, start_date, status, tempo_implementacao, updated_at, whatsapp) on public.ops_clients to authenticated;
grant UPDATE (cnpj, cpf, created_at, email, endereco, id, name, produto, slug, socio_admin, start_date, status, tempo_implementacao, updated_at, whatsapp) on public.ops_clients to authenticated;
grant INSERT (author_id, body, created_at, id, task_id) on public.ops_comments to anon;
grant REFERENCES (author_id, body, created_at, id, task_id) on public.ops_comments to anon;
grant SELECT (author_id, body, created_at, id, task_id) on public.ops_comments to anon;
grant UPDATE (author_id, body, created_at, id, task_id) on public.ops_comments to anon;
grant INSERT (author_id, body, created_at, id, task_id) on public.ops_comments to authenticated;
grant REFERENCES (author_id, body, created_at, id, task_id) on public.ops_comments to authenticated;
grant SELECT (author_id, body, created_at, id, task_id) on public.ops_comments to authenticated;
grant UPDATE (author_id, body, created_at, id, task_id) on public.ops_comments to authenticated;
grant INSERT (action, at, credential_id, id, user_id) on public.ops_credential_access_log to anon;
grant REFERENCES (action, at, credential_id, id, user_id) on public.ops_credential_access_log to anon;
grant SELECT (action, at, credential_id, id, user_id) on public.ops_credential_access_log to anon;
grant UPDATE (action, at, credential_id, id, user_id) on public.ops_credential_access_log to anon;
grant INSERT (action, at, credential_id, id, user_id) on public.ops_credential_access_log to authenticated;
grant REFERENCES (action, at, credential_id, id, user_id) on public.ops_credential_access_log to authenticated;
grant SELECT (action, at, credential_id, id, user_id) on public.ops_credential_access_log to authenticated;
grant UPDATE (action, at, credential_id, id, user_id) on public.ops_credential_access_log to authenticated;
grant INSERT (credential_id, granted_at, granted_by, user_id) on public.ops_credential_grants to anon;
grant REFERENCES (credential_id, granted_at, granted_by, user_id) on public.ops_credential_grants to anon;
grant SELECT (credential_id, granted_at, granted_by, user_id) on public.ops_credential_grants to anon;
grant UPDATE (credential_id, granted_at, granted_by, user_id) on public.ops_credential_grants to anon;
grant INSERT (credential_id, granted_at, granted_by, user_id) on public.ops_credential_grants to authenticated;
grant REFERENCES (credential_id, granted_at, granted_by, user_id) on public.ops_credential_grants to authenticated;
grant SELECT (credential_id, granted_at, granted_by, user_id) on public.ops_credential_grants to authenticated;
grant UPDATE (credential_id, granted_at, granted_by, user_id) on public.ops_credential_grants to authenticated;
grant INSERT (client_id, credential_id, id, portal_token, revealed_at) on public.ops_credential_portal_access_log to anon;
grant REFERENCES (client_id, credential_id, id, portal_token, revealed_at) on public.ops_credential_portal_access_log to anon;
grant SELECT (client_id, credential_id, id, portal_token, revealed_at) on public.ops_credential_portal_access_log to anon;
grant UPDATE (client_id, credential_id, id, portal_token, revealed_at) on public.ops_credential_portal_access_log to anon;
grant INSERT (client_id, credential_id, id, portal_token, revealed_at) on public.ops_credential_portal_access_log to authenticated;
grant REFERENCES (client_id, credential_id, id, portal_token, revealed_at) on public.ops_credential_portal_access_log to authenticated;
grant SELECT (client_id, credential_id, id, portal_token, revealed_at) on public.ops_credential_portal_access_log to authenticated;
grant UPDATE (client_id, credential_id, id, portal_token, revealed_at) on public.ops_credential_portal_access_log to authenticated;
grant INSERT (client_id, credential_id, granted_at, granted_by) on public.ops_credential_portal_grants to anon;
grant REFERENCES (client_id, credential_id, granted_at, granted_by) on public.ops_credential_portal_grants to anon;
grant SELECT (client_id, credential_id, granted_at, granted_by) on public.ops_credential_portal_grants to anon;
grant UPDATE (client_id, credential_id, granted_at, granted_by) on public.ops_credential_portal_grants to anon;
grant INSERT (client_id, credential_id, granted_at, granted_by) on public.ops_credential_portal_grants to authenticated;
grant REFERENCES (client_id, credential_id, granted_at, granted_by) on public.ops_credential_portal_grants to authenticated;
grant SELECT (client_id, credential_id, granted_at, granted_by) on public.ops_credential_portal_grants to authenticated;
grant UPDATE (client_id, credential_id, granted_at, granted_by) on public.ops_credential_portal_grants to authenticated;
grant INSERT (client_id, created_at, created_by, id, label, notes, secret_ciphertext, tool_name, updated_at, username) on public.ops_credentials to anon;
grant REFERENCES (client_id, created_at, created_by, id, label, notes, secret_ciphertext, tool_name, updated_at, username) on public.ops_credentials to anon;
grant UPDATE (client_id, created_at, created_by, id, label, notes, secret_ciphertext, tool_name, updated_at, username) on public.ops_credentials to anon;
grant INSERT (client_id, created_at, created_by, id, label, notes, secret_ciphertext, tool_name, updated_at, username) on public.ops_credentials to authenticated;
grant REFERENCES (client_id, created_at, created_by, id, label, notes, secret_ciphertext, tool_name, updated_at, username) on public.ops_credentials to authenticated;
grant SELECT (client_id, created_at, created_by, id, label, notes, tool_name, updated_at, username) on public.ops_credentials to authenticated;
grant UPDATE (client_id, created_at, created_by, id, label, notes, secret_ciphertext, tool_name, updated_at, username) on public.ops_credentials to authenticated;
grant INSERT (created_at, email, hourly_rate, role) on public.ops_invite_roles to anon;
grant REFERENCES (created_at, email, hourly_rate, role) on public.ops_invite_roles to anon;
grant SELECT (created_at, email, hourly_rate, role) on public.ops_invite_roles to anon;
grant UPDATE (created_at, email, hourly_rate, role) on public.ops_invite_roles to anon;
grant INSERT (created_at, email, hourly_rate, role) on public.ops_invite_roles to authenticated;
grant REFERENCES (created_at, email, hourly_rate, role) on public.ops_invite_roles to authenticated;
grant SELECT (created_at, email, hourly_rate, role) on public.ops_invite_roles to authenticated;
grant UPDATE (created_at, email, hourly_rate, role) on public.ops_invite_roles to authenticated;
grant INSERT (client_id, created_at, enabled, id, last_seen_at, token) on public.ops_portal_tokens to anon;
grant REFERENCES (client_id, created_at, enabled, id, last_seen_at, token) on public.ops_portal_tokens to anon;
grant SELECT (client_id, created_at, enabled, id, last_seen_at, token) on public.ops_portal_tokens to anon;
grant UPDATE (client_id, created_at, enabled, id, last_seen_at, token) on public.ops_portal_tokens to anon;
grant INSERT (client_id, created_at, enabled, id, last_seen_at, token) on public.ops_portal_tokens to authenticated;
grant REFERENCES (client_id, created_at, enabled, id, last_seen_at, token) on public.ops_portal_tokens to authenticated;
grant SELECT (client_id, created_at, enabled, id, last_seen_at, token) on public.ops_portal_tokens to authenticated;
grant UPDATE (client_id, created_at, enabled, id, last_seen_at, token) on public.ops_portal_tokens to authenticated;
grant INSERT (active, created_at, email, hourly_rate, name, role, updated_at, user_id) on public.ops_profiles to anon;
grant REFERENCES (active, created_at, email, hourly_rate, name, role, updated_at, user_id) on public.ops_profiles to anon;
grant SELECT (active, created_at, email, hourly_rate, name, role, updated_at, user_id) on public.ops_profiles to anon;
grant UPDATE (active, created_at, email, hourly_rate, name, role, updated_at, user_id) on public.ops_profiles to anon;
grant INSERT (active, created_at, email, hourly_rate, name, role, updated_at, user_id) on public.ops_profiles to authenticated;
grant REFERENCES (active, created_at, email, hourly_rate, name, role, updated_at, user_id) on public.ops_profiles to authenticated;
grant SELECT (active, created_at, email, hourly_rate, name, role, updated_at, user_id) on public.ops_profiles to authenticated;
grant UPDATE (active, created_at, email, hourly_rate, name, role, updated_at, user_id) on public.ops_profiles to authenticated;
grant INSERT (assignee_id, board_id, closed_at, created_at, created_by, description, due_date, id, parent_task_id, payload, priority, sort, start_date, status_id, title, updated_at, visible_to_client) on public.ops_tasks to anon;
grant REFERENCES (assignee_id, board_id, closed_at, created_at, created_by, description, due_date, id, parent_task_id, payload, priority, sort, start_date, status_id, title, updated_at, visible_to_client) on public.ops_tasks to anon;
grant SELECT (assignee_id, board_id, closed_at, created_at, created_by, description, due_date, id, parent_task_id, payload, priority, sort, start_date, status_id, title, updated_at, visible_to_client) on public.ops_tasks to anon;
grant UPDATE (assignee_id, board_id, closed_at, created_at, created_by, description, due_date, id, parent_task_id, payload, priority, sort, start_date, status_id, title, updated_at, visible_to_client) on public.ops_tasks to anon;
grant INSERT (assignee_id, board_id, closed_at, created_at, created_by, description, due_date, id, parent_task_id, payload, priority, sort, start_date, status_id, title, updated_at, visible_to_client) on public.ops_tasks to authenticated;
grant REFERENCES (assignee_id, board_id, closed_at, created_at, created_by, description, due_date, id, parent_task_id, payload, priority, sort, start_date, status_id, title, updated_at, visible_to_client) on public.ops_tasks to authenticated;
grant SELECT (assignee_id, board_id, closed_at, created_at, created_by, description, due_date, id, parent_task_id, payload, priority, sort, start_date, status_id, title, updated_at, visible_to_client) on public.ops_tasks to authenticated;
grant UPDATE (assignee_id, board_id, closed_at, created_at, created_by, description, due_date, id, parent_task_id, payload, priority, sort, start_date, status_id, title, updated_at, visible_to_client) on public.ops_tasks to authenticated;
grant INSERT (author_id, author_kind, author_name, body, created_at, id, ticket_id) on public.ops_ticket_messages to authenticated;
grant REFERENCES (author_id, author_kind, author_name, body, created_at, id, ticket_id) on public.ops_ticket_messages to authenticated;
grant SELECT (author_id, author_kind, author_name, body, created_at, id, ticket_id) on public.ops_ticket_messages to authenticated;
grant UPDATE (author_id, author_kind, author_name, body, created_at, id, ticket_id) on public.ops_ticket_messages to authenticated;
grant INSERT (alert_id, client_id, created_at, created_by, description, flow_name, id, opened_by_name, payload, resolved_at, resolved_by, source, status, title, updated_at) on public.ops_tickets to authenticated;
grant REFERENCES (alert_id, client_id, created_at, created_by, description, flow_name, id, opened_by_name, payload, resolved_at, resolved_by, source, status, title, updated_at) on public.ops_tickets to authenticated;
grant SELECT (alert_id, client_id, created_at, created_by, description, flow_name, id, opened_by_name, payload, resolved_at, resolved_by, source, status, title, updated_at) on public.ops_tickets to authenticated;
grant UPDATE (alert_id, client_id, created_at, created_by, description, flow_name, id, opened_by_name, payload, resolved_at, resolved_by, source, status, title, updated_at) on public.ops_tickets to authenticated;
grant INSERT (billable, created_at, description, duration_ms, ended_at, id, started_at, task_id, ticket_id, user_id) on public.ops_time_entries to anon;
grant REFERENCES (billable, created_at, description, duration_ms, ended_at, id, started_at, task_id, ticket_id, user_id) on public.ops_time_entries to anon;
grant SELECT (billable, created_at, description, duration_ms, ended_at, id, started_at, task_id, ticket_id, user_id) on public.ops_time_entries to anon;
grant UPDATE (billable, created_at, description, duration_ms, ended_at, id, started_at, task_id, ticket_id, user_id) on public.ops_time_entries to anon;
grant INSERT (billable, created_at, description, duration_ms, ended_at, id, started_at, task_id, ticket_id, user_id) on public.ops_time_entries to authenticated;
grant REFERENCES (billable, created_at, description, duration_ms, ended_at, id, started_at, task_id, ticket_id, user_id) on public.ops_time_entries to authenticated;
grant SELECT (billable, created_at, description, duration_ms, ended_at, id, started_at, task_id, ticket_id, user_id) on public.ops_time_entries to authenticated;
grant UPDATE (billable, created_at, description, duration_ms, ended_at, id, started_at, task_id, ticket_id, user_id) on public.ops_time_entries to authenticated;

-- =====================================================================
-- ops_0023 · PUSH (2026-08-01). DDL real, copiado da migration
-- migrations/ops_0023_push.sql, que e o que foi aplicado no banco.
-- Fica no fim de proposito: depende de ops_clients, ops_profiles,
-- ops_portal_tokens e ops_current_role(), todos definidos acima. O proximo
-- dump completo dos catalogos absorve este bloco no corpo do arquivo.
-- =====================================================================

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

-- =====================================================================
-- ops_0024 · HORAS EXTRAS (2026-08-03). DDL real, copiado da migration
-- migrations/ops_0024_horas_extras.sql. Inclui a versao nova da
-- ops_portal_tickets (que passou a devolver o saldo de extras).
-- =====================================================================

-- ops_0024 · Horas extras avulsas (crédito) + saldo unificado.
--
-- Contexto: até aqui existia UM tipo de hora, a mensal contratada
-- (ops_client_financials.horas_contratadas_mes), que é fixa por mês e NÃO
-- acumula (usa ou perde). Agora existe um segundo tipo, a hora EXTRA avulsa,
-- lançada na tela de chamados quando o cliente compra fora do pacote ou ganha
-- cortesia.
--
-- As duas se comportam de forma oposta de propósito:
--   mensal → pacote recorrente, zera todo mês.
--   extra  → compra pontual, NÃO expira (evaporar seria tirar do cliente algo
--            que ele pagou).
--
-- Ordem de consumo: gasta PRIMEIRO a mensal, e só depois de esgotá-la come a
-- extra. É o que favorece o cliente: queima antes a hora que ia evaporar de
-- qualquer jeito, em vez de queimar a hora comprada enquanto sobra pacote.
-- Isso não exige "debitar" nada: o excedente de cada mês (consumo acima da
-- mensal) é o que consome o saldo extra, e o cálculo abaixo é derivado disso.
--
-- Só adição: nenhuma tabela existente muda de formato.

-- ---------------------------------------------------------------------------
-- Créditos de hora extra
-- ---------------------------------------------------------------------------

create table if not exists public.ops_client_hour_credits (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.ops_clients(id) on delete cascade,
  -- Sempre positivo: isto é crédito. Estorno se faz apagando a linha, que
  -- deixa rastro no activity log, e não lançando hora negativa (hora negativa
  -- vira relatório impossível de auditar).
  hours numeric not null check (hours > 0 and hours <= 1000),
  -- Por que este cliente ganhou hora. Daqui a três meses é a única resposta.
  note text,
  created_by uuid references public.ops_profiles(user_id),
  created_at timestamptz not null default now()
);

create index if not exists ops_client_hour_credits_client_idx
  on public.ops_client_hour_credits (client_id, created_at desc);

alter table public.ops_client_hour_credits enable row level security;

-- Owner e só owner, em tudo. Conceder hora é ato comercial: um colaborador
-- não pode criar saldo (nem pra si, nem pra cliente nenhum) e nem precisa ler.
-- Mesma régua de ops_client_financials.
drop policy if exists ops_client_hour_credits_owner_all on public.ops_client_hour_credits;
create policy ops_client_hour_credits_owner_all
  on public.ops_client_hour_credits for all to authenticated
  using (public.ops_current_role() = 'owner'::public.ops_role)
  with check (public.ops_current_role() = 'owner'::public.ops_role);

-- ---------------------------------------------------------------------------
-- Resumo de horas do cliente: a fonte única da conta
-- ---------------------------------------------------------------------------
/**
 * Devolve, num jsonb só, tudo que as telas precisam saber sobre horas de um
 * cliente: quanto foi contratado por mês, quanto se consumiu no mês corrente,
 * quanto de extra já foi creditado, quanto de extra já foi comido e o saldo.
 *
 * SECURITY INVOKER de propósito (o padrão): quem protege é a RLS das tabelas
 * que ela lê. Chamada por um owner, enxerga tudo. Chamada por um colaborador
 * ou por anon, ops_client_financials e ops_client_hour_credits devolvem vazio
 * sozinhas e o resultado sai zerado, sem vazar valor nenhum. Chamada de dentro
 * da ops_portal_tickets (que é SECURITY DEFINER), enxerga tudo, como o portal
 * precisa. Uma função, três contextos, nenhuma checagem manual de papel.
 *
 * CRITÉRIO DE CONSUMO: tempo apontado em chamados do cliente (menos os
 * internos) e em tarefas dos boards dele. É exatamente o critério que o portal
 * já usava, e passa a valer também na tela interna, pra existir UM número só
 * no sistema. Chamado interno é trabalho que a equipe decidiu fazer por conta
 * própria, então não consome o pacote de quem não pediu.
 */
create or replace function public.ops_client_hours_summary(p_client_id uuid)
returns jsonb
language plpgsql
stable
set search_path to ''
as $function$
declare
  v_contratadas numeric;
  v_contratadas_ms bigint;
  v_mes_inicio timestamptz;
  v_mes_fim timestamptz;
  v_consumidas_mes_ms bigint;
  v_credito_horas numeric;
  v_primeiro_credito timestamptz;
  v_extra_consumidas_ms bigint := 0;
begin
  if p_client_id is null then
    return null;
  end if;

  select f.horas_contratadas_mes into v_contratadas
  from public.ops_client_financials f
  where f.client_id = p_client_id;

  v_contratadas_ms := coalesce(v_contratadas, 0) * 3600000;

  v_mes_inicio := date_trunc('month', now() at time zone 'America/Sao_Paulo')
                    at time zone 'America/Sao_Paulo';
  v_mes_fim := v_mes_inicio + interval '1 month';

  select coalesce(sum(te.duration_ms), 0) into v_consumidas_mes_ms
  from public.ops_time_entries te
  where te.ended_at is not null
    and te.started_at >= v_mes_inicio
    and te.started_at < v_mes_fim
    and (
      te.ticket_id in (
        select id from public.ops_tickets
        where client_id = p_client_id and source != 'interno'
      )
      or te.task_id in (
        select tk.id from public.ops_tasks tk
        join public.ops_boards b on b.id = tk.board_id
        where b.client_id = p_client_id
      )
    );

  select coalesce(sum(c.hours), 0), min(c.created_at)
    into v_credito_horas, v_primeiro_credito
  from public.ops_client_hour_credits c
  where c.client_id = p_client_id;

  -- Quanto das extras já foi comido: soma, mês a mês, o que passou da mensal.
  -- A contagem começa no mês do PRIMEIRO crédito, nunca antes: excedente de
  -- meses anteriores à compra já foi resolvido de outro jeito, e descontá-lo
  -- faria o crédito nascer pela metade.
  --
  -- Limitação conhecida e aceita: usa a mensal VIGENTE para todos os meses,
  -- porque ops_client_financials guarda só o valor atual, sem histórico. Se um
  -- dia o contrato mudar de tamanho, os meses passados serão recalculados pela
  -- régua nova.
  if v_primeiro_credito is not null then
    select coalesce(sum(greatest(0, m.usado_ms - v_contratadas_ms)), 0)
      into v_extra_consumidas_ms
    from (
      select
        mes.inicio,
        coalesce((
          select sum(te.duration_ms)
          from public.ops_time_entries te
          where te.ended_at is not null
            and te.started_at >= mes.inicio
            and te.started_at < mes.inicio + interval '1 month'
            and (
              te.ticket_id in (
                select id from public.ops_tickets
                where client_id = p_client_id and source != 'interno'
              )
              or te.task_id in (
                select tk.id from public.ops_tasks tk
                join public.ops_boards b on b.id = tk.board_id
                where b.client_id = p_client_id
              )
            )
        ), 0)::bigint as usado_ms
      from (
        select generate_series(
          date_trunc('month', v_primeiro_credito at time zone 'America/Sao_Paulo')
            at time zone 'America/Sao_Paulo',
          v_mes_inicio,
          interval '1 month'
        ) as inicio
      ) mes
    ) m;
  end if;

  return jsonb_build_object(
    'contratadas_mes', v_contratadas,
    'consumidas_mes_ms', v_consumidas_mes_ms,
    'extra_creditadas_ms', (v_credito_horas * 3600000)::bigint,
    'extra_consumidas_ms', least(v_extra_consumidas_ms, (v_credito_horas * 3600000)::bigint),
    'extra_saldo_ms', greatest(0, (v_credito_horas * 3600000)::bigint - v_extra_consumidas_ms)
  );
end;
$function$;

grant execute on function public.ops_client_hours_summary(uuid) to anon, authenticated;


-- ---------------------------------------------------------------------------
-- Portal: passa a devolver o saldo de horas extras
-- ---------------------------------------------------------------------------
-- Definição REAL da função em produção (pg_get_functiondef), com três
-- acréscimos cirúrgicos: a variável v_resumo_horas, a chamada da
-- ops_client_hours_summary e duas chaves novas no jsonb de retorno. Só
-- adição de chave: o frontend antigo ignora o que não conhece, então dá pra
-- subir banco antes de frontend sem quebrar o portal que está no ar.

CREATE OR REPLACE FUNCTION public.ops_portal_tickets(p_token uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_client_id uuid;
  v_client public.ops_clients%rowtype;
  v_client_status_label text;
  v_board_id uuid;
  v_tickets jsonb;
  v_horas_ms bigint;
  v_progress_total int;
  v_progress_done int;
  v_progress_percent int;
  v_entregas jsonb;
  v_tarefas jsonb;
  v_o_que_fazer jsonb;
  v_documentos jsonb;
  v_credenciais jsonb;
  v_mes_inicio timestamptz;
  v_mes_fim timestamptz;
  v_horas_contratadas_mes numeric;
  v_horas_consumidas_mes_ms bigint;
  v_resumo_horas jsonb;
begin
  v_client_id := public.ops_portal_client_id(p_token);
  if v_client_id is null then
    return null;
  end if;

  select * into v_client from public.ops_clients where id = v_client_id;

  v_client_status_label := case v_client.status::text
    when 'aguardando_assinatura' then 'Aguardando assinatura'
    when 'onboarding' then 'Onboarding'
    when 'aguardando_acessos' then 'Aguardando acessos'
    when 'desenvolvimento' then 'Desenvolvimento'
    when 'monitoramento' then 'Monitoramento'
    when 'aguardando_cliente' then 'Aguardando cliente'
    when 'recorrencia_mensal' then 'Recorrência mensal'
    when 'finalizado' then 'Finalizado'
    else v_client.status::text
  end;

  select b.id into v_board_id
  from public.ops_boards b
  where b.client_id = v_client_id and b.type = 'cliente'
  limit 1;

  -- Chamados + tempo total por chamado + thread. Nunca devolve
  -- source='interno' (nota da equipe, nao suporte do cliente). Cancelado
  -- continua aparecendo normalmente - some da tela geral e coerente, some
  -- SEM aparecer seria esconder do cliente algo que ele mesmo pode ter pedido.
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
      and tk.source != 'interno'
  ) t;

  -- Progresso: mesma base de calculo da antiga ops_portal_data (itens
  -- visiveis de todas as checklists do cliente).
  select count(*), count(*) filter (where done)
  into v_progress_total, v_progress_done
  from public.ops_checklist_items i
  join public.ops_checklists c on c.id = i.checklist_id
  where c.client_id = v_client_id
    and i.visible_to_client = true;

  v_progress_percent := case
    when coalesce(v_progress_total, 0) = 0 then 0
    else round(v_progress_done * 100.0 / v_progress_total)
  end;

  -- Entregas em andamento: itens visiveis, nao concluidos, sob
  -- responsabilidade da EQUIPE.
  select coalesce(jsonb_agg(jsonb_build_object('nome', x.name) order by x.sort, x.created_at), '[]'::jsonb)
  into v_entregas
  from (
    select i.name, i.sort, i.created_at
    from public.ops_checklist_items i
    join public.ops_checklists c on c.id = i.checklist_id
    where c.client_id = v_client_id
      and i.visible_to_client = true
      and i.done = false
      and i.responsible = 'equipe'
    limit 12
  ) x;

  -- O que o cliente precisa fazer: mesma fonte, responsavel CLIENTE.
  select coalesce(jsonb_agg(jsonb_build_object('nome', x.name) order by x.sort, x.created_at), '[]'::jsonb)
  into v_o_que_fazer
  from (
    select i.name, i.sort, i.created_at
    from public.ops_checklist_items i
    join public.ops_checklists c on c.id = i.checklist_id
    where c.client_id = v_client_id
      and i.visible_to_client = true
      and i.done = false
      and i.responsible = 'cliente'
    limit 20
  ) x;

  -- Tarefas visiveis do board do cliente (resgate da antiga ops_portal_data).
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'titulo', t.title,
        'status_nome', s.name,
        'prioridade', t.priority::text,
        'prazo', t.due_date
      )
      order by s.sort nulls last, t.sort, t.created_at
    ),
    '[]'::jsonb
  )
  into v_tarefas
  from public.ops_tasks t
  left join public.ops_board_statuses s on s.id = t.status_id
  where t.board_id = v_board_id
    and t.visible_to_client = true;

  -- Documentos liberados: anexos de nivel cliente (task_id nulo) com
  -- visible_to_client = true. storage_path vai no payload so porque a
  -- assinatura da URL acontece client-side via Supabase Storage, com a
  -- policy da secao 4 como trava.
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', a.id,
        'nome', a.filename,
        'tamanho', a.size,
        'em', a.created_at,
        'caminho', a.storage_path
      )
      order by a.created_at desc
    ),
    '[]'::jsonb
  )
  into v_documentos
  from public.ops_attachments a
  where a.client_id = v_client_id
    and a.task_id is null
    and a.visible_to_client = true;

  -- Credenciais liberadas: so metadados (nunca o ciphertext). A
  -- revelacao de verdade e um passo separado, ops_portal_credential_reveal.
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', c.id,
        'ferramenta', c.tool_name,
        'rotulo', c.label,
        'usuario', c.username
      )
      order by c.tool_name
    ),
    '[]'::jsonb
  )
  into v_credenciais
  from public.ops_credential_portal_grants g
  join public.ops_credentials c on c.id = g.credential_id
  where g.client_id = v_client_id;

  -- Total de horas da conta (vitalicio, nao e' do mes): chamados + tarefas
  -- do board do cliente. Chamado interno tambem fica fora daqui.
  select coalesce(sum(te.duration_ms), 0) into v_horas_ms
  from public.ops_time_entries te
  where te.ended_at is not null
    and (
      te.ticket_id in (
        select id from public.ops_tickets
        where client_id = v_client_id and source != 'interno'
      )
      or te.task_id in (
        select tk.id from public.ops_tasks tk
        join public.ops_boards b on b.id = tk.board_id
        where b.client_id = v_client_id
      )
    );

  -- NOVO (pedido 1b): horas contratadas/mes + consumo do mes corrente, pra
  -- cruzar na tela. Mes em America/Sao_Paulo, nao UTC.
  select f.horas_contratadas_mes into v_horas_contratadas_mes
  from public.ops_client_financials f
  where f.client_id = v_client_id;

  v_mes_inicio := date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo';
  v_mes_fim := v_mes_inicio + interval '1 month';

  select coalesce(sum(te.duration_ms), 0) into v_horas_consumidas_mes_ms
  from public.ops_time_entries te
  where te.ended_at is not null
    and te.started_at >= v_mes_inicio
    and te.started_at < v_mes_fim
    and (
      te.ticket_id in (
        select id from public.ops_tickets
        where client_id = v_client_id and source != 'interno'
      )
      or te.task_id in (
        select tk.id from public.ops_tasks tk
        join public.ops_boards b on b.id = tk.board_id
        where b.client_id = v_client_id
      )
    );

  -- ops_0024: saldo de horas EXTRAS (avulsas, não expiram). Vem da mesma
  -- função que a tela interna usa, pra portal e equipe nunca divergirem.
  v_resumo_horas := public.ops_client_hours_summary(v_client_id);

  return jsonb_build_object(
    'client_name', v_client.name,
    'tickets', v_tickets,
    'horas_total_ms', v_horas_ms,
    'horas_contratadas_mes', v_horas_contratadas_mes,
    'horas_consumidas_mes_ms', v_horas_consumidas_mes_ms,
    'horas_extra_saldo_ms', coalesce((v_resumo_horas->>'extra_saldo_ms')::bigint, 0),
    'horas_extra_creditadas_ms', coalesce((v_resumo_horas->>'extra_creditadas_ms')::bigint, 0),
    'status_projeto', jsonb_build_object(
      'label', v_client_status_label,
      'progress_percent', v_progress_percent,
      'entregas', v_entregas,
      'tarefas', v_tarefas
    ),
    'o_que_fazer', v_o_que_fazer,
    'documentos', v_documentos,
    'credenciais', v_credenciais
  );
end;
$function$;


-- =====================================================================
-- ops_0025 (2026-08-03), DDL real copiado da migration
-- migrations/ops_0025_interno_desconta.sql.
--
-- Entra AQUI, e não no fim do arquivo, porque a ordem importa: a 0025 é a
-- última palavra sobre ops_client_hours_summary, ops_portal_tickets,
-- ops_portal_ticket_reply e ops_portal_ticket_cancel, todas também tocadas
-- pela 0024 logo acima. Jogar este bloco para o fim faria a 0025 sobrescrever
-- a 0026 e desfazer o filtro de preferência de notificação.
-- =====================================================================

-- ops_0025 · Chamado interno passa a DESCONTAR do pacote e a APARECER pro cliente.
--
-- Decisão de produto (2026-08-03): "por padrão deve vir para
-- descontar, e deve descontar desde quando é aberto internamente quanto pelo
-- próprio cliente, e o cliente deve conseguir visualizar os abertos
-- internamente".
--
-- Três mudanças, e a terceira inverte uma premissa antiga do sistema:
--
-- 1. O que decide se um chamado consome o pacote deixa de ser a ORIGEM
--    (source != 'interno') e passa a ser uma MARCAÇÃO EXPLÍCITA no chamado
--    (discount_from_package). Ela nasce true, que é o "por padrão" que ele
--    pediu, e pode ser desligada caso a caso, que é a cortesia ("resolvi e não
--    vou tirar do pacote dele"). Origem virou informação, não regra.
--
-- 2. Todas as contas passam a olhar a marcação. São quatro pontos e eles têm
--    que mudar JUNTOS, senão a tela interna e o portal voltam a discordar:
--    dois em ops_client_hours_summary (consumo do mês e excedente que come as
--    extras) e dois em ops_portal_tickets (total da conta e consumo do mês).
--
-- 3. O portal passa a LISTAR chamados internos. Até hoje eles foram escritos
--    presumindo que nenhum cliente leria, então o que aparece é só o que
--    responde "o que consumiu meu pacote": título, status, datas e tempo.
--    description e a thread de mensagens continuam SÓ da equipe em chamado
--    interno, porque são o espaço de trabalho dela. E chamado interno é
--    somente leitura no portal: sem responder, sem cancelar (ver as duas
--    RPCs no fim deste arquivo).

-- ---------------------------------------------------------------------------
-- 1. A marcação
-- ---------------------------------------------------------------------------

alter table public.ops_tickets
  add column if not exists discount_from_package boolean not null default true;

comment on column public.ops_tickets.discount_from_package is
  'Se o tempo apontado neste chamado consome o pacote de horas do cliente. Nasce true (padrão do sistema). False = cortesia: o trabalho é registrado e aparece pro cliente, mas não desconta.';


-- ---------------------------------------------------------------------------
-- 2. As contas passam a olhar a marcação (as duas ocorrências)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.ops_client_hours_summary(p_client_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  v_contratadas numeric;
  v_contratadas_ms bigint;
  v_mes_inicio timestamptz;
  v_mes_fim timestamptz;
  v_consumidas_mes_ms bigint;
  v_credito_horas numeric;
  v_primeiro_credito timestamptz;
  v_extra_consumidas_ms bigint := 0;
begin
  if p_client_id is null then
    return null;
  end if;

  select f.horas_contratadas_mes into v_contratadas
  from public.ops_client_financials f
  where f.client_id = p_client_id;

  v_contratadas_ms := coalesce(v_contratadas, 0) * 3600000;

  v_mes_inicio := date_trunc('month', now() at time zone 'America/Sao_Paulo')
                    at time zone 'America/Sao_Paulo';
  v_mes_fim := v_mes_inicio + interval '1 month';

  select coalesce(sum(te.duration_ms), 0) into v_consumidas_mes_ms
  from public.ops_time_entries te
  where te.ended_at is not null
    and te.started_at >= v_mes_inicio
    and te.started_at < v_mes_fim
    and (
      te.ticket_id in (
        select id from public.ops_tickets
        where client_id = p_client_id and discount_from_package = true
      )
      or te.task_id in (
        select tk.id from public.ops_tasks tk
        join public.ops_boards b on b.id = tk.board_id
        where b.client_id = p_client_id
      )
    );

  select coalesce(sum(c.hours), 0), min(c.created_at)
    into v_credito_horas, v_primeiro_credito
  from public.ops_client_hour_credits c
  where c.client_id = p_client_id;

  -- Quanto das extras já foi comido: soma, mês a mês, o que passou da mensal.
  -- A contagem começa no mês do PRIMEIRO crédito, nunca antes: excedente de
  -- meses anteriores à compra já foi resolvido de outro jeito, e descontá-lo
  -- faria o crédito nascer pela metade.
  --
  -- Limitação conhecida e aceita: usa a mensal VIGENTE para todos os meses,
  -- porque ops_client_financials guarda só o valor atual, sem histórico. Se um
  -- dia o contrato mudar de tamanho, os meses passados serão recalculados pela
  -- régua nova.
  if v_primeiro_credito is not null then
    select coalesce(sum(greatest(0, m.usado_ms - v_contratadas_ms)), 0)
      into v_extra_consumidas_ms
    from (
      select
        mes.inicio,
        coalesce((
          select sum(te.duration_ms)
          from public.ops_time_entries te
          where te.ended_at is not null
            and te.started_at >= mes.inicio
            and te.started_at < mes.inicio + interval '1 month'
            and (
              te.ticket_id in (
                select id from public.ops_tickets
                where client_id = p_client_id and discount_from_package = true
              )
              or te.task_id in (
                select tk.id from public.ops_tasks tk
                join public.ops_boards b on b.id = tk.board_id
                where b.client_id = p_client_id
              )
            )
        ), 0)::bigint as usado_ms
      from (
        select generate_series(
          date_trunc('month', v_primeiro_credito at time zone 'America/Sao_Paulo')
            at time zone 'America/Sao_Paulo',
          v_mes_inicio,
          interval '1 month'
        ) as inicio
      ) mes
    ) m;
  end if;

  return jsonb_build_object(
    'contratadas_mes', v_contratadas,
    'consumidas_mes_ms', v_consumidas_mes_ms,
    'extra_creditadas_ms', (v_credito_horas * 3600000)::bigint,
    'extra_consumidas_ms', least(v_extra_consumidas_ms, (v_credito_horas * 3600000)::bigint),
    'extra_saldo_ms', greatest(0, (v_credito_horas * 3600000)::bigint - v_extra_consumidas_ms)
  );
end;
$function$
;

-- ---------------------------------------------------------------------------
-- 3. Portal: lista interno, sem description e sem thread, e conta pela marcação
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.ops_portal_tickets(p_token uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_client_id uuid;
  v_client public.ops_clients%rowtype;
  v_client_status_label text;
  v_board_id uuid;
  v_tickets jsonb;
  v_horas_ms bigint;
  v_progress_total int;
  v_progress_done int;
  v_progress_percent int;
  v_entregas jsonb;
  v_tarefas jsonb;
  v_o_que_fazer jsonb;
  v_documentos jsonb;
  v_credenciais jsonb;
  v_mes_inicio timestamptz;
  v_mes_fim timestamptz;
  v_horas_contratadas_mes numeric;
  v_horas_consumidas_mes_ms bigint;
  v_resumo_horas jsonb;
begin
  v_client_id := public.ops_portal_client_id(p_token);
  if v_client_id is null then
    return null;
  end if;

  select * into v_client from public.ops_clients where id = v_client_id;

  v_client_status_label := case v_client.status::text
    when 'aguardando_assinatura' then 'Aguardando assinatura'
    when 'onboarding' then 'Onboarding'
    when 'aguardando_acessos' then 'Aguardando acessos'
    when 'desenvolvimento' then 'Desenvolvimento'
    when 'monitoramento' then 'Monitoramento'
    when 'aguardando_cliente' then 'Aguardando cliente'
    when 'recorrencia_mensal' then 'Recorrência mensal'
    when 'finalizado' then 'Finalizado'
    else v_client.status::text
  end;

  select b.id into v_board_id
  from public.ops_boards b
  where b.client_id = v_client_id and b.type = 'cliente'
  limit 1;

  -- Chamados + tempo total por chamado + thread. Nunca devolve
  -- source='interno' (nota da equipe, nao suporte do cliente). Cancelado
  -- continua aparecendo normalmente - some da tela geral e coerente, some
  -- SEM aparecer seria esconder do cliente algo que ele mesmo pode ter pedido.
  select coalesce(jsonb_agg(t order by t.created_at desc), '[]'::jsonb)
  into v_tickets
  from (
    select
      tk.id,
      tk.title,
      case when tk.source = 'interno' then null else tk.description end as description,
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
          and tk.source != 'interno'
      ), '[]'::jsonb) as mensagens
    from public.ops_tickets tk
    where tk.client_id = v_client_id
  ) t;

  -- Progresso: mesma base de calculo da antiga ops_portal_data (itens
  -- visiveis de todas as checklists do cliente).
  select count(*), count(*) filter (where done)
  into v_progress_total, v_progress_done
  from public.ops_checklist_items i
  join public.ops_checklists c on c.id = i.checklist_id
  where c.client_id = v_client_id
    and i.visible_to_client = true;

  v_progress_percent := case
    when coalesce(v_progress_total, 0) = 0 then 0
    else round(v_progress_done * 100.0 / v_progress_total)
  end;

  -- Entregas em andamento: itens visiveis, nao concluidos, sob
  -- responsabilidade da EQUIPE.
  select coalesce(jsonb_agg(jsonb_build_object('nome', x.name) order by x.sort, x.created_at), '[]'::jsonb)
  into v_entregas
  from (
    select i.name, i.sort, i.created_at
    from public.ops_checklist_items i
    join public.ops_checklists c on c.id = i.checklist_id
    where c.client_id = v_client_id
      and i.visible_to_client = true
      and i.done = false
      and i.responsible = 'equipe'
    limit 12
  ) x;

  -- O que o cliente precisa fazer: mesma fonte, responsavel CLIENTE.
  select coalesce(jsonb_agg(jsonb_build_object('nome', x.name) order by x.sort, x.created_at), '[]'::jsonb)
  into v_o_que_fazer
  from (
    select i.name, i.sort, i.created_at
    from public.ops_checklist_items i
    join public.ops_checklists c on c.id = i.checklist_id
    where c.client_id = v_client_id
      and i.visible_to_client = true
      and i.done = false
      and i.responsible = 'cliente'
    limit 20
  ) x;

  -- Tarefas visiveis do board do cliente (resgate da antiga ops_portal_data).
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'titulo', t.title,
        'status_nome', s.name,
        'prioridade', t.priority::text,
        'prazo', t.due_date
      )
      order by s.sort nulls last, t.sort, t.created_at
    ),
    '[]'::jsonb
  )
  into v_tarefas
  from public.ops_tasks t
  left join public.ops_board_statuses s on s.id = t.status_id
  where t.board_id = v_board_id
    and t.visible_to_client = true;

  -- Documentos liberados: anexos de nivel cliente (task_id nulo) com
  -- visible_to_client = true. storage_path vai no payload so porque a
  -- assinatura da URL acontece client-side via Supabase Storage, com a
  -- policy da secao 4 como trava.
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', a.id,
        'nome', a.filename,
        'tamanho', a.size,
        'em', a.created_at,
        'caminho', a.storage_path
      )
      order by a.created_at desc
    ),
    '[]'::jsonb
  )
  into v_documentos
  from public.ops_attachments a
  where a.client_id = v_client_id
    and a.task_id is null
    and a.visible_to_client = true;

  -- Credenciais liberadas: so metadados (nunca o ciphertext). A
  -- revelacao de verdade e um passo separado, ops_portal_credential_reveal.
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', c.id,
        'ferramenta', c.tool_name,
        'rotulo', c.label,
        'usuario', c.username
      )
      order by c.tool_name
    ),
    '[]'::jsonb
  )
  into v_credenciais
  from public.ops_credential_portal_grants g
  join public.ops_credentials c on c.id = g.credential_id
  where g.client_id = v_client_id;

  -- Total de horas da conta (vitalicio, nao e' do mes): chamados + tarefas
  -- do board do cliente. Chamado interno tambem fica fora daqui.
  select coalesce(sum(te.duration_ms), 0) into v_horas_ms
  from public.ops_time_entries te
  where te.ended_at is not null
    and (
      te.ticket_id in (
        select id from public.ops_tickets
        where client_id = v_client_id and discount_from_package = true
      )
      or te.task_id in (
        select tk.id from public.ops_tasks tk
        join public.ops_boards b on b.id = tk.board_id
        where b.client_id = v_client_id
      )
    );

  -- NOVO (pedido 1b): horas contratadas/mes + consumo do mes corrente, pra
  -- cruzar na tela. Mes em America/Sao_Paulo, nao UTC.
  select f.horas_contratadas_mes into v_horas_contratadas_mes
  from public.ops_client_financials f
  where f.client_id = v_client_id;

  v_mes_inicio := date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo';
  v_mes_fim := v_mes_inicio + interval '1 month';

  select coalesce(sum(te.duration_ms), 0) into v_horas_consumidas_mes_ms
  from public.ops_time_entries te
  where te.ended_at is not null
    and te.started_at >= v_mes_inicio
    and te.started_at < v_mes_fim
    and (
      te.ticket_id in (
        select id from public.ops_tickets
        where client_id = v_client_id and discount_from_package = true
      )
      or te.task_id in (
        select tk.id from public.ops_tasks tk
        join public.ops_boards b on b.id = tk.board_id
        where b.client_id = v_client_id
      )
    );

  -- ops_0024: saldo de horas EXTRAS (avulsas, não expiram). Vem da mesma
  -- função que a tela interna usa, pra portal e equipe nunca divergirem.
  v_resumo_horas := public.ops_client_hours_summary(v_client_id);

  return jsonb_build_object(
    'client_name', v_client.name,
    'tickets', v_tickets,
    'horas_total_ms', v_horas_ms,
    'horas_contratadas_mes', v_horas_contratadas_mes,
    'horas_consumidas_mes_ms', v_horas_consumidas_mes_ms,
    'horas_extra_saldo_ms', coalesce((v_resumo_horas->>'extra_saldo_ms')::bigint, 0),
    'horas_extra_creditadas_ms', coalesce((v_resumo_horas->>'extra_creditadas_ms')::bigint, 0),
    'status_projeto', jsonb_build_object(
      'label', v_client_status_label,
      'progress_percent', v_progress_percent,
      'entregas', v_entregas,
      'tarefas', v_tarefas
    ),
    'o_que_fazer', v_o_que_fazer,
    'documentos', v_documentos,
    'credenciais', v_credenciais
  );
end;
$function$
;

-- ---------------------------------------------------------------------------
-- 4. Chamado interno é somente leitura no portal
-- ---------------------------------------------------------------------------
-- Até hoje estas duas RPCs só checavam o DONO do chamado, e isso bastava
-- porque o cliente nunca via um id de chamado interno. Agora que a lista
-- expõe o id, "dono" deixou de ser suficiente: sem a checagem de origem, o
-- cliente poderia responder dentro da anotação da equipe ou CANCELAR um
-- chamado aberto pela equipe. Erro clássico de expor listagem sem revisar a escrita.

CREATE OR REPLACE FUNCTION public.ops_portal_ticket_reply(p_token uuid, p_ticket_id uuid, p_body text, p_author_name text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_client_id uuid;
  v_dono uuid;
  v_source text;
  v_id uuid;
  v_recentes int;
  c_max_msgs_por_hora constant int := 30;
begin
  v_client_id := public.ops_portal_client_id(p_token);
  if v_client_id is null then
    raise exception 'link_invalido';
  end if;

  -- O chamado tem que ser do cliente deste token.
  select client_id, source::text into v_dono, v_source
  from public.ops_tickets where id = p_ticket_id;
  if v_dono is null or v_dono <> v_client_id then
    raise exception 'chamado_invalido';
  end if;

  -- ops_0025: chamado interno agora APARECE pro cliente, mas é somente
  -- leitura. Sem esta trava, bastaria o id (que passou a viajar no payload do
  -- portal) pra ele escrever dentro da anotação de trabalho da equipe.
  if v_source = 'interno' then
    raise exception 'chamado_somente_leitura';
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
$function$
;

CREATE OR REPLACE FUNCTION public.ops_portal_ticket_cancel(p_token uuid, p_ticket_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_client_id uuid;
  v_ticket record;
begin
  v_client_id := public.ops_portal_client_id(p_token);
  if v_client_id is null then
    raise exception 'link_invalido';
  end if;

  select client_id, status, source into v_ticket
  from public.ops_tickets
  where id = p_ticket_id;

  if v_ticket.client_id is null or v_ticket.client_id <> v_client_id then
    raise exception 'chamado_invalido';
  end if;

  -- ops_0025: o cliente cancela o que ELE abriu. Chamado interno é trabalho
  -- da equipe: ele passa a enxergar, nunca a encerrar.
  if v_ticket.source::text = 'interno' then
    raise exception 'chamado_somente_leitura';
  end if;

  if v_ticket.status in ('resolvido', 'cancelado') then
    raise exception 'ja_encerrado';
  end if;

  update public.ops_tickets
  set status = 'cancelado'
  where id = p_ticket_id;
end;
$function$
;


-- =====================================================================
-- ops_0026_preferencias_notificacao (2026-08-03), DDL real copiado da migration
-- =====================================================================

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

-- =====================================================================
-- ops_0027_pref_equipe_rpc (2026-08-03), DDL real copiado da migration
-- =====================================================================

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

-- ops_0028 (2026-08-03), DDL real copiado da migration

-- ops_0028 · Endpoint para automação abrir chamado sozinha (n8n).
--
-- Objetivo: o fluxo de erro do n8n manda um HTTP e isso já vira
-- chamado do cliente certo, com push pra ele.
--
-- Identificação do cliente pelo SLUG, não por um ID numérico novo: o slug já
-- existe, é estável, já está na URL do portal, e no n8n se escreve
-- "acme-ltda" em vez de decorar um id numérico. Criar um id paralelo seria
-- uma segunda identidade pra mesma coisa, e identidade paralela sempre
-- diverge um dia.
-- Slug é comparado de forma tolerante (minúscula, sem espaço nas pontas).
--
-- O chamado nasce SEM descontar do pacote (discount_from_package = false):
-- erro de fluxo é problema técnico nosso, não trabalho que o cliente pediu.
-- Quando virar trabalho de verdade, o dono aperta "Voltar a descontar" na
-- tela do chamado.
--
-- DEDUPLICAÇÃO: erro igual (mesmo cliente, mesmo workflow, mesmo título) que
-- chega enquanto o chamado anterior ainda está ABERTO e foi criado nas
-- últimas 24 horas NÃO cria chamado novo: conta a repetição no que já existe
-- e devolve duplicado=true, pra rota não disparar push de novo. Uma automação
-- em laço não pode virar trezentos chamados e trezentas notificações numa
-- madrugada. Chamado já resolvido não agrupa: se o erro voltou depois de
-- resolvido, é problema novo e merece chamado novo.

create or replace function public.ops_ingest_ticket(
  p_secret text,
  p_client_slug text,
  p_title text,
  p_description text default null,
  p_workflow text default null,
  p_execution_url text default null,
  p_technical text default null
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_expected text;
  v_client_id uuid;
  v_client_name text;
  v_slug text;
  v_existente record;
  v_id uuid;
  v_ocorrencias int;
begin
  -- Mesmo segredo do webhook de alertas (ops_app_config), como o usuário
  -- pediu: uma chave só pra automação, não uma nova pra cada porta.
  select value into v_expected
  from public.ops_app_config where key = 'alert_ingest_secret';

  if v_expected is null or v_expected = '' or p_secret is distinct from v_expected then
    raise exception 'unauthorized';
  end if;

  if p_title is null or length(trim(p_title)) = 0 then
    raise exception 'titulo_obrigatorio';
  end if;

  v_slug := lower(trim(coalesce(p_client_slug, '')));
  if v_slug = '' then
    raise exception 'cliente_obrigatorio';
  end if;

  select id, name into v_client_id, v_client_name
  from public.ops_clients
  where lower(slug) = v_slug;

  -- Cliente errado FALHA, não vira chamado órfão: um endpoint que engole o
  -- nome errado é pior que um que recusa.
  if v_client_id is null then
    raise exception 'cliente_nao_encontrado:%', v_slug;
  end if;

  -- Já existe chamado aberto pro mesmo erro nas últimas 24h?
  select id, coalesce((payload->>'ocorrencias')::int, 1) as ocorrencias
    into v_existente
  from public.ops_tickets
  where client_id = v_client_id
    and source = 'automacao'
    and title = p_title
    and coalesce(flow_name, '') = coalesce(p_workflow, '')
    and status not in ('resolvido', 'cancelado')
    and created_at > now() - interval '24 hours'
  order by created_at desc
  limit 1;

  if v_existente.id is not null then
    v_ocorrencias := v_existente.ocorrencias + 1;

    update public.ops_tickets
    set payload = coalesce(payload, '{}'::jsonb) || jsonb_build_object(
          'ocorrencias', v_ocorrencias,
          'ultima_em', now(),
          -- Guarda as últimas 10 execuções, pra dar rastro sem inchar a linha.
          'execucoes', (
            select jsonb_agg(u) from (
              select u from jsonb_array_elements(
                coalesce(payload->'execucoes', '[]'::jsonb)
                || to_jsonb(array[coalesce(p_execution_url, '')])
              ) u
              order by 1 desc
              limit 10
            ) t
          )
        ),
        updated_at = now()
    where id = v_existente.id;

    return jsonb_build_object(
      'id', v_existente.id,
      'duplicado', true,
      'ocorrencias', v_ocorrencias,
      'cliente', v_client_name
    );
  end if;

  -- Chamado novo. O que o CLIENTE lê é title + description; o detalhe técnico
  -- (rastro de pilha, URL da execução, nome do fluxo) vai pro payload e pro
  -- flow_name, que a RPC do portal não devolve.
  insert into public.ops_tickets (
    client_id, title, description, status, source,
    flow_name, opened_by_name, discount_from_package, payload
  )
  values (
    v_client_id,
    left(p_title, 200),
    nullif(left(coalesce(p_description, ''), 4000), ''),
    'aberto',
    'automacao',
    nullif(p_workflow, ''),
    'Automação',
    false,
    jsonb_build_object(
      'ocorrencias', 1,
      'ultima_em', now(),
      'workflow', p_workflow,
      'tecnico', left(coalesce(p_technical, ''), 8000),
      'execucoes', to_jsonb(array[coalesce(p_execution_url, '')])
    )
  )
  returning id into v_id;

  return jsonb_build_object(
    'id', v_id,
    'duplicado', false,
    'ocorrencias', 1,
    'cliente', v_client_name
  );
end;
$function$;

revoke all on function public.ops_ingest_ticket(text, text, text, text, text, text, text) from public;
grant execute on function public.ops_ingest_ticket(text, text, text, text, text, text, text) to anon, authenticated;


-- =====================================================================
-- ops_0029 (2026-08-03), DDL real copiado da migration
-- migrations/ops_0029_instalacao_limpa.sql.
--
-- Fica por último de propósito: depende de ops_profiles, ops_invite_roles,
-- ops_attachments e ops_current_role(), todos definidos acima. É este bloco
-- que faz a diferença entre "o schema rodou" e "eu consigo entrar no
-- sistema": sem ele, ninguém ganha perfil ao se cadastrar e nenhum arquivo
-- sobe.
-- =====================================================================

-- ops_0029 · O que faltava para uma instalação do zero funcionar.
--
-- Esta migration não nasceu de um pedido de funcionalidade. Ela nasceu de uma
-- auditoria de "quem clonar este repositório consegue subir o sistema?". A
-- resposta era não, por quatro motivos, todos silenciosos:
--
--   1. O gatilho que cria o perfil quando alguém se cadastra NUNCA existiu no
--      repositório. A função ops_handle_new_user() estava lá, mas nada em
--      auth.users a disparava. Num banco novo, todo mundo que se cadastrava
--      ficava sem perfil, e portanto sem acesso a nada. O sistema subia e
--      não deixava ninguém entrar.
--
--   2. A comparação de e-mail do convite era sensível a maiúscula
--      (email = new.email), enquanto a checagem que o app faz antes de
--      cadastrar (ops_email_invited) usava lower(). Convite gravado como
--      "Fulano@exemplo.com" passava na porta e não achava nada no gatilho:
--      mesma tela de "sem acesso", causa diferente.
--
--   3. Não existia caminho de primeiro acesso. O papel só vinha de um convite,
--      e o gatilho só roda no CADASTRO, então convidar depois de a conta já
--      existir não conserta. Quem instalava tinha que descobrir isso na marra
--      e ir gravar linha na mão em ops_invite_roles antes de criar a conta.
--
--   4. Os buckets de Storage e as policies deles não estavam em lugar nenhum
--      do repositório (só a policy de leitura anônima do portal, no ops_0017).
--      Anexo, documento do portal e contrato quebravam no primeiro upload.
--
-- Tudo aqui é idempotente e seguro de rodar em banco que já está em produção:
-- criar gatilho que já existe vira substituição, bucket que já existe vira
-- no-op, e o caminho de primeiro acesso só se abre quando NÃO EXISTE nenhum
-- perfil no banco, situação que um sistema em uso nunca volta a ter.


-- ---------------------------------------------------------------------------
-- 1. Primeiro acesso: o primeiro usuário do banco vira dono
-- ---------------------------------------------------------------------------
-- Regra: enquanto ops_profiles estiver VAZIA, qualquer e-mail pode criar conta
-- e nasce owner. Assim que existir um perfil, a porta fecha para sempre e o
-- convite volta a ser o único caminho.
--
-- O preço disso, e é preço de verdade: entre rodar o schema e criar a primeira
-- conta, quem chegar na tela de cadastro vira dono do sistema. Crie a sua
-- conta ANTES de divulgar a URL. Em produção isso significa: publicar, entrar
-- em /login, aba "Primeiro acesso", criar a conta, e só então mandar o
-- endereço para alguém.
--
-- Duas pessoas cadastrando no mesmo instante viram duas donas. É o único
-- desfecho possível de um empate aqui, e é preferível a travar o cadastro.

create or replace function public.ops_email_invited(p_email text)
 returns boolean
 language sql
 stable security definer
 set search_path to ''
as $function$
  select
    exists (
      select 1 from public.ops_invite_roles
      where lower(email) = lower(p_email)
    )
    -- Banco recém-instalado: ninguém para convidar ninguém.
    or not exists (select 1 from public.ops_profiles);
$function$;

create or replace function public.ops_handle_new_user()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_role public.ops_role;
  v_rate numeric;
begin
  -- lower() dos dois lados: é a mesma régua de ops_email_invited. Sem isso,
  -- convite com maiúscula passa na porta e morre aqui.
  select role, hourly_rate into v_role, v_rate
  from public.ops_invite_roles
  where lower(email) = lower(new.email);

  -- Sem convite e banco vazio: este é o primeiro acesso, e ele vira dono.
  if v_role is null and not exists (select 1 from public.ops_profiles) then
    v_role := 'owner';
    v_rate := null;
  end if;

  if v_role is not null then
    insert into public.ops_profiles (user_id, name, email, role, hourly_rate, active)
    values (
      new.id,
      coalesce(new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)),
      new.email,
      v_role,
      v_rate,
      true
    )
    on conflict (user_id) do nothing;
  end if;

  return new;
end;
$function$;


-- ---------------------------------------------------------------------------
-- 2. O gatilho que nunca esteve no repositório
-- ---------------------------------------------------------------------------
-- Sem esta linha, a função acima é código morto: ninguém a chama. Este é o
-- único objeto do sistema que vive fora do schema public, e é por isso que o
-- dump dos catálogos de public jamais o trouxe.

drop trigger if exists ops_on_auth_user_created on auth.users;
create trigger ops_on_auth_user_created
  after insert on auth.users
  for each row execute function public.ops_handle_new_user();


-- ---------------------------------------------------------------------------
-- 3. Os buckets de arquivo
-- ---------------------------------------------------------------------------
-- Os dois PRIVADOS. O portal do cliente nunca lê o bucket direto: ele recebe
-- um link assinado de curta duração, ou passa pela policy anônima do ops_0017,
-- que só libera objeto marcado como visível para o cliente.

insert into storage.buckets (id, name, public)
values ('ops-attachments', 'ops-attachments', false)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
values ('ops-contracts', 'ops-contracts', false)
on conflict (id) do nothing;


-- ---------------------------------------------------------------------------
-- 4. As policies dos buckets
-- ---------------------------------------------------------------------------
-- Helper: "existe registro para este caminho?", ignorando RLS de propósito.
-- Serve para distinguir "arquivo de outro cliente, que eu não enxergo" de
-- "arquivo órfão, que não é de ninguém". Sem ele, a policy de exclusão não
-- consegue separar as duas coisas e vira um buraco.

create or replace function public.ops_storage_path_registrado(p_path text)
 returns boolean
 language sql
 stable security definer
 set search_path to ''
as $function$
  select exists (
    select 1 from public.ops_attachments where storage_path = p_path
  );
$function$;

revoke all on function public.ops_storage_path_registrado(text) from public;
grant execute on function public.ops_storage_path_registrado(text) to authenticated;

-- 4.1 Anexos: ESCRITA
-- Aqui a policy não tem como ser mais apertada do que "logado". O upload
-- acontece ANTES de existir linha em ops_attachments (o app sobe o arquivo,
-- depois registra, e se o registro falhar ele apaga o arquivo). Não há o que
-- consultar no momento do insert. Quem decide de verdade se aquele anexo
-- existe é a RLS de ops_attachments, no passo seguinte: sem ela, o arquivo
-- é apagado e vira nada.
drop policy if exists ops_attachments_storage_insert on storage.objects;
create policy ops_attachments_storage_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'ops-attachments');

-- 4.2 Anexos: LEITURA
-- Esta sim aperta. Ler um objeto exige enxergar o registro correspondente em
-- ops_attachments, e a RLS daquela tabela é a mesma da tela: dono vê tudo,
-- colaborador vê o que é de tarefa ou cliente dele. O subselect roda com a
-- RLS do chamador de propósito.
--
-- Efeito prático: um colaborador que descubra o caminho exato de um arquivo de
-- um cliente que ele não atende recebe "não encontrado", e não o arquivo.
-- Antes desta migration a recomendação era liberar leitura para qualquer
-- autenticado, o que deixava esse caso aberto.
drop policy if exists ops_attachments_storage_select on storage.objects;
create policy ops_attachments_storage_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'ops-attachments'
    and exists (
      select 1 from public.ops_attachments a
      where a.storage_path = storage.objects.name
    )
  );

-- 4.3 Anexos: EXCLUSÃO
-- Mesma régua da leitura, mais uma saída para o arquivo órfão: quando o
-- registro falha, o app apaga o arquivo que acabou de subir. Nesse instante
-- não existe linha nenhuma, então a primeira condição não cobre.
-- ops_storage_path_registrado ignora RLS, então "órfão" aqui significa
-- órfão de verdade, e não "de alguém que eu não enxergo".
drop policy if exists ops_attachments_storage_delete on storage.objects;
create policy ops_attachments_storage_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'ops-attachments'
    and (
      exists (
        select 1 from public.ops_attachments a
        where a.storage_path = storage.objects.name
      )
      or not public.ops_storage_path_registrado(storage.objects.name)
    )
  );

-- 4.4 Anexos: ATUALIZAÇÃO
-- O app faz upsert em alguns caminhos (upload com o mesmo nome). Mesma régua
-- da exclusão.
drop policy if exists ops_attachments_storage_update on storage.objects;
create policy ops_attachments_storage_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'ops-attachments'
    and (
      exists (
        select 1 from public.ops_attachments a
        where a.storage_path = storage.objects.name
      )
      or not public.ops_storage_path_registrado(storage.objects.name)
    )
  )
  with check (bucket_id = 'ops-attachments');

-- 4.5 Contratos: só o dono, em qualquer operação.
-- Não há tabela espelhando este bucket: a listagem sai direto do storage.
-- Então a policy é a única trava, e ela é a mais simples possível.
drop policy if exists ops_contracts_storage_owner on storage.objects;
create policy ops_contracts_storage_owner on storage.objects
  for all to authenticated
  using (
    bucket_id = 'ops-contracts'
    and public.ops_current_role() = 'owner'
  )
  with check (
    bucket_id = 'ops-contracts'
    and public.ops_current_role() = 'owner'
  );

-- A leitura pelo visitante do portal (papel anon, sem login) já foi criada no
-- ops_0017, na policy ops_portal_attachments_select: ela libera, para anon,
-- só os objetos de ops-attachments que têm registro com visible_to_client.
-- Aquela policy continua valendo e não é tocada aqui.
