/**
 * Metadados e agregacao do modulo Entregas (ex-Boards, reformulacao v2).
 * "Entrega" e o rotulo visivel para o que no banco continua sendo
 * ops_boards (type='cliente') + ops_tasks: nao existe migracao de schema
 * aqui, so uma camada de agregacao/leitura reusada pelo overview de
 * Clientes (owner-only) e pelo overview de Entregas (owner + collaborator,
 * escopado pela RLS de ops_boards/ops_tasks via ops_is_board_member).
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { isOverdue } from "@/lib/boards-meta";

export type ClientDeliveryCount = {
  clientId: string;
  clientName: string;
  clientSlug: string;
  boardId: string;
  open: number;
  overdue: number;
};

export type DeliveryOverview = {
  perClient: ClientDeliveryCount[];
  totals: { open: number; overdue: number; onTime: number };
};

/**
 * Agrega entregas (tarefas de primeiro nivel, em aberto) por cliente, a
 * partir dos boards tipo "cliente" (nao-arquivados) visiveis para o usuario
 * da sessao: owner ve todos, collaborator so os boards em que e membro
 * (RLS de ops_boards_select/ops_tasks_select ja aplica o filtro - a query
 * abaixo nao precisa reforcar isso em JS).
 */
export async function fetchClientDeliveryOverview(
  supabase: SupabaseClient
): Promise<DeliveryOverview> {
  const { data: boards } = await supabase
    .from("ops_boards")
    .select("id, name, client_id")
    .eq("type", "cliente")
    .eq("archived", false);

  const clientBoards = (boards ?? []).filter(
    (b): b is { id: string; name: string; client_id: string } => Boolean(b.client_id)
  );
  const boardIds = clientBoards.map((b) => b.id);
  const clientIds = [...new Set(clientBoards.map((b) => b.client_id))];

  const [{ data: clients }, { data: statuses }, { data: tasks }] = await Promise.all([
    clientIds.length
      ? supabase.from("ops_clients").select("id, name, slug").in("id", clientIds)
      : Promise.resolve({ data: [] as { id: string; name: string; slug: string }[] }),
    boardIds.length
      ? supabase
          .from("ops_board_statuses")
          .select("id, board_id, group_kind")
          .in("board_id", boardIds)
      : Promise.resolve({ data: [] as { id: string; board_id: string; group_kind: string }[] }),
    boardIds.length
      ? supabase
          .from("ops_tasks")
          .select("id, board_id, due_date, closed_at, parent_task_id, status_id")
          .in("board_id", boardIds)
      : Promise.resolve({
          data: [] as {
            id: string;
            board_id: string;
            due_date: string | null;
            closed_at: string | null;
            parent_task_id: string | null;
            status_id: string | null;
          }[],
        }),
  ]);

  const clientById = new Map((clients ?? []).map((c) => [c.id, c]));

  const openGroupStatusIds = new Set(
    (statuses ?? [])
      .filter((s) => s.group_kind === "open" || s.group_kind === "active")
      .map((s) => s.id)
  );

  const openTasks = (tasks ?? []).filter(
    (t) =>
      !t.parent_task_id &&
      !t.closed_at &&
      t.status_id &&
      openGroupStatusIds.has(t.status_id)
  );

  const perClient: ClientDeliveryCount[] = clientBoards
    .map((board) => {
      const client = clientById.get(board.client_id);
      if (!client) return null;
      const boardOpenTasks = openTasks.filter((t) => t.board_id === board.id);
      const overdue = boardOpenTasks.filter((t) => isOverdue(t.due_date, null)).length;
      const entry: ClientDeliveryCount = {
        clientId: client.id,
        clientName: client.name,
        clientSlug: client.slug,
        boardId: board.id,
        open: boardOpenTasks.length,
        overdue,
      };
      return entry;
    })
    .filter((v): v is ClientDeliveryCount => v !== null)
    .sort((a, b) => a.clientName.localeCompare(b.clientName, "pt-BR"));

  const totals = perClient.reduce(
    (acc, c) => ({
      open: acc.open + c.open,
      overdue: acc.overdue + c.overdue,
      onTime: acc.onTime + (c.open - c.overdue),
    }),
    { open: 0, overdue: 0, onTime: 0 }
  );

  return { perClient, totals };
}
