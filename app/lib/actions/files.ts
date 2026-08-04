"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSessionProfile } from "@/lib/supabase/profile";

const ATTACHMENTS_BUCKET = "ops-attachments";
const CONTRACTS_BUCKET = "ops-contracts";
const MAX_FILE_SIZE = 20 * 1024 * 1024; // 20 MB

export type FileActionResult = {
  error?: string;
  url?: string;
};

function sanitizeFilename(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
}

const uploadSchema = z.object({
  clientId: z.string().uuid(),
  slug: z.string().min(1),
});

export async function uploadAttachmentAction(
  formData: FormData
): Promise<FileActionResult> {
  const parsed = uploadSchema.safeParse({
    clientId: formData.get("clientId"),
    slug: formData.get("slug"),
  });
  if (!parsed.success) return { error: "Dados inválidos." };

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { error: "Selecione um arquivo." };
  }
  if (file.size > MAX_FILE_SIZE) {
    return { error: "Arquivo grande demais (limite de 20 MB)." };
  }

  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) return { error: "Sessão expirada. Entre de novo." };

  const safeName = sanitizeFilename(file.name) || "arquivo";
  const storagePath = `${parsed.data.clientId}/${randomUUID()}-${safeName}`;

  const { error: uploadError } = await supabase.storage
    .from(ATTACHMENTS_BUCKET)
    .upload(storagePath, file, { contentType: file.type || undefined });

  if (uploadError) return { error: "Erro ao enviar o arquivo." };

  const { error: insertError } = await supabase.from("ops_attachments").insert({
    client_id: parsed.data.clientId,
    storage_path: storagePath,
    filename: file.name,
    size: file.size,
    uploaded_by: user.id,
  });

  if (insertError) {
    await supabase.storage.from(ATTACHMENTS_BUCKET).remove([storagePath]);
    return { error: "Erro ao registrar o arquivo." };
  }

  revalidatePath(`/clientes/${parsed.data.slug}`);
  return {};
}

const uploadTaskSchema = z.object({
  taskId: z.string().uuid(),
  boardId: z.string().uuid(),
});

export async function uploadTaskAttachmentAction(
  formData: FormData
): Promise<FileActionResult> {
  const parsed = uploadTaskSchema.safeParse({
    taskId: formData.get("taskId"),
    boardId: formData.get("boardId"),
  });
  if (!parsed.success) return { error: "Dados inválidos." };

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { error: "Selecione um arquivo." };
  }
  if (file.size > MAX_FILE_SIZE) {
    return { error: "Arquivo grande demais (limite de 20 MB)." };
  }

  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) return { error: "Sessão expirada. Entre de novo." };

  const safeName = sanitizeFilename(file.name) || "arquivo";
  const storagePath = `tasks/${parsed.data.taskId}/${randomUUID()}-${safeName}`;

  const { error: uploadError } = await supabase.storage
    .from(ATTACHMENTS_BUCKET)
    .upload(storagePath, file, { contentType: file.type || undefined });

  if (uploadError) return { error: "Erro ao enviar o arquivo." };

  const { error: insertError } = await supabase.from("ops_attachments").insert({
    task_id: parsed.data.taskId,
    storage_path: storagePath,
    filename: file.name,
    size: file.size,
    uploaded_by: user.id,
  });

  if (insertError) {
    await supabase.storage.from(ATTACHMENTS_BUCKET).remove([storagePath]);
    return { error: "Erro ao registrar o arquivo." };
  }

  revalidatePath(`/entregas/${parsed.data.boardId}`);
  return {};
}

export async function deleteTaskAttachmentAction(input: {
  attachmentId: string;
  boardId: string;
}): Promise<FileActionResult> {
  const parsed = z
    .object({ attachmentId: z.string().uuid(), boardId: z.string().uuid() })
    .safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };

  const { supabase, profile } = await getSessionProfile();
  if (!profile) return { error: "Sessão expirada. Entre de novo." };

  const { data: attachment } = await supabase
    .from("ops_attachments")
    .select("storage_path")
    .eq("id", parsed.data.attachmentId)
    .maybeSingle();

  if (!attachment) return { error: "Arquivo não encontrado." };

  const { error: removeError } = await supabase.storage
    .from(ATTACHMENTS_BUCKET)
    .remove([attachment.storage_path]);
  if (removeError) return { error: "Erro ao remover o arquivo do storage." };

  const { error } = await supabase
    .from("ops_attachments")
    .delete()
    .eq("id", parsed.data.attachmentId);
  if (error) return { error: "Erro ao remover o registro do arquivo." };

  revalidatePath(`/entregas/${parsed.data.boardId}`);
  return {};
}

export async function getAttachmentUrlAction(input: {
  attachmentId: string;
}): Promise<FileActionResult> {
  const parsed = z.object({ attachmentId: z.string().uuid() }).safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };

  const { supabase, profile } = await getSessionProfile();
  if (!profile) return { error: "Sessão expirada. Entre de novo." };

  const { data: attachment } = await supabase
    .from("ops_attachments")
    .select("storage_path, filename")
    .eq("id", parsed.data.attachmentId)
    .maybeSingle();

  if (!attachment) return { error: "Arquivo não encontrado." };

  const { data, error } = await supabase.storage
    .from(ATTACHMENTS_BUCKET)
    .createSignedUrl(attachment.storage_path, 120, {
      download: attachment.filename,
    });

  if (error || !data?.signedUrl) return { error: "Erro ao gerar o link." };
  return { url: data.signedUrl };
}

