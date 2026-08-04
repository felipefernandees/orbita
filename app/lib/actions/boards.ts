"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSessionProfile } from "@/lib/supabase/profile";
import { CREATABLE_BOARD_TYPE_VALUES, defaultBoardStatusRows } from "@/lib/boards-meta";

export type BoardActionResult = {
  error?: string;
  boardId?: string;
};

/**
 * Cria um board + statuses padrao. Reutilizado tanto pela criacao de cliente
 * (Sprint 1) quanto pelo dialog "Novo board" (Sprint 2).
 */
export async function createBoardWithDefaults(
  supabase: SupabaseClient,
  input: { name: string; type: string; clientId?: string | null }
): Promise<{ boardId?: string; error?: string }> {
  const { data: board, error: boardError } = await supabase
    .from("ops_boards")
    .insert({ name: input.name, type: input.type, client_id: input.clientId ?? null })
    .select("id")
    .single();

  if (boardError || !board) {
    return { error: "Erro ao criar o board." };
  }

  const { error: statusError } = await supabase
    .from("ops_board_statuses")
    .insert(defaultBoardStatusRows(board.id as string));
  if (statusError) {
    return { error: "Board criado, mas houve erro nos statuses padrão." };
  }

  return { boardId: board.id as string };
}

const createBoardSchema = z.object({
  name: z.string().trim().min(2, "O nome precisa ter pelo menos 2 caracteres."),
  type: z.enum(CREATABLE_BOARD_TYPE_VALUES),
});

export async function createBoardAction(
  _prevState: BoardActionResult,
  formData: FormData
): Promise<BoardActionResult> {
  const parsed = createBoardSchema.safeParse({
    name: formData.get("name"),
    type: formData.get("type"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) return { error: "Sessão expirada. Entre de novo." };
  if (profile.role !== "owner") return { error: "Apenas owners podem criar boards." };

  const result = await createBoardWithDefaults(supabase, {
    name: parsed.data.name,
    type: parsed.data.type,
  });
  if (result.error || !result.boardId) return { error: result.error ?? "Erro ao criar o board." };

  await supabase.from("ops_activity_log").insert({
    entity_type: "board",
    entity_id: result.boardId,
    actor_id: user.id,
    action: "created",
    payload: { name: parsed.data.name, type: parsed.data.type },
  });

  revalidatePath("/entregas");
  redirect(`/entregas/${result.boardId}`);
}

export async function setBoardArchivedAction(input: {
  boardId: string;
  archived: boolean;
}): Promise<BoardActionResult> {
  const parsed = z
    .object({ boardId: z.string().uuid(), archived: z.boolean() })
    .safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };

  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) return { error: "Sessão expirada. Entre de novo." };
  if (profile.role !== "owner") {
    return { error: "Apenas owners podem arquivar boards." };
  }

  const { error } = await supabase
    .from("ops_boards")
    .update({ archived: parsed.data.archived })
    .eq("id", parsed.data.boardId);

  if (error) return { error: "Erro ao atualizar o board." };

  await supabase.from("ops_activity_log").insert({
    entity_type: "board",
    entity_id: parsed.data.boardId,
    actor_id: user.id,
    action: parsed.data.archived ? "archived" : "unarchived",
    payload: {},
  });

  revalidatePath("/entregas");
  revalidatePath(`/entregas/${parsed.data.boardId}`);
  return { boardId: parsed.data.boardId };
}

// ---------------------------------------------------------------------------
// Statuses do board (owner only, RLS ja garante)
// ---------------------------------------------------------------------------

export type StatusActionResult = { error?: string };

const statusNameSchema = z.string().trim().min(1, "Informe um nome.").max(60, "Nome longo demais.");
const colorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, "Cor inválida.");

export async function createBoardStatusAction(input: {
  boardId: string;
  name: string;
  color: string;
}): Promise<StatusActionResult> {
  const parsed = z
    .object({ boardId: z.string().uuid(), name: statusNameSchema, color: colorSchema })
    .safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const { supabase, profile } = await getSessionProfile();
  if (!profile) return { error: "Sessão expirada. Entre de novo." };
  if (profile.role !== "owner") return { error: "Apenas owners podem gerenciar statuses." };

  const { count } = await supabase
    .from("ops_board_statuses")
    .select("id", { count: "exact", head: true })
    .eq("board_id", parsed.data.boardId);

  const { error } = await supabase.from("ops_board_statuses").insert({
    board_id: parsed.data.boardId,
    name: parsed.data.name,
    color: parsed.data.color,
    sort: count ?? 0,
    group_kind: "open",
  });

  if (error) return { error: "Erro ao criar o status." };
  revalidatePath(`/entregas/${parsed.data.boardId}`);
  return {};
}

