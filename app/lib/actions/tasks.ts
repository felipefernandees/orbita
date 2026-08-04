"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSessionProfile } from "@/lib/supabase/profile";
import { TASK_PRIORITY_VALUES } from "@/lib/boards-meta";

export type TaskActionResult = {
  error?: string;
  taskId?: string;
};

const uuid = z.string().uuid();
const optionalDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.")
  .nullable()
  .optional();

function revalidateBoard(boardId: string) {
  revalidatePath(`/entregas/${boardId}`);
  revalidatePath("/entregas");
}

// ---------------------------------------------------------------------------
// Criacao rapida (coluna do kanban ou subtarefa)
// ---------------------------------------------------------------------------

const createTaskSchema = z.object({
  boardId: uuid,
  statusId: uuid.nullable().optional(),
  title: z.string().trim().min(1, "Informe um título.").max(300, "Título longo demais."),
  parentTaskId: uuid.nullable().optional(),
});

export async function createTaskAction(input: {
  boardId: string;
  statusId?: string | null;
  title: string;
  parentTaskId?: string | null;
}): Promise<TaskActionResult> {
  const parsed = createTaskSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) return { error: "Sessão expirada. Entre de novo." };

  let statusId = parsed.data.statusId ?? null;
  if (!statusId) {
    const { data: firstStatus } = await supabase
      .from("ops_board_statuses")
      .select("id")
      .eq("board_id", parsed.data.boardId)
      .order("sort", { ascending: true })
      .limit(1)
      .maybeSingle();
    statusId = firstStatus?.id ?? null;
  }

  const { count } = await supabase
    .from("ops_tasks")
    .select("id", { count: "exact", head: true })
    .eq("board_id", parsed.data.boardId)
    .eq("status_id", statusId ?? "");

  const { data: task, error } = await supabase
    .from("ops_tasks")
    .insert({
      board_id: parsed.data.boardId,
      title: parsed.data.title,
      status_id: statusId,
      parent_task_id: parsed.data.parentTaskId ?? null,
      sort: count ?? 0,
      created_by: user.id,
    })
    .select("id")
    .single();

  if (error || !task) return { error: "Erro ao criar a tarefa." };

  await supabase.from("ops_activity_log").insert({
    entity_type: "task",
    entity_id: task.id,
    actor_id: user.id,
    action: "created",
    payload: { title: parsed.data.title, board_id: parsed.data.boardId },
  });

  revalidateBoard(parsed.data.boardId);
  return { taskId: task.id as string };
}

// ---------------------------------------------------------------------------
// Edicao de campos (modal de tarefa)
// ---------------------------------------------------------------------------

const updateTaskSchema = z.object({
  taskId: uuid,
  boardId: uuid,
  title: z.string().trim().min(1).max(300).optional(),
  description: z.string().max(20000).nullable().optional(),
  statusId: uuid.nullable().optional(),
  priority: z.enum(TASK_PRIORITY_VALUES).optional(),
  dueDate: optionalDate,
  startDate: optionalDate,
  assigneeId: uuid.nullable().optional(),
  visibleToClient: z.boolean().optional(),
});

export async function updateTaskAction(input: {
  taskId: string;
  boardId: string;
  title?: string;
  description?: string | null;
  statusId?: string | null;
  priority?: string;
  dueDate?: string | null;
  startDate?: string | null;
  assigneeId?: string | null;
  visibleToClient?: boolean;
}): Promise<TaskActionResult> {
  const parsed = updateTaskSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) return { error: "Sessão expirada. Entre de novo." };

  const patch: Record<string, unknown> = {};
  if (parsed.data.title !== undefined) patch.title = parsed.data.title;
  if (parsed.data.description !== undefined) patch.description = parsed.data.description;
  if (parsed.data.statusId !== undefined) patch.status_id = parsed.data.statusId;
  if (parsed.data.priority !== undefined) patch.priority = parsed.data.priority;
  if (parsed.data.dueDate !== undefined) patch.due_date = parsed.data.dueDate || null;
  if (parsed.data.startDate !== undefined) patch.start_date = parsed.data.startDate || null;
  if (parsed.data.assigneeId !== undefined) patch.assignee_id = parsed.data.assigneeId;
  if (parsed.data.visibleToClient !== undefined)
    patch.visible_to_client = parsed.data.visibleToClient;

  if (Object.keys(patch).length === 0) return {};

  const { error } = await supabase
    .from("ops_tasks")
    .update(patch)
    .eq("id", parsed.data.taskId);

  if (error) return { error: "Erro ao salvar a tarefa." };

  if (parsed.data.statusId !== undefined) {
    await supabase.from("ops_activity_log").insert({
      entity_type: "task",
      entity_id: parsed.data.taskId,
      actor_id: user.id,
      action: "status_changed",
      payload: { status_id: parsed.data.statusId },
    });
  }

  revalidateBoard(parsed.data.boardId);
  return { taskId: parsed.data.taskId };
}

