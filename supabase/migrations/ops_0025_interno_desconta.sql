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
