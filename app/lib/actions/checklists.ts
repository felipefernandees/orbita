"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSessionProfile } from "@/lib/supabase/profile";

export type ChecklistActionResult = {
  error?: string;
};

const idSchema = z.string().uuid();
const nameSchema = z
  .string()
  .trim()
  .min(1, "Informe um nome.")
  .max(300, "Nome longo demais.");
const slugSchema = z.string().min(1);

/** Checklist pode pertencer a um cliente (Sprint 1) ou a uma tarefa (Sprint 2). */
function revalidateTarget(input: { slug?: string; boardId?: string }) {
  if (input.boardId) revalidatePath(`/entregas/${input.boardId}`);
  if (input.slug) revalidatePath(`/clientes/${input.slug}`);
}

export async function createChecklistAction(input: {
  clientId?: string;
  taskId?: string;
  slug?: string;
  boardId?: string;
  name: string;
}): Promise<ChecklistActionResult> {
  const parsed = z
    .object({
      clientId: idSchema.optional(),
      taskId: idSchema.optional(),
      slug: slugSchema.optional(),
      boardId: idSchema.optional(),
      name: nameSchema,
    })
    .refine((v) => Boolean(v.clientId) !== Boolean(v.taskId), {
      message: "Informe clientId ou taskId (não ambos).",
    })
    .safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const { supabase, profile } = await getSessionProfile();
  if (!profile) return { error: "Sessão expirada. Entre de novo." };

  const { error } = await supabase.from("ops_checklists").insert({
    client_id: parsed.data.clientId ?? null,
    task_id: parsed.data.taskId ?? null,
    name: parsed.data.name,
  });

  if (error) return { error: "Erro ao criar a checklist." };
  revalidateTarget(parsed.data);
  return {};
}

export async function renameChecklistAction(input: {
  checklistId: string;
  slug?: string;
  boardId?: string;
  name: string;
}): Promise<ChecklistActionResult> {
  const parsed = z
    .object({
      checklistId: idSchema,
      slug: slugSchema.optional(),
      boardId: idSchema.optional(),
      name: nameSchema,
    })
    .safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const { supabase, profile } = await getSessionProfile();
  if (!profile) return { error: "Sessão expirada. Entre de novo." };

  const { error } = await supabase
    .from("ops_checklists")
    .update({ name: parsed.data.name })
    .eq("id", parsed.data.checklistId);

  if (error) return { error: "Erro ao renomear a checklist." };
  revalidateTarget(parsed.data);
  return {};
}

export async function deleteChecklistAction(input: {
  checklistId: string;
  slug?: string;
  boardId?: string;
}): Promise<ChecklistActionResult> {
  const parsed = z
    .object({
      checklistId: idSchema,
      slug: slugSchema.optional(),
      boardId: idSchema.optional(),
    })
    .safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };

  const { supabase, profile } = await getSessionProfile();
  if (!profile) return { error: "Sessão expirada. Entre de novo." };

  // Remove filhos, depois pais, depois a checklist (sem cascade no banco).
  const { error: childError } = await supabase
    .from("ops_checklist_items")
    .delete()
    .eq("checklist_id", parsed.data.checklistId)
    .not("parent_item_id", "is", null);
  if (childError) return { error: "Erro ao remover os itens da checklist." };

  const { error: itemError } = await supabase
    .from("ops_checklist_items")
    .delete()
    .eq("checklist_id", parsed.data.checklistId);
  if (itemError) return { error: "Erro ao remover os itens da checklist." };

  const { error } = await supabase
    .from("ops_checklists")
    .delete()
    .eq("id", parsed.data.checklistId);

  if (error) return { error: "Erro ao remover a checklist." };
  revalidateTarget(parsed.data);
  return {};
}

export async function createChecklistItemAction(input: {
  checklistId: string;
  slug?: string;
  boardId?: string;
  name: string;
  parentItemId?: string | null;
}): Promise<ChecklistActionResult> {
  const parsed = z
    .object({
      checklistId: idSchema,
      slug: slugSchema.optional(),
      boardId: idSchema.optional(),
      name: nameSchema,
      parentItemId: idSchema.nullish(),
    })
    .safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const { supabase, profile } = await getSessionProfile();
  if (!profile) return { error: "Sessão expirada. Entre de novo." };

  // Apenas 1 nivel de aninhamento: um filho nao pode virar pai.
  if (parsed.data.parentItemId) {
    const { data: parent } = await supabase
      .from("ops_checklist_items")
      .select("parent_item_id")
      .eq("id", parsed.data.parentItemId)
      .maybeSingle();
    if (!parent) return { error: "Item pai não encontrado." };
    if (parent.parent_item_id) {
      return { error: "Só é permitido um nível de subitens." };
    }
  }

  const { count } = await supabase
    .from("ops_checklist_items")
    .select("id", { count: "exact", head: true })
    .eq("checklist_id", parsed.data.checklistId);

  const { error } = await supabase.from("ops_checklist_items").insert({
    checklist_id: parsed.data.checklistId,
    name: parsed.data.name,
    parent_item_id: parsed.data.parentItemId ?? null,
    sort: count ?? 0,
  });

  if (error) return { error: "Erro ao criar o item." };
  revalidateTarget(parsed.data);
  return {};
}