export async function updateBoardStatusAction(input: {
  statusId: string;
  boardId: string;
  name?: string;
  color?: string;
  groupKind?: string;
}): Promise<StatusActionResult> {
  const parsed = z
    .object({
      statusId: z.string().uuid(),
      boardId: z.string().uuid(),
      name: statusNameSchema.optional(),
      color: colorSchema.optional(),
      groupKind: z.enum(["open", "active", "done", "closed"]).optional(),
    })
    .safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const { supabase, profile } = await getSessionProfile();
  if (!profile) return { error: "Sessão expirada. Entre de novo." };
  if (profile.role !== "owner") return { error: "Apenas owners podem gerenciar statuses." };

  const patch: Record<string, unknown> = {};
  if (parsed.data.name !== undefined) patch.name = parsed.data.name;
  if (parsed.data.color !== undefined) patch.color = parsed.data.color;
  if (parsed.data.groupKind !== undefined) patch.group_kind = parsed.data.groupKind;

  const { error } = await supabase
    .from("ops_board_statuses")
    .update(patch)
    .eq("id", parsed.data.statusId);

  if (error) return { error: "Erro ao atualizar o status." };
  revalidatePath(`/entregas/${parsed.data.boardId}`);
  return {};
}

export async function reorderBoardStatusesAction(input: {
  boardId: string;
  order: string[];
}): Promise<StatusActionResult> {
  const parsed = z
    .object({ boardId: z.string().uuid(), order: z.array(z.string().uuid()).min(1) })
    .safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };

  const { supabase, profile } = await getSessionProfile();
  if (!profile) return { error: "Sessão expirada. Entre de novo." };
  if (profile.role !== "owner") return { error: "Apenas owners podem gerenciar statuses." };

  const results = await Promise.all(
    parsed.data.order.map((statusId, index) =>
      supabase.from("ops_board_statuses").update({ sort: index }).eq("id", statusId)
    )
  );
  if (results.some((r) => r.error)) return { error: "Erro ao reordenar os statuses." };

  revalidatePath(`/entregas/${parsed.data.boardId}`);
  return {};
}

export async function deleteBoardStatusAction(input: {
  statusId: string;
  boardId: string;
}): Promise<StatusActionResult> {
  const parsed = z
    .object({ statusId: z.string().uuid(), boardId: z.string().uuid() })
    .safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };

  const { supabase, profile } = await getSessionProfile();
  if (!profile) return { error: "Sessão expirada. Entre de novo." };
  if (profile.role !== "owner") return { error: "Apenas owners podem gerenciar statuses." };

  const { count } = await supabase
    .from("ops_tasks")
    .select("id", { count: "exact", head: true })
    .eq("status_id", parsed.data.statusId);

  if ((count ?? 0) > 0) {
    return { error: "Só é possível remover statuses vazios. Mova as tarefas antes." };
  }

  const { error } = await supabase
    .from("ops_board_statuses")
    .delete()
    .eq("id", parsed.data.statusId);

  if (error) return { error: "Erro ao remover o status." };
  revalidatePath(`/entregas/${parsed.data.boardId}`);
  return {};
}

// ---------------------------------------------------------------------------
// Membros do board (owner only)
// ---------------------------------------------------------------------------

export async function toggleBoardMemberAction(input: {
  boardId: string;
  userId: string;
  member: boolean;
}): Promise<StatusActionResult> {
  const parsed = z
    .object({ boardId: z.string().uuid(), userId: z.string().uuid(), member: z.boolean() })
    .safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };

  const { supabase, profile } = await getSessionProfile();
  if (!profile) return { error: "Sessão expirada. Entre de novo." };
  if (profile.role !== "owner") return { error: "Apenas owners podem gerenciar membros." };

  if (parsed.data.member) {
    const { error } = await supabase
      .from("ops_board_members")
      .insert({ board_id: parsed.data.boardId, user_id: parsed.data.userId });
    if (error) return { error: "Erro ao adicionar o membro." };
  } else {
    const { error } = await supabase
      .from("ops_board_members")
      .delete()
      .eq("board_id", parsed.data.boardId)
      .eq("user_id", parsed.data.userId);
    if (error) return { error: "Erro ao remover o membro." };
  }

  revalidatePath(`/entregas/${parsed.data.boardId}`);
  revalidatePath("/entregas");
  return {};
}
