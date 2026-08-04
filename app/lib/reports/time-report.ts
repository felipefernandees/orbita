import type { SupabaseClient } from "@supabase/supabase-js";
import {
  rangeToIsoBounds,
  resolvePeriod,
  type BillableFilter,
  type DateRange,
  type PeriodPreset,
  type TimeEntry,
} from "@/lib/time-meta";

export type ReportFilters = {
  period: PeriodPreset;
  from?: string;
  to?: string;
  person: string; // "todos" ou um user_id
  billable: BillableFilter;
  /**
   * Escopo de cliente (seletor de contexto, 2026-07-30). Ausente = visão
   * geral, comportamento idêntico a antes desta mudança. Presente = só
   * horas apontadas em tarefas do board deste cliente OU em chamados deste
   * cliente. Allowlist, nunca uma exclusão, porque é o padrão mais seguro
   * pra filtro que decide o que aparece numa tela agregada.
   */
  clientId?: string;
};

export type ReportProfile = {
  user_id: string;
  name: string;
  /**
   * Valor/hora. SÓ vem preenchido para quem tem direito de ver: o owner vê o de
   * todo mundo, o colaborador vê só o próprio (os demais chegam como null).
   * Quem manda nisso é o `viewer` passado para fetchTimeReport, ver abaixo.
   *
   * NUNCA passe um ReportProfile inteiro como prop de Client Component: props
   * de client vão serializadas no payload RSC, então o campo viajaria pro
   * browser mesmo sem aparecer na tela. Use TimesheetPerson (user_id + name).
   */
  hourly_rate: number | null;
};

/**
 * Quem está pedindo o relatório. Decide se hourly_rate de terceiros pode ou não
 * ser lido do banco.
 */
export type ReportViewer = {
  userId: string;
  isOwner: boolean;
};

export type ReportRow = {
  entry: TimeEntry;
  userName: string;
  taskTitle: string | null;
  boardName: string | null;
  clientName: string | null;
};

export type ReportData = {
  range: DateRange;
  rows: ReportRow[];
  profiles: ReportProfile[];
};

/**
 * Busca e monta as linhas do relatorio de horas. Reusada pela pagina /horas,
 * pelo Dashboard, pela rota de export CSV e pelas versões escopadas por
 * cliente (clientes/[slug]/horas), para todos os lugares sempre calcularem
 * exatamente os mesmos totais.
 *
 * `viewer` é obrigatório de propósito: é ele que decide se o hourly_rate dos
 * OUTROS pode ser lido. A RLS sozinha não protege esse campo, porque a policy
 * ops_profiles_select deixa um colaborador ler o perfil de quem divide board
 * com ele (para mostrar nomes de responsáveis) e o grant de SELECT em
 * ops_profiles inclui a coluna hourly_rate. Ou seja: quem barra é aqui.
 *
 * Segue o padrao do resto do app: queries flat separadas + join manual em JS
 * (sem embeds do PostgREST), ja que ops_time_entries.user_id referencia
 * auth.users e nao tem FK direta para ops_profiles.
 */
