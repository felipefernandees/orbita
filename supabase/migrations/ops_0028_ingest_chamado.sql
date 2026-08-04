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