// ---------------------------------------------------------------------------
// Drag and drop: mover entre colunas / reordenar dentro da coluna
// ---------------------------------------------------------------------------

export async function moveTaskAction(input: {
  boardId: string;
  taskId: string;
  statusId: string;
  orderedTaskIds: string[];
}): Promise<TaskActionResult> {
  const parsed = z
    .object({
      boardId: uuid,
      taskId: uuid,
      statusId: uuid,
      orderedTaskIds: z.array(uuid).min(1),
    })
    .safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };

  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) return { error: "Sessão expirada. Entre de novo." };

  const { error: statusError } = await supabase
    .from("ops_tasks")
    .update({ status_id: parsed.data.statusId })
    .eq("id", parsed.data.taskId);
  if (statusError) return { error: "Erro ao mover a tarefa." };

  const results = await Promise.all(
    parsed.data.orderedTaskIds.map((taskId, index) =>
      supabase.from("ops_tasks").update({ sort: index }).eq("id", taskId)
    )
  );
  if (results.some((r) => r.error)) return { error: "Erro ao reordenar as tarefas." };

  await supabase.from("ops_activity_log").insert({
    entity_type: "task",
    entity_id: parsed.data.taskId,
    actor_id: user.id,
    action: "status_changed",
    payload: { status_id: parsed.data.statusId, via: "drag_and_drop" },
  });

  revalidateBoard(parsed.data.boardId);
  return {};
}

// ---------------------------------------------------------------------------
// Concluir / excluir
// ---------------------------------------------------------------------------

export async function completeTaskAction(input: {
  taskId: string;
  boardId: string;
}): Promise<TaskActionResult> {
  const parsed = z.object({ taskId: uuid, boardId: uuid }).safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };

  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) return { error: "Sessão expirada. Entre de novo." };

  const { data: doneStatus } = await supabase
    .from("ops_board_statuses")
    .select("id")
    .eq("board_id", parsed.data.boardId)
    .in("group_kind", ["done", "closed"])
    .order("sort", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (!doneStatus) {
    return { error: "Este board não tem um status de conclusão configurado." };
  }

  const { error } = await supabase
    .from("ops_tasks")
    .update({ status_id: doneStatus.id, closed_at: new Date().toISOString() })
    .eq("id", parsed.data.taskId);

  if (error) return { error: "Erro ao concluir a tarefa." };

  await supabase.from("ops_activity_log").insert({
    entity_type: "task",
    entity_id: parsed.data.taskId,
    actor_id: user.id,
    action: "completed",
    payload: { status_id: doneStatus.id },
  });

  revalidateBoard(parsed.data.boardId);
  return {};
}

const ATTACHMENTS_BUCKET = "ops-attachments";

export async function deleteTaskAction(input: {
  taskId: string;
  boardId: string;
}): Promise<TaskActionResult> {
  const parsed = z.object({ taskId: uuid, boardId: uuid }).safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };

  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) return { error: "Sessão expirada. Entre de novo." };

  const { data: task } = await supabase
    .from("ops_tasks")
    .select("created_by")
    .eq("id", parsed.data.taskId)
    .maybeSingle();

  if (!task) return { error: "Tarefa não encontrada." };
  const canDelete = profile.role === "owner" || task.created_by === user.id;
  if (!canDelete) {
    return { error: "Apenas o owner ou quem criou a tarefa pode excluí-la." };
  }

  // Sem cascade no banco: remove primeiro dependencias diretas.
  await supabase.from("ops_comments").delete().eq("task_id", parsed.data.taskId);
  await supabase
    .from("ops_checklist_items")
    .delete()
    .in(
      "checklist_id",
      (
        await supabase.from("ops_checklists").select("id").eq("task_id", parsed.data.taskId)
      ).data?.map((c) => c.id) ?? []
    );
  await supabase.from("ops_checklists").delete().eq("task_id", parsed.data.taskId);

  const { data: attachments } = await supabase
    .from("ops_attachments")
    .select("storage_path")
    .eq("task_id", parsed.data.taskId);
  if (attachments && attachments.length > 0) {
    await supabase.storage
      .from(ATTACHMENTS_BUCKET)
      .remove(attachments.map((a) => a.storage_path));
  }
  await supabase.from("ops_attachments").delete().eq("task_id", parsed.data.taskId);
  await supabase.from("ops_time_entries").delete().eq("task_id", parsed.data.taskId);
  // Subtarefas orfas: desvincula do pai em vez de apagar em cascata.
  await supabase
    .from("ops_tasks")
    .update({ parent_task_id: null })
    .eq("parent_task_id", parsed.data.taskId);

  const { error } = await supabase.from("ops_tasks").delete().eq("id", parsed.data.taskId);
  if (error) return { error: "Erro ao excluir a tarefa." };

  await supabase.from("ops_activity_log").insert({
    entity_type: "task",
    entity_id: parsed.data.taskId,
    actor_id: user.id,
    action: "deleted",
    payload: { board_id: parsed.data.boardId },
  });

  revalidateBoard(parsed.data.boardId);
  return {};
}

