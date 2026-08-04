-- =====================================================================
-- ops_0017_portal_ampliacao.sql · Ampliação do portal do cliente
--
-- Contexto: ampliação do portal. Ele deixa de
-- mostrar só chamados e passa a mostrar status do projeto/entregas,
-- "o que o cliente precisa fazer" e documentos/credenciais liberados.
--
-- Decisões de engenharia desta migration:
-- 1. "O que fazer" precisa de um responsável explícito no item de
--    checklist (equipe|cliente), porque só visible_to_client não
--    distingue "entrega que a equipe está fazendo" de "ação que
--    trava no cliente". Default 'equipe' preserva 100% do
--    comportamento atual dos itens já existentes.
-- 2. Liberação de credencial pro portal é caminho PRÓPRIO
--    (ops_credential_portal_grants/access_log), não extensão do grant
--    de colaborador (ops_credential_grants, que é por user_id/
--    ops_profiles). Ator diferente (cliente via link mágico x
--    colaborador autenticado): misturar isso na tabela mais sensível
--    do schema custaria clareza de auditoria sem ganhar nada.
-- 3. "Documentos" reaproveita ops_attachments, que já tem client_id.
--    Só faltava um campo de visibilidade, mesmo padrão de
--    visible_to_client já usado em checklist e task.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Responsável do item de checklist (equipe|cliente)
-- ---------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_type where typname = 'ops_checklist_responsible') then
    create type public.ops_checklist_responsible as enum ('equipe', 'cliente');
  end if;
end $$;

alter table public.ops_checklist_items
  add column if not exists responsible public.ops_checklist_responsible not null default 'equipe';

-- ---------------------------------------------------------------------
-- 2. Visibilidade de documento no portal
-- ---------------------------------------------------------------------
alter table public.ops_attachments
  add column if not exists visible_to_client boolean not null default false;

-- ---------------------------------------------------------------------
-- 3. Liberação de credencial no portal (opt-in explícito, por cliente)
-- ---------------------------------------------------------------------
create table if not exists public.ops_credential_portal_grants (
  credential_id uuid not null references public.ops_credentials(id) on delete cascade,
  client_id uuid not null references public.ops_clients(id) on delete cascade,
  granted_by uuid references public.ops_profiles(user_id),
  granted_at timestamp with time zone not null default now(),
  primary key (credential_id, client_id)
);

alter table public.ops_credential_portal_grants enable row level security;

drop policy if exists ops_credential_portal_grants_owner_all on public.ops_credential_portal_grants;
create policy ops_credential_portal_grants_owner_all
  on public.ops_credential_portal_grants
  as permissive for all to public
  using (ops_current_role() = 'owner'::ops_role)
  with check (ops_current_role() = 'owner'::ops_role);

-- Log de toda revelação feita PELO PORTAL (o quê, quando, qual token).
-- Tabela separada de ops_credential_access_log porque o ator aqui não
-- tem auth.uid() (é o token do link mágico, não um usuário logado).
create table if not exists public.ops_credential_portal_access_log (
  id uuid default gen_random_uuid() not null primary key,
  credential_id uuid not null references public.ops_credentials(id) on delete cascade,
  client_id uuid not null references public.ops_clients(id) on delete cascade,
  portal_token uuid not null,
  revealed_at timestamp with time zone not null default now()
);

alter table public.ops_credential_portal_access_log enable row level security;

drop policy if exists ops_credential_portal_access_log_select on public.ops_credential_portal_access_log;
create policy ops_credential_portal_access_log_select
  on public.ops_credential_portal_access_log
  as permissive for select to public
  using (ops_current_role() = 'owner'::ops_role);

-- Sem policy de INSERT para anon/authenticated: a única porta de escrita
-- é a RPC SECURITY DEFINER abaixo, que roda como dono da função (o mesmo
-- padrão que já permite ops_portal_ticket_create inserir em ops_tickets
-- sem grant direto pro anon).

-- ---------------------------------------------------------------------
-- 4. Storage: assinar URL de anexo liberado ao cliente, sem service role
--    (mesma filosofia do resto do portal: "sem service role em lugar
--    nenhum"). A policy só libera o objeto se a linha correspondente em
--    ops_attachments estiver marcada visible_to_client = true. O
--    storage_path é um UUID imprevisível, então o cliente só chega nele
--    através da RPC do portal: esta policy é a segunda trava, não a
--    única.
-- ---------------------------------------------------------------------
drop policy if exists ops_portal_attachments_select on storage.objects;
create policy ops_portal_attachments_select
  on storage.objects
  as permissive for select to anon
  using (
    bucket_id = 'ops-attachments'
    and exists (
      select 1 from public.ops_attachments a
      where a.storage_path = storage.objects.name
        and a.visible_to_client = true
    )
  );

-- ---------------------------------------------------------------------
-- 5. RPC ops_portal_tickets: estendida com status do projeto, "o que
--    fazer", documentos liberados e credenciais liberadas (metadados
--    apenas, nunca o segredo). Nome mantido (é o único ponto de
--    chamada da página do portal); escopo cresceu, mas o comportamento
--    de chamados/horas não muda em nada.
-- ---------------------------------------------------------------------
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
      te.ticket_id in (select id from public.ops_tickets where client_id = v_client_id)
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

-- ---------------------------------------------------------------------
-- 6. RPC ops_portal_credential_reveal: revelacao item a item.
--    Salvaguardas nesta funcao: (1) so revela com grant explicito para
--    o mesmo cliente do token, (2) loga em
--    ops_credential_portal_access_log antes de devolver o ciphertext,
--    (3) rate limit de 20 revelacoes/hora por cliente. O aviso no
--    WhatsApp e o Node quem dispara, depois desta funcao retornar
--    (mesmo padrao de abrirChamadoAction: aviso e consequencia, nao
--    trava a transacao).
-- ---------------------------------------------------------------------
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
