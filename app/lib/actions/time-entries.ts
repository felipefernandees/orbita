"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSessionProfile } from "@/lib/supabase/profile";
import { buildBrNoonTimestamp, buildBrTimestamp } from "@/lib/time-meta";

// duration_ms e coluna GENERATED ALWAYS no banco (ops_0001): calculada
// automaticamente a partir de started_at/ended_at (NULL enquanto o timer
// roda). O Postgres rejeita qualquer INSERT/UPDATE que tente escrever nela
// diretamente, entao nenhuma action deste arquivo deve incluir esse campo.

export type TimeActionResult = {
  error?: string;
  entryId?: string;
  /**
   * Preenchido quando iniciar um timer novo fechou um que já estava rodando.
   * Existe pra tela poder AVISAR o que aconteceu com o anterior: só pode haver
   * um timer por pessoa (índice único parcial, ops_0007), e fechar o antigo em
   * silêncio é como se perde hora sem ninguém notar.
   */
  stoppedPrevious?: { label: string; durationMs: number };
};

function revalidateTimeSurfaces(boardId?: string | null) {
  revalidatePath("/horas");
  revalidatePath("/chamados");
  revalidatePath("/clientes/[slug]/chamados", "page");
  if (boardId) revalidatePath(`/entregas/${boardId}`);
}

/**
 * Fecha o timer aberto do usuário, se houver, e descreve o que fechou.
 * Usado pelos dois pontos de partida (tarefa e chamado).
 */
async function fecharTimerAberto(
  supabase: Awaited<ReturnType<typeof getSessionProfile>>["supabase"],
  userId: string
): Promise<{ label: string; durationMs: number } | undefined> {
  const { data: running } = await supabase
    .from("ops_time_entries")
    .select("id, started_at, task_id, ticket_id")
    .eq("user_id", userId)
    .is("ended_at", null)
    .maybeSingle<{
      id: string;
      started_at: string;
      task_id: string | null;
      ticket_id: string | null;
    }>();

  if (!running) return undefined;

  const fim = new Date();
  await supabase
    .from("ops_time_entries")
    .update({ ended_at: fim.toISOString() })
    .eq("id", running.id);

  let label = "Timer anterior";
  if (running.ticket_id) {
    const { data: t } = await supabase
      .from("ops_tickets")
      .select("title")
      .eq("id", running.ticket_id)
      .maybeSingle<{ title: string }>();
    if (t) label = t.title;
  } else if (running.task_id) {
    const { data: t } = await supabase
      .from("ops_tasks")
      .select("title")
      .eq("id", running.task_id)
      .maybeSingle<{ title: string }>();
    if (t) label = t.title;
  }

  return {
    label,
    durationMs: fim.getTime() - new Date(running.started_at).getTime(),
  };
}

/** Revalida o layout inteiro: usado so pelo timer, que aparece no header em qualquer pagina. */
function revalidateTimerHeader() {
  revalidatePath("/", "layout");
}

// ---------------------------------------------------------------------------
// Timer (no maximo 1 rodando por usuario, garantido por indice unico parcial
// no banco - ops_0007 - e reforcado aqui fechando o anterior antes de abrir).
// ---------------------------------------------------------------------------

const startTimerSchema = z.object({
  taskId: z.string().uuid(),
  boardId: z.string().uuid(),
});

export async function startTimerAction(input: {
  taskId: string;
  boardId: string;
}): Promise<TimeActionResult> {
  const parsed = startTimerSchema.safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };

  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) return { error: "Sessão expirada. Entre de novo." };

  // Confirma que a tarefa existe e e visivel pro usuario (RLS de ops_tasks ja
  // restringe por board membership): impede logar horas em tarefa de board
  // que o colaborador nao participa, mesmo sabendo o id.
  const { data: task } = await supabase
    .from("ops_tasks")
    .select("id")
    .eq("id", parsed.data.taskId)
    .maybeSingle();
  if (!task) return { error: "Tarefa não encontrada ou sem acesso." };

  const stoppedPrevious = await fecharTimerAberto(supabase, user.id);

  const { data: entry, error } = await supabase
    .from("ops_time_entries")
    .insert({
      task_id: parsed.data.taskId,
      user_id: user.id,
      started_at: new Date().toISOString(),
      billable: true,
    })
    .select("id")
    .single();

  if (error || !entry) return { error: "Erro ao iniciar o timer." };

  revalidateTimeSurfaces(parsed.data.boardId);
  revalidateTimerHeader();
  return { entryId: entry.id as string, stoppedPrevious };
}

