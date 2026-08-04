-- ops_0021 · Horas contratadas/restantes no portal + cliente cancela o
-- próprio chamado (rodada 9, pedidos 1b e 2c). Depende do ops_0020 já
-- aplicado (enum com 'cancelado').
--
-- Muda so ADIÇÃO de chaves no jsonb devolvido por ops_portal_tickets (nao
-- reestrutura nenhuma chave existente) - o mesmo cuidado do ops_0018: array
-- e formato antigos continuam batendo, frontend velho ignora chave nova sem
-- quebrar. Mes calculado em America/Sao_Paulo (mesmo fuso que o resto do
-- app usa via BR_OFFSET em lib/time-meta.ts), nao UTC cru, senao os dois
-- lugares que mostram esse numero (aqui e a Visão geral do cliente) podem
-- divergir por algumas horas perto da virada do mes.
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

  return jsonb_build_object(
    'client_name', v_client.name,
    'tickets', v_tickets,
    'horas_total_ms', v_horas_ms,
    'horas_contratadas_mes', v_horas_contratadas_mes,
    'horas_consumidas_mes_ms', v_horas_consumidas_mes_ms,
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

-- Cliente cancela o proprio chamado (pedido 2c): so muda pra 'cancelado',
-- nunca apaga. So chamado do proprio token, so se ainda nao estiver
-- resolvido nem ja cancelado. Mesmo padrao SECURITY DEFINER + validacao de
-- token dos outros RPCs do portal, sem service role em lugar nenhum.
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

  select client_id, status into v_ticket
  from public.ops_tickets
  where id = p_ticket_id;

  if v_ticket.client_id is null or v_ticket.client_id <> v_client_id then
    raise exception 'chamado_invalido';
  end if;

  if v_ticket.status in ('resolvido', 'cancelado') then
    raise exception 'ja_encerrado';
  end if;

  update public.ops_tickets
  set status = 'cancelado'
  where id = p_ticket_id;
end;
$function$;