/**
 * Toggle "visível para o cliente no portal" de um documento (anexo de nível
 * cliente, task_id nulo). Mesmo padrão do toggle de checklist: quem já tem
 * acesso ao anexo pode marcar, o RLS de ops_attachments restringe a linha.
 * Anexo de tarefa nunca aparece no portal (a RPC só lê task_id is null), o
 * toggle nesses casos fica só guardado, sem efeito visível pro cliente.
 */
const toggleVisibleSchema = z.object({
  attachmentId: z.string().uuid(),
  slug: z.string().min(1),
  visibleToClient: z.boolean(),
});

export async function toggleAttachmentVisibleAction(input: {
  attachmentId: string;
  slug: string;
  visibleToClient: boolean;
}): Promise<FileActionResult> {
  const parsed = toggleVisibleSchema.safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };

  const { supabase, profile } = await getSessionProfile();
  if (!profile) return { error: "Sessão expirada. Entre de novo." };

  const { error } = await supabase
    .from("ops_attachments")
    .update({ visible_to_client: parsed.data.visibleToClient })
    .eq("id", parsed.data.attachmentId);

  if (error) return { error: "Erro ao atualizar a visibilidade do documento." };
  revalidatePath(`/clientes/${parsed.data.slug}`);
  return {};
}

export async function deleteAttachmentAction(input: {
  attachmentId: string;
  slug: string;
}): Promise<FileActionResult> {
  const parsed = z
    .object({ attachmentId: z.string().uuid(), slug: z.string().min(1) })
    .safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };

  const { supabase, profile } = await getSessionProfile();
  if (!profile) return { error: "Sessão expirada. Entre de novo." };

  const { data: attachment } = await supabase
    .from("ops_attachments")
    .select("storage_path")
    .eq("id", parsed.data.attachmentId)
    .maybeSingle();

  if (!attachment) return { error: "Arquivo não encontrado." };

  const { error: removeError } = await supabase.storage
    .from(ATTACHMENTS_BUCKET)
    .remove([attachment.storage_path]);
  if (removeError) return { error: "Erro ao remover o arquivo do storage." };

  const { error } = await supabase
    .from("ops_attachments")
    .delete()
    .eq("id", parsed.data.attachmentId);
  if (error) return { error: "Erro ao remover o registro do arquivo." };

  revalidatePath(`/clientes/${parsed.data.slug}`);
  return {};
}

// ---------------------------------------------------------------------------
// Contratos (bucket ops-contracts, somente owner). Sem registro em tabela:
// a listagem vem direto do storage e as policies do bucket ja bloqueiam
// qualquer acesso de collaborator.
// ---------------------------------------------------------------------------

async function requireOwner() {
  const session = await getSessionProfile();
  if (!session.user || !session.profile) {
    return { ...session, error: "Sessão expirada. Entre de novo." };
  }
  if (session.profile.role !== "owner") {
    return { ...session, error: "Apenas owners podem acessar contratos." };
  }
  return { ...session, error: undefined };
}

export async function uploadContractAction(
  formData: FormData
): Promise<FileActionResult> {
  const parsed = uploadSchema.safeParse({
    clientId: formData.get("clientId"),
    slug: formData.get("slug"),
  });
  if (!parsed.success) return { error: "Dados inválidos." };

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { error: "Selecione um arquivo." };
  }
  if (file.size > MAX_FILE_SIZE) {
    return { error: "Arquivo grande demais (limite de 20 MB)." };
  }

  const { supabase, error: authError } = await requireOwner();
  if (authError) return { error: authError };

  const safeName = sanitizeFilename(file.name) || "contrato";
  const storagePath = `${parsed.data.clientId}/${randomUUID()}-${safeName}`;

  const { error } = await supabase.storage
    .from(CONTRACTS_BUCKET)
    .upload(storagePath, file, { contentType: file.type || undefined });

  if (error) return { error: "Erro ao enviar o contrato." };

  revalidatePath(`/clientes/${parsed.data.slug}`);
  return {};
}

export async function getContractUrlAction(input: {
  path: string;
}): Promise<FileActionResult> {
  const parsed = z.object({ path: z.string().min(1) }).safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };

  const { supabase, error: authError } = await requireOwner();
  if (authError) return { error: authError };

  const { data, error } = await supabase.storage
    .from(CONTRACTS_BUCKET)
    .createSignedUrl(parsed.data.path, 120, { download: true });

  if (error || !data?.signedUrl) return { error: "Erro ao gerar o link." };
  return { url: data.signedUrl };
}

export async function deleteContractAction(input: {
  path: string;
  slug: string;
}): Promise<FileActionResult> {
  const parsed = z
    .object({ path: z.string().min(1), slug: z.string().min(1) })
    .safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };

  const { supabase, error: authError } = await requireOwner();
  if (authError) return { error: authError };

  const { error } = await supabase.storage
    .from(CONTRACTS_BUCKET)
    .remove([parsed.data.path]);

  if (error) return { error: "Erro ao remover o contrato." };

  revalidatePath(`/clientes/${parsed.data.slug}`);
  return {};
}
