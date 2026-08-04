import type { createClient } from "@/lib/supabase/server";
import type {
  Board,
  BoardStatus,
  Comment,
  ProfileLite,
  Task,
  TaskWithMeta,
} from "@/lib/boards-meta";
import type { Attachment, Checklist, ChecklistItem } from "@/lib/clients-meta";
import type { TimeEntry } from "@/lib/time-meta";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

/**
 * Monta todas as props que o BoardView precisa a partir de um board ja
 * resolvido. Extraido de /entregas/[id] para ser reusado tambem por
 * /clientes/[slug]/entregas (mesmo Kanban, board resolvido por client_id
 * em vez de por id direto na URL) - nunca duplicar o fetch.
 */
export async function loadBoardViewData(
  supabase: SupabaseServerClient,
  board: Board,
  isOwner: boolean,
  currentUserId: string
) {
  const [{ data: statuses }, { data: members }, { data: allProfiles }, { data: rawTasks }] =
    await Promise.all([
      supabase
        .from("ops_board_statuses")
        .select("id, board_id, name, color, sort, group_kind")
        .eq("board_id", board.id)
        .order("sort", { ascending: true })
        .returns<BoardStatus[]>(),
      supabase.from("ops_board_members").select("board_id, user_id, added_at").eq("board_id", board.id),
      // Sem filtro de active: um membro removido continua tendo o nome
      // resolvido em tarefas/comentarios antigos que apontam pra ele
      // (assignee_name, author_name). Quem decide se ele pode ser
      // adicionado de novo e' a lista de membros do board, nao esta query.
      supabase
        .from("ops_profiles")
        .select("user_id, name, email, role")
        .order("name", { ascending: true })
        .returns<ProfileLite[]>(),
      supabase
        .from("ops_tasks")
        .select(
          "id, board_id, title, description, status_id, priority, due_date, start_date, assignee_id, parent_task_id, sort, visible_to_client, created_by, created_at, updated_at, closed_at"
        )
        .eq("board_id", board.id)
        .returns<Task[]>(),
    ]);

  const memberIds = (members ?? []).map((m) => m.user_id);
  const profileById = new Map((allProfiles ?? []).map((p) => [p.user_id, p]));
  const assignableProfiles = (allProfiles ?? []).filter((p) => memberIds.includes(p.user_id));

  const tasks = rawTasks ?? [];
  const taskIds = tasks.map((t) => t.id);

  const [
    { data: checklists },
    { data: checklistItems },
    { data: comments },
    { data: attachments },
    { data: timeEntriesRaw },
    { data: runningEntry },
  ] = await Promise.all([
    taskIds.length
      ? supabase
          .from("ops_checklists")
          .select("id, task_id, client_id, name")
          .in("task_id", taskIds)
      : Promise.resolve({ data: [] as (Checklist & { task_id: string | null })[] }),
    taskIds.length
      ? supabase
          .from("ops_checklist_items")
          .select("id, checklist_id, name, done, parent_item_id, sort, visible_to_client, responsible")
          .order("sort", { ascending: true })
      : Promise.resolve({ data: [] as ChecklistItem[] }),
    taskIds.length
      ? supabase
          .from("ops_comments")
          .select("id, task_id, author_id, body, created_at")
          .in("task_id", taskIds)
          .returns<Comment[]>()
      : Promise.resolve({ data: [] as Comment[] }),
    taskIds.length
      ? supabase
          .from("ops_attachments")
          .select("id, task_id, client_id, storage_path, filename, size, created_at, visible_to_client")
          .in("task_id", taskIds)
          .returns<Attachment[]>()
      : Promise.resolve({ data: [] as Attachment[] }),
    taskIds.length
      ? supabase
          .from("ops_time_entries")
          .select("id, task_id, user_id, description, started_at, ended_at, duration_ms, billable, created_at")
          .in("task_id", taskIds)
          .returns<TimeEntry[]>()
      : Promise.resolve({ data: [] as TimeEntry[] }),
    supabase
      .from("ops_time_entries")
      .select("task_id")
      .eq("user_id", currentUserId)
      .is("ended_at", null)
      .maybeSingle(),
  ]);

  const itemsByChecklist = new Map<string, ChecklistItem[]>();
  for (const item of checklistItems ?? []) {
    const list = itemsByChecklist.get(item.checklist_id) ?? [];
    list.push(item);
    itemsByChecklist.set(item.checklist_id, list);
  }

  const checklistsByTask = new Map<string, Checklist[]>();
  for (const checklist of checklists ?? []) {
    const taskId = (checklist as { task_id: string | null }).task_id;
    if (!taskId) continue;
    const full: Checklist = {
      id: checklist.id,
      client_id: checklist.client_id,
      name: checklist.name,
      items: itemsByChecklist.get(checklist.id) ?? [],
    };
    const list = checklistsByTask.get(taskId) ?? [];
    list.push(full);
    checklistsByTask.set(taskId, list);
  }

  const commentsByTask = new Map<string, (Comment & { author_name: string })[]>();
  for (const comment of comments ?? []) {
    const list = commentsByTask.get(comment.task_id) ?? [];
    list.push({
      ...comment,
      author_name: profileById.get(comment.author_id)?.name ?? "Alguém",
    });
    commentsByTask.set(comment.task_id, list);
  }

  const attachmentsByTask = new Map<string, Attachment[]>();
  for (const attachment of attachments ?? []) {
    const taskId = (attachment as { task_id: string | null }).task_id;
    if (!taskId) continue;
    const list = attachmentsByTask.get(taskId) ?? [];
    list.push(attachment);
    attachmentsByTask.set(taskId, list);
  }

  const timeEntriesByTask = new Map<string, TimeEntry[]>();
  const timeTotalsByTask = new Map<string, number>();
  for (const entry of timeEntriesRaw ?? []) {
    if (!entry.task_id) continue;
    const list = timeEntriesByTask.get(entry.task_id) ?? [];
    list.push(entry);
    timeEntriesByTask.set(entry.task_id, list);
    timeTotalsByTask.set(
      entry.task_id,
      (timeTotalsByTask.get(entry.task_id) ?? 0) + (entry.duration_ms ?? 0)
    );
  }
  const profilesById = Object.fromEntries(
    (allProfiles ?? []).map((p) => [p.user_id, p.name])
  );

  const subtasksByParent = new Map<string, Task[]>();
  for (const t of tasks) {
    if (!t.parent_task_id) continue;
    const list = subtasksByParent.get(t.parent_task_id) ?? [];
    list.push(t);
    subtasksByParent.set(t.parent_task_id, list);
  }

  const parentTasks = tasks.filter((t) => !t.parent_task_id);
  const statusById = new Map((statuses ?? []).map((s) => [s.id, s]));

  const tasksWithMeta: TaskWithMeta[] = parentTasks.map((t) => {
    const subtasks = subtasksByParent.get(t.id) ?? [];
    const subtasksDone = subtasks.filter((s) => {
      const st = statusById.get(s.status_id ?? "");
      return st?.group_kind === "done" || st?.group_kind === "closed";
    }).length;
    const taskChecklists = checklistsByTask.get(t.id) ?? [];
    const allItems = taskChecklists.flatMap((c) => c.items);
    return {
      ...t,
      assignee_name: t.assignee_id ? (profileById.get(t.assignee_id)?.name ?? null) : null,
      subtasks_total: subtasks.length,
      subtasks_done: subtasksDone,
      checklist_total: allItems.length,
      checklist_done: allItems.filter((i) => i.done).length,
      comments_count: (commentsByTask.get(t.id) ?? []).length,
    };
  });

  let clientSlug: string | null = null;
  if (board.type === "cliente" && board.client_id) {
    const { data: client } = await supabase
      .from("ops_clients")
      .select("slug")
      .eq("id", board.client_id)
      .maybeSingle();
    clientSlug = client?.slug ?? null;
  }

  return {
    board,
    statuses: statuses ?? [],
    tasks: tasksWithMeta,
    allProfiles: allProfiles ?? [],
    assignableProfiles,
    memberIds,
    isOwner,
    currentUserId,
    clientSlug: isOwner ? clientSlug : null,
    subtasksByParent: Object.fromEntries(subtasksByParent),
    checklistsByTask: Object.fromEntries(checklistsByTask),
    commentsByTask: Object.fromEntries(commentsByTask),
    attachmentsByTask: Object.fromEntries(attachmentsByTask),
    timeEntriesByTask: Object.fromEntries(timeEntriesByTask),
    timeTotalsByTask: Object.fromEntries(timeTotalsByTask),
    runningTaskId: (runningEntry as { task_id: string | null } | null)?.task_id ?? null,
    profilesById,
  };
}