/**
 * Mesmo timer, começando de dentro de um chamado (para apontar hora de
 * suporte sem sair da tela de Chamados).
 *
 * De propósito NÃO é um timer novo: é a MESMA tabela (ops_time_entries), a
 * mesma regra de um por pessoa e o mesmo widget no cabeçalho. Dois mecanismos
 * de timer no mesmo sistema é o caminho curto pra hora contada duas vezes, e
 * hora é base de cobrança.
 */
export async function startTicketTimerAction(input: {
  ticketId: string;
}): Promise<TimeActionResult> {
  const parsed = z.object({ ticketId: z.string().uuid() }).safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };

  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) return { error: "Sessão expirada. Entre de novo." };

  // A RLS de ops_tickets já restringe o que este usuário enxerga.
  const { data: ticket } = await supabase
    .from("ops_tickets")
    .select("id")
    .eq("id", parsed.data.ticketId)
    .maybeSingle();
  if (!ticket) return { error: "Chamado não encontrado ou sem acesso." };

  const stoppedPrevious = await fecharTimerAberto(supabase, user.id);

  const { data: entry, error } = await supabase
    .from("ops_time_entries")
    .insert({
      ticket_id: parsed.data.ticketId,
      task_id: null,
      user_id: user.id,
      started_at: new Date().toISOString(),
      billable: true,
    })
    .select("id")
    .single();

  if (error || !entry) return { error: "Erro ao iniciar o timer." };

  revalidateTimeSurfaces(null);
  revalidateTimerHeader();
  return { entryId: entry.id as string, stoppedPrevious };
}

const stopTimerSchema = z.object({
  description: z.string().trim().max(2000).optional(),
  boardId: z.string().uuid().nullable().optional(),
  /**
   * Corrige a duração no momento de parar, em minutos. Serve pro timer
   * esquecido ligado (começou sexta, lembrou segunda) e pro almoço no meio.
   * Sem isto, parar um timer de 60 horas gravaria 60 horas caladas.
   */
  durationMinutes: z.coerce.number().int().min(1).max(24 * 60).optional(),
});

/** Para o timer em andamento do usuario logado (so pode haver 1). */
export async function stopTimerAction(input: {
  description?: string;
  boardId?: string | null;
  durationMinutes?: number;
}): Promise<TimeActionResult> {
  const parsed = stopTimerSchema.safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };

  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) return { error: "Sessão expirada. Entre de novo." };

  const { data: running } = await supabase
    .from("ops_time_entries")
    .select("id, started_at, task_id")
    .eq("user_id", user.id)
    .is("ended_at", null)
    .maybeSingle<{ id: string; started_at: string; task_id: string | null }>();

  if (!running) return { error: "Nenhum timer em andamento." };

  // Com correção de duração, o fim passa a ser início + duração informada.
  // O início nunca é mexido: é o único instante que o sistema sabe de verdade.
  const endedAt = parsed.data.durationMinutes
    ? new Date(
        new Date(running.started_at).getTime() + parsed.data.durationMinutes * 60_000
      ).toISOString()
    : new Date().toISOString();

  const patch: Record<string, unknown> = { ended_at: endedAt };
  if (parsed.data.description) patch.description = parsed.data.description;

  const { error } = await supabase.from("ops_time_entries").update(patch).eq("id", running.id);
  if (error) return { error: "Erro ao parar o timer." };

  // Descobre o board da tarefa para revalidar o board tambem (se nao foi passado).
  let boardId = parsed.data.boardId ?? null;
  if (!boardId && running.task_id) {
    const { data: task } = await supabase
      .from("ops_tasks")
      .select("board_id")
      .eq("id", running.task_id)
      .maybeSingle();
    boardId = task?.board_id ?? null;
  }

  revalidateTimeSurfaces(boardId);
  revalidateTimerHeader();
  return { entryId: running.id as string };
}

// ---------------------------------------------------------------------------
// Entradas manuais (data + horario OU duracao direta)
// ---------------------------------------------------------------------------

const manualEntryBaseSchema = z
  .object({
    taskId: z.string().uuid().nullable().optional(),
    boardId: z.string().uuid().nullable().optional(),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida."),
    mode: z.enum(["horario", "duracao"]),
    startTime: z
      .string()
      .regex(/^\d{2}:\d{2}$/)
      .optional(),
    endTime: z
      .string()
      .regex(/^\d{2}:\d{2}$/)
      .optional(),
    durationHours: z.coerce.number().min(0).max(24).optional(),
    durationMinutes: z.coerce.number().min(0).max(59).optional(),
    description: z.string().trim().max(2000).nullable().optional(),
    billable: z.boolean().default(true),
  })
  .refine(
    (v) => (v.mode === "horario" ? Boolean(v.startTime && v.endTime) : true),
    { message: "Informe o horário de início e fim." }
  )
  .refine(
    (v) =>
      v.mode === "duracao"
        ? (v.durationHours ?? 0) > 0 || (v.durationMinutes ?? 0) > 0
        : true,
    { message: "Informe a duração." }
  );

