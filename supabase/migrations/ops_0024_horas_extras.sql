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