export async function toggleChecklistItemAction(input: {
  itemId: string;
  slug?: string;
  boardId?: string;
  done: boolean;
}): Promise<ChecklistActionResult> {
  const parsed = z
    .object({
      itemId: idSchema,
      slug: slugSchema.optional(),
      boardId: idSchema.optional(),
      done: z.boolean(),
    })
    .safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };

  const { supabase, profile } = await getSessionProfile();
  if (!profile) return { error: "Sessão expirada. Entre de novo." };

  const { error } = await supabase
    .from("ops_checklist_items")
    .update({ done: parsed.data.done })
    .eq("id", parsed.data.itemId);

  if (error) return { error: "Erro ao atualizar o item." };
  revalidateTarget(parsed.data);
  return {};
}

/**
 * Toggle "visivel para o cliente" de um item de checklist (entrega). Mesmo
 * padrao do toggle de visibilidade em tarefas (task-modal): qualquer membro
 * com acesso ao checklist pode marcar, sem exigir owner - o RLS de
 * ops_checklist_items ja restringe quem enxerga a linha.
 */
export async function toggleChecklistItemVisibleAction(input: {
  itemId: string;
  slug?: string;
  boardId?: string;
  visibleToClient: boolean;
}): Promise<ChecklistActionResult> {
  const parsed = z
    .object({
      itemId: idSchema,
      slug: slugSchema.optional(),
      boardId: idSchema.optional(),
      visibleToClient: z.boolean(),
    })
    .safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };

  const { supabase, profile } = await getSessionProfile();
  if (!profile) return { error: "Sessão expirada. Entre de novo." };

  const { error } = await supabase
    .from("ops_checklist_items")
    .update({ visible_to_client: parsed.data.visibleToClient })
    .eq("id", parsed.data.itemId);

  if (error) return { error: "Erro ao atualizar a visibilidade do item." };
  revalidateTarget(parsed.data);
  return {};
}

/**
 * Quem é o responsável pelo item (equipe|cliente): decide se ele aparece
 * no portal como "entrega em andamento" ou como "o que você precisa fazer".
 * Mesmo padrão de toggleChecklistItemVisibleAction: qualquer membro com
 * acesso já pode marcar, o RLS de ops_checklist_items é quem restringe a
 * linha.
 */
export async function setChecklistItemResponsibleAction(input: {
  itemId: string;
  slug?: string;
  boardId?: string;
  responsible: "equipe" | "cliente";
}): Promise<ChecklistActionResult> {
  const parsed = z
    .object({
      itemId: idSchema,
      slug: slugSchema.optional(),
      boardId: idSchema.optional(),
      responsible: z.enum(["equipe", "cliente"]),
    })
    .safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };

  const { supabase, profile } = await getSessionProfile();
  if (!profile) return { error: "Sessão expirada. Entre de novo." };

  const { error } = await supabase
    .from("ops_checklist_items")
    .update({ responsible: parsed.data.responsible })
    .eq("id", parsed.data.itemId);

  if (error) return { error: "Erro ao atualizar o responsável do item." };
  revalidateTarget(parsed.data);
  return {};
}

export async function renameChecklistItemAction(input: {
  itemId: string;
  slug?: string;
  boardId?: string;
  name: string;
}): Promise<ChecklistActionResult> {
  const parsed = z
    .object({
      itemId: idSchema,
      slug: slugSchema.optional(),
      boardId: idSchema.optional(),
      name: nameSchema,
    })
    .safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const { supabase, profile } = await getSessionProfile();
  if (!profile) return { error: "Sessão expirada. Entre de novo." };

  const { error } = await supabase
    .from("ops_checklist_items")
    .update({ name: parsed.data.name })
    .eq("id", parsed.data.itemId);

  if (error) return { error: "Erro ao renomear o item." };
  revalidateTarget(parsed.data);
  return {};
}

export async function deleteChecklistItemAction(input: {
  itemId: string;
  slug?: string;
  boardId?: string;
}): Promise<ChecklistActionResult> {
  const parsed = z
    .object({
      itemId: idSchema,
      slug: slugSchema.optional(),
      boardId: idSchema.optional(),
    })
    .safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };

  const { supabase, profile } = await getSessionProfile();
  if (!profile) return { error: "Sessão expirada. Entre de novo." };

  // Remove primeiro os filhos do item (1 nivel).
  const { error: childError } = await supabase
    .from("ops_checklist_items")
    .delete()
    .eq("parent_item_id", parsed.data.itemId);
  if (childError) return { error: "Erro ao remover os subitens." };

  const { error } = await supabase
    .from("ops_checklist_items")
    .delete()
    .eq("id", parsed.data.itemId);

  if (error) return { error: "Erro ao remover o item." };
  revalidateTarget(parsed.data);
  return {};
}
