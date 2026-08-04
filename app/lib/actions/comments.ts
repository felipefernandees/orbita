"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSessionProfile } from "@/lib/supabase/profile";

export type CommentActionResult = { error?: string };

const uuid = z.string().uuid();
const bodySchema = z.string().trim().min(1, "Escreva algo antes de enviar.").max(5000);

export async function createCommentAction(input: {
  taskId: string;
  boardId: string;
  body: string;
}): Promise<CommentActionResult> {
  const parsed = z
    .object({ taskId: uuid, boardId: uuid, body: bodySchema })
    .safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) return { error: "Sessão expirada. Entre de novo." };

  const { error } = await supabase.from("ops_comments").insert({
    task_id: parsed.data.taskId,
    author_id: user.id,
    body: parsed.data.body,
  });

  if (error) return { error: "Erro ao publicar o comentário." };
  revalidatePath(`/entregas/${parsed.data.boardId}`);
  return {};
}

export async function updateCommentAction(input: {
  commentId: string;
  boardId: string;
  body: string;
}): Promise<CommentActionResult> {
  const parsed = z
    .object({ commentId: uuid, boardId: uuid, body: bodySchema })
    .safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) return { error: "Sessão expirada. Entre de novo." };

  const { data: comment } = await supabase
    .from("ops_comments")
    .select("author_id")
    .eq("id", parsed.data.commentId)
    .maybeSingle();

  if (!comment) return { error: "Comentário não encontrado." };
  if (comment.author_id !== user.id) {
    return { error: "Você só pode editar seus próprios comentários." };
  }

  const { error } = await supabase
    .from("ops_comments")
    .update({ body: parsed.data.body })
    .eq("id", parsed.data.commentId);

  if (error) return { error: "Erro ao editar o comentário." };
  revalidatePath(`/entregas/${parsed.data.boardId}`);
  return {};
}

export async function deleteCommentAction(input: {
  commentId: string;
  boardId: string;
}): Promise<CommentActionResult> {
  const parsed = z.object({ commentId: uuid, boardId: uuid }).safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };

  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) return { error: "Sessão expirada. Entre de novo." };

  const { data: comment } = await supabase
    .from("ops_comments")
    .select("author_id")
    .eq("id", parsed.data.commentId)
    .maybeSingle();

  if (!comment) return { error: "Comentário não encontrado." };
  if (comment.author_id !== user.id) {
    return { error: "Você só pode apagar seus próprios comentários." };
  }

  const { error } = await supabase
    .from("ops_comments")
    .delete()
    .eq("id", parsed.data.commentId);

  if (error) return { error: "Erro ao apagar o comentário." };
  revalidatePath(`/entregas/${parsed.data.boardId}`);
  return {};
}