function resolveEntryTimestamps(
  data: z.infer<typeof manualEntryBaseSchema>
): { startedAt: string; endedAt: string } | { error: string } {
  if (data.mode === "horario") {
    const startedAt = buildBrTimestamp(data.date, data.startTime!);
    const endedAt = buildBrTimestamp(data.date, data.endTime!);
    if (new Date(endedAt).getTime() <= new Date(startedAt).getTime()) {
      return { error: "O horário de fim precisa ser depois do início." };
    }
    return { startedAt, endedAt };
  }

  const durationMs = ((data.durationHours ?? 0) * 60 + (data.durationMinutes ?? 0)) * 60000;
  if (durationMs <= 0) return { error: "Informe uma duração maior que zero." };
  const startedAt = buildBrNoonTimestamp(data.date);
  const endedAt = new Date(new Date(startedAt).getTime() + durationMs).toISOString();
  return { startedAt, endedAt };
}

export async function createManualEntryAction(input: {
  taskId?: string | null;
  boardId?: string | null;
  date: string;
  mode: "horario" | "duracao";
  startTime?: string;
  endTime?: string;
  durationHours?: number;
  durationMinutes?: number;
  description?: string | null;
  billable?: boolean;
}): Promise<TimeActionResult> {
  const parsed = manualEntryBaseSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) return { error: "Sessão expirada. Entre de novo." };

  if (parsed.data.taskId) {
    const { data: task } = await supabase
      .from("ops_tasks")
      .select("id")
      .eq("id", parsed.data.taskId)
      .maybeSingle();
    if (!task) return { error: "Tarefa não encontrada ou sem acesso." };
  }

  const resolved = resolveEntryTimestamps(parsed.data);
  if ("error" in resolved) return { error: resolved.error };

  const { data: entry, error } = await supabase
    .from("ops_time_entries")
    .insert({
      task_id: parsed.data.taskId ?? null,
      user_id: user.id,
      description: parsed.data.description || null,
      started_at: resolved.startedAt,
      ended_at: resolved.endedAt,
      billable: parsed.data.billable ?? true,
    })
    .select("id")
    .single();

  if (error || !entry) return { error: "Erro ao criar a entrada de horas." };

  revalidateTimeSurfaces(parsed.data.boardId ?? null);
  return { entryId: entry.id as string };
}

const updateManualEntrySchema = manualEntryBaseSchema.and(
  z.object({ entryId: z.string().uuid() })
);

export async function updateManualEntryAction(input: {
  entryId: string;
  taskId?: string | null;
  boardId?: string | null;
  date: string;
  mode: "horario" | "duracao";
  startTime?: string;
  endTime?: string;
  durationHours?: number;
  durationMinutes?: number;
  description?: string | null;
  billable?: boolean;
}): Promise<TimeActionResult> {
  const parsed = updateManualEntrySchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) return { error: "Sessão expirada. Entre de novo." };

  const { data: existing } = await supabase
    .from("ops_time_entries")
    .select("id, ended_at")
    .eq("id", parsed.data.entryId)
    .maybeSingle();

  if (!existing) return { error: "Entrada não encontrada ou sem permissão." };
  if (!existing.ended_at) {
    return { error: "Pare o timer antes de editar esta entrada." };
  }

  if (parsed.data.taskId) {
    const { data: task } = await supabase
      .from("ops_tasks")
      .select("id")
      .eq("id", parsed.data.taskId)
      .maybeSingle();
    if (!task) return { error: "Tarefa não encontrada ou sem acesso." };
  }

  const resolved = resolveEntryTimestamps(parsed.data);
  if ("error" in resolved) return { error: resolved.error };

  const { data: updated, error } = await supabase
    .from("ops_time_entries")
    .update({
      task_id: parsed.data.taskId ?? null,
      description: parsed.data.description || null,
      started_at: resolved.startedAt,
      ended_at: resolved.endedAt,
      billable: parsed.data.billable ?? true,
    })
    .eq("id", parsed.data.entryId)
    .select("id")
    .maybeSingle();

  if (error) return { error: "Erro ao salvar a entrada." };
  if (!updated) return { error: "Sem permissão para editar esta entrada." };

  revalidateTimeSurfaces(parsed.data.boardId ?? null);
  return { entryId: updated.id as string };
}