export async function fetchTimeReport(
  supabase: SupabaseClient,
  filters: ReportFilters,
  viewer: ReportViewer
): Promise<ReportData> {
  const range = resolvePeriod(filters.period, { from: filters.from, to: filters.to });
  const bounds = rangeToIsoBounds(range);

  // Escopo de cliente: resolve ANTES de tocar em ops_time_entries. Allowlist
  // por id (tarefa do board do cliente OU chamado do cliente), nunca um
  // filtro por exclusão. Cliente sem nenhuma tarefa nem chamado (o caso mais
  // comum pra cliente novo) devolve relatório vazio direto, sem montar uma
  // query .or() malformada com lista vazia.
  let allowedTaskIds: string[] | null = null;
  let allowedTicketIds: string[] | null = null;

  if (filters.clientId) {
    const [{ data: clientBoards }, { data: clientTickets }] = await Promise.all([
      supabase.from("ops_boards").select("id").eq("client_id", filters.clientId),
      supabase.from("ops_tickets").select("id").eq("client_id", filters.clientId),
    ]);
    const boardIds = (clientBoards ?? []).map((b) => b.id as string);
    const { data: clientTasks } = boardIds.length
      ? await supabase.from("ops_tasks").select("id").in("board_id", boardIds)
      : { data: [] as { id: string }[] };

    allowedTaskIds = (clientTasks ?? []).map((t) => t.id as string);
    allowedTicketIds = (clientTickets ?? []).map((t) => t.id as string);

    if (allowedTaskIds.length === 0 && allowedTicketIds.length === 0) {
      return { range, rows: [], profiles: [] };
    }
  }

  let query = supabase
    .from("ops_time_entries")
    .select(
      "id, task_id, ticket_id, user_id, description, started_at, ended_at, duration_ms, billable, created_at"
    )
    .gte("started_at", bounds.gte)
    .lt("started_at", bounds.lt)
    .not("ended_at", "is", null)
    .order("started_at", { ascending: true });

  if (filters.person !== "todos") {
    query = query.eq("user_id", filters.person);
  }
  if (filters.billable === "billable") {
    query = query.eq("billable", true);
  } else if (filters.billable === "nao_billable") {
    query = query.eq("billable", false);
  }
  if (allowedTaskIds !== null) {
    const clauses: string[] = [];
    if (allowedTaskIds.length) clauses.push(`task_id.in.(${allowedTaskIds.join(",")})`);
    if (allowedTicketIds!.length) clauses.push(`ticket_id.in.(${allowedTicketIds!.join(",")})`);
    query = query.or(clauses.join(","));
  }

  // Owner lê o hourly_rate de todo mundo. Quem não é owner nem PEDE a coluna
  // ao banco: o valor/hora alheio não chega nem no servidor, então não tem como
  // vazar por descuido de quem for mexer nisso depois.
  // Sem filtro de active: membro removido precisa continuar aparecendo pelo
  // NOME nas horas ja apontadas por ele no passado, mesmo depois de removido.
  // E' literalmente o relatorio de pagamento.
  const profilesQuery = supabase
    .from("ops_profiles")
    .select(viewer.isOwner ? "user_id, name, hourly_rate, active" : "user_id, name, active");

  const [{ data: entries }, { data: profiles }, ownRate] = await Promise.all([
    query.returns<TimeEntry[]>(),
    profilesQuery.returns<
      Array<{ user_id: string; name: string; active: boolean; hourly_rate?: number | null }>
    >(),
    // O colaborador continua vendo o PRÓPRIO valor/hora (o CSV dele calcula o
    // valor das horas dele com isso). Query separada e restrita a ele.
    viewer.isOwner
      ? Promise.resolve(null)
      : supabase
          .from("ops_profiles")
          .select("hourly_rate")
          .eq("user_id", viewer.userId)
          .maybeSingle<{ hourly_rate: number | null }>(),
  ]);

  const safeEntries = entries ?? [];
  const allProfilesResolved: ReportProfile[] = (profiles ?? []).map((p) => ({
    user_id: p.user_id,
    name: p.name,
    hourly_rate: viewer.isOwner
      ? (p.hourly_rate ?? null)
      : p.user_id === viewer.userId
        ? (ownRate?.data?.hourly_rate ?? null)
        : null,
  }));
  // profileById resolve nome/valor de QUALQUER entrada, ativo ou nao (usado
  // abaixo pra montar userName de cada linha). O que volta como `profiles`
  // pro chamador (grade de pessoas x dias, seletor de pessoa) e' so quem
  // esta ativo hoje OU tem pelo menos uma entrada no periodo consultado -
  // gente removida sem hora neste periodo nao precisa poluir a grade pra sempre.
  const profileById = new Map(allProfilesResolved.map((p) => [p.user_id, p]));
  const entryUserIds = new Set(safeEntries.map((e) => e.user_id));
  const activeById = new Map((profiles ?? []).map((p) => [p.user_id, p.active]));
  const safeProfiles: ReportProfile[] = allProfilesResolved.filter(
    (p) => activeById.get(p.user_id) !== false || entryUserIds.has(p.user_id)
  );

  const taskIds = [...new Set(safeEntries.map((e) => e.task_id).filter((v): v is string => Boolean(v)))];
  const ticketIds = [
    ...new Set(safeEntries.map((e) => e.ticket_id).filter((v): v is string => Boolean(v))),
  ];

  const [{ data: tasks }, { data: ticketsData }] = await Promise.all([
    taskIds.length
      ? supabase.from("ops_tasks").select("id, title, board_id").in("id", taskIds)
      : Promise.resolve({ data: [] as { id: string; title: string; board_id: string }[] }),
    ticketIds.length
      ? supabase.from("ops_tickets").select("id, title, client_id").in("id", ticketIds)
      : Promise.resolve({ data: [] as { id: string; title: string; client_id: string }[] }),
  ]);

  const taskById = new Map((tasks ?? []).map((t) => [t.id, t]));
  const ticketById = new Map((ticketsData ?? []).map((t) => [t.id, t]));
  const boardIds = [...new Set((tasks ?? []).map((t) => t.board_id))];

  const { data: boards } = boardIds.length
    ? await supabase.from("ops_boards").select("id, name, client_id").in("id", boardIds)
    : { data: [] as { id: string; name: string; client_id: string | null }[] };

  const boardById = new Map((boards ?? []).map((b) => [b.id, b]));
  const clientIds = [
    ...new Set(
      [
        ...(boards ?? []).map((b) => b.client_id),
        ...(ticketsData ?? []).map((t) => t.client_id),
      ].filter((v): v is string => Boolean(v))
    ),
  ];

  const { data: clients } = clientIds.length
    ? await supabase.from("ops_clients").select("id, name").in("id", clientIds)
    : { data: [] as { id: string; name: string }[] };

  const clientById = new Map((clients ?? []).map((c) => [c.id, c]));

  const rows: ReportRow[] = safeEntries.map((entry) => {
    const task = entry.task_id ? taskById.get(entry.task_id) : undefined;
    const board = task ? boardById.get(task.board_id) : undefined;
    const ticket = entry.ticket_id ? ticketById.get(entry.ticket_id) : undefined;
    const clientIdForEntry = board?.client_id ?? ticket?.client_id ?? null;
    const client = clientIdForEntry ? clientById.get(clientIdForEntry) : undefined;
    return {
      entry,
      userName: profileById.get(entry.user_id)?.name ?? "Alguém",
      taskTitle: task?.title ?? (ticket ? `Chamado: ${ticket.title}` : null),
      boardName: board?.name ?? (ticket ? "Chamados" : null),
      clientName: client?.name ?? null,
    };
  });

  return { range, rows, profiles: safeProfiles };
}