export async function deleteTimeEntryAction(input: {
  entryId: string;
  boardId?: string | null;
}): Promise<TimeActionResult> {
  const parsed = z
    .object({ entryId: z.string().uuid(), boardId: z.string().uuid().nullable().optional() })
    .safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };

  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) return { error: "Sessão expirada. Entre de novo." };

  const { data: deleted, error } = await supabase
    .from("ops_time_entries")
    .delete()
    .eq("id", parsed.data.entryId)
    .select("id")
    .maybeSingle();

  if (error) return { error: "Erro ao excluir a entrada." };
  if (!deleted) return { error: "Sem permissão para excluir esta entrada." };

  revalidateTimeSurfaces(parsed.data.boardId ?? null);
  return {};
}

// ---------------------------------------------------------------------------
// Apontamento visto de dentro do chamado (editar e apagar sem ir na tela de
// Horas). Motivo: quem aponta hora dentro do chamado precisa conseguir
// corrigir ali mesmo, sem trocar de tela.
//
// Quem pode o quê é a RLS de ops_time_entries que decide, e ela já diz
// exatamente o que foi pedido: owner mexe em qualquer apontamento, colaborador
// só nos dele (policies ops_time_entries_update/_delete). Por isso aqui não
// existe checagem manual de papel: se a linha não voltar do update/delete, é
// porque a RLS barrou, e a mensagem já diz isso.
// ---------------------------------------------------------------------------

/**
 * Muda a duração (e a descrição) de um apontamento de chamado.
 * Mantém o started_at original e recalcula o fim: assim a entrada continua
 * caindo no mesmo dia do relatório, mesmo editada semanas depois.
 */
export async function atualizarTempoTicketAction(input: {
  entryId: string;
  minutos: number;
  descricao?: string | null;
}): Promise<TimeActionResult> {
  const parsed = z
    .object({
      entryId: z.string().uuid(),
      minutos: z.coerce
        .number()
        .int()
        .min(1, "O tempo precisa ser de pelo menos 1 minuto.")
        .max(24 * 60, "Tempo longo demais para um apontamento só."),
      descricao: z.string().trim().max(500).nullable().optional(),
    })
    .safeParse(input);

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) return { error: "Sessão expirada. Entre de novo." };

  const { data: existing } = await supabase
    .from("ops_time_entries")
    .select("id, started_at, ended_at")
    .eq("id", parsed.data.entryId)
    .maybeSingle<{ id: string; started_at: string; ended_at: string | null }>();

  if (!existing) return { error: "Apontamento não encontrado." };
  if (!existing.ended_at) {
    return { error: "Este timer ainda está rodando. Pare o timer antes de editar." };
  }

  const endedAt = new Date(
    new Date(existing.started_at).getTime() + parsed.data.minutos * 60_000
  ).toISOString();

  const patch: Record<string, unknown> = { ended_at: endedAt };
  if (parsed.data.descricao !== undefined) {
    patch.description = parsed.data.descricao || null;
  }

  const { data: updated, error } = await supabase
    .from("ops_time_entries")
    .update(patch)
    .eq("id", parsed.data.entryId)
    .select("id")
    .maybeSingle();

  if (error) return { error: "Erro ao salvar o apontamento." };
  if (!updated) return { error: "Sem permissão para editar este apontamento." };

  revalidateTimeSurfaces(null);
  return { entryId: updated.id as string };
}

/**
 * Apaga um apontamento pelo chamado. Devolve o saldo na hora: o consumo é
 * sempre somado das entradas existentes, então remover a linha já recompõe
 * "restam este mês" e o saldo de extras, sem nenhum acerto manual.
 */
export async function apagarTempoTicketAction(input: {
  entryId: string;
}): Promise<TimeActionResult> {
  const parsed = z.object({ entryId: z.string().uuid() }).safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };

  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) return { error: "Sessão expirada. Entre de novo." };

  const { data: deleted, error } = await supabase
    .from("ops_time_entries")
    .delete()
    .eq("id", parsed.data.entryId)
    .select("id")
    .maybeSingle();

  if (error) return { error: "Erro ao apagar o apontamento." };
  if (!deleted) return { error: "Sem permissão para apagar este apontamento." };

  revalidateTimeSurfaces(null);
  revalidateTimerHeader();
  return {};
}
