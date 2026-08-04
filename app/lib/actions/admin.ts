"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSessionProfile } from "@/lib/supabase/profile";
import { parseBRL } from "@/lib/format";

export type ActionState = {
  error?: string;
  success?: string;
};

const ROLE_VALUES = ["owner", "collaborator"] as const;

// ---------------------------------------------------------------------------
// Membros (ops_profiles)
// ---------------------------------------------------------------------------

const updateMemberSchema = z.object({
  userId: z.string().uuid(),
  role: z.enum(ROLE_VALUES),
  hourlyRate: z.string().optional(),
  active: z.boolean(),
});

export async function updateMemberAction(input: {
  userId: string;
  role: string;
  hourlyRate?: string;
  active: boolean;
}): Promise<ActionState> {
  const parsed = updateMemberSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) return { error: "Sessão expirada. Entre de novo." };
  if (profile.role !== "owner") {
    return { error: "Apenas owners podem editar membros." };
  }

  const { userId, role, hourlyRate, active } = parsed.data;

  // Trava de seguranca: nunca deixar o proprio owner se desativar ou se
  // rebaixar por aqui (evita autolockout sem outro owner logado pra reverter).
  if (userId === user.id && (active === false || role !== "owner")) {
    return { error: "Você não pode desativar ou rebaixar a própria conta por aqui." };
  }

  const hourlyParsed =
    hourlyRate && hourlyRate.trim() !== "" ? parseBRL(hourlyRate) : null;
  if (hourlyRate && hourlyRate.trim() !== "" && hourlyParsed === null) {
    return { error: "Valor/hora inválido. Use o formato 25,00." };
  }

  const { error } = await supabase
    .from("ops_profiles")
    .update({ role, hourly_rate: hourlyParsed, active })
    .eq("user_id", userId);

  if (error) return { error: "Erro ao salvar o membro." };

  await supabase.from("ops_activity_log").insert({
    entity_type: "profile",
    entity_id: userId,
    actor_id: user.id,
    action: "updated",
    payload: { role, active },
  });

  revalidatePath("/admin");
  return { success: "Membro atualizado." };
}

export type MemberRemovalImpact = {
  timeEntriesCount: number;
  totalDurationMs: number;
  openTasksCount: number;
};

const memberIdSchema = z.string().uuid();

/**
 * So leitura: calcula o impacto de remover alguem, pra mostrar na confirmacao
 * ("fulano tem 42h30 apontadas e 3 entregas em aberto") em vez de bloquear a
 * remocao. Nada aqui e' apagado.
 */
export async function getMemberRemovalImpactAction(
  userId: string
): Promise<{ error?: string; impact?: MemberRemovalImpact }> {
  const parsed = memberIdSchema.safeParse(userId);
  if (!parsed.success) return { error: "Membro inválido." };

  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) return { error: "Sessão expirada. Entre de novo." };
  if (profile.role !== "owner") return { error: "Apenas owners podem remover membros." };

  const [{ data: entries }, { count: openTasksCount }] = await Promise.all([
    supabase.from("ops_time_entries").select("duration_ms").eq("user_id", parsed.data),
    supabase
      .from("ops_tasks")
      .select("id", { count: "exact", head: true })
      .eq("assignee_id", parsed.data)
      .is("closed_at", null),
  ]);

  const totalDurationMs = (entries ?? []).reduce((sum, e) => sum + (e.duration_ms ?? 0), 0);

  return {
    impact: {
      timeEntriesCount: entries?.length ?? 0,
      totalDurationMs,
      openTasksCount: openTasksCount ?? 0,
    },
  };
}

/**
 * Remove membro da equipe: revoga acesso (active=false, agora checado de
 * verdade em getSessionProfile) e desvincula de boards e credenciais. NUNCA
 * apaga ops_profiles nem toca em ops_time_entries/ops_tasks/ops_comments -
 * o historico continua de pe com o nome, porque o perfil segue existindo.
 */
export async function removeMemberAction(userId: string): Promise<ActionState> {
  const parsed = memberIdSchema.safeParse(userId);
  if (!parsed.success) return { error: "Membro inválido." };

  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) return { error: "Sessão expirada. Entre de novo." };
  if (profile.role !== "owner") return { error: "Apenas owners podem remover membros." };

  if (parsed.data === user.id) {
    return { error: "Você não pode remover a própria conta por aqui." };
  }

  const { data: target } = await supabase
    .from("ops_profiles")
    .select("user_id, name, role, active")
    .eq("user_id", parsed.data)
    .maybeSingle<{ user_id: string; name: string; role: "owner" | "collaborator"; active: boolean }>();

  if (!target) return { error: "Membro não encontrado." };

  // Idempotente de propósito: se já estava inativo (ex.: alguém desativou
  // pelo interruptor antigo sem passar por aqui), rodar de novo só garante
  // que o desvínculo de boards/credenciais realmente aconteceu, em vez de
  // travar com "já removido" e esconder o botão de quem mais precisa dele.
  if (target.role === "owner") {
    const { count: otherActiveOwners } = await supabase
      .from("ops_profiles")
      .select("user_id", { count: "exact", head: true })
      .eq("role", "owner")
      .eq("active", true)
      .neq("user_id", parsed.data);
    if (!otherActiveOwners) {
      return { error: "Não é possível remover o único owner ativo." };
    }
  }

  await Promise.all([
    supabase.from("ops_board_members").delete().eq("user_id", parsed.data),
    supabase.from("ops_credential_grants").delete().eq("user_id", parsed.data),
  ]);

  const { error } = await supabase
    .from("ops_profiles")
    .update({ active: false })
    .eq("user_id", parsed.data);

  if (error) return { error: "Erro ao remover o membro." };

  await supabase.from("ops_activity_log").insert({
    entity_type: "profile",
    entity_id: parsed.data,
    actor_id: user.id,
    action: "removed",
    payload: { name: target.name },
  });

  revalidatePath("/admin");
  return {
    success: `${target.name} foi removido. Acesso revogado e desvinculado dos boards e credenciais. Horas e tarefas já registradas continuam no histórico.`,
  };
}

// ---------------------------------------------------------------------------
// Convites (ops_invite_roles)
// ---------------------------------------------------------------------------

const createInviteSchema = z.object({
  email: z.string().trim().toLowerCase().email("E-mail inválido."),
  role: z.enum(ROLE_VALUES),
  hourlyRate: z.string().optional(),
});

export async function createInviteAction(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const parsed = createInviteSchema.safeParse({
    email: formData.get("email"),
    role: formData.get("role"),
    hourlyRate: formData.get("hourlyRate") ?? undefined,
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) return { error: "Sessão expirada. Entre de novo." };
  if (profile.role !== "owner") {
    return { error: "Apenas owners podem convidar membros." };
  }

  const { email, role, hourlyRate } = parsed.data;
  const hourlyParsed =
    hourlyRate && hourlyRate.trim() !== "" ? parseBRL(hourlyRate) : null;
  if (hourlyRate && hourlyRate.trim() !== "" && hourlyParsed === null) {
    return { error: "Valor/hora inválido. Use o formato 25,00." };
  }

  const { error } = await supabase
    .from("ops_invite_roles")
    .upsert({ email, role, hourly_rate: hourlyParsed }, { onConflict: "email" });

  if (error) return { error: "Erro ao salvar o convite." };

  await supabase.from("ops_activity_log").insert({
    entity_type: "invite",
    entity_id: null,
    actor_id: user.id,
    action: "created",
    payload: { email, role },
  });

  revalidatePath("/admin");
  return { success: "Convite salvo. A pessoa já pode criar a conta em /login." };
}

export async function deleteInviteAction(email: string): Promise<ActionState> {
  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) return { error: "Sessão expirada. Entre de novo." };
  if (profile.role !== "owner") {
    return { error: "Apenas owners podem remover convites." };
  }

  const { error } = await supabase.from("ops_invite_roles").delete().eq("email", email);
  if (error) return { error: "Erro ao remover o convite." };

  await supabase.from("ops_activity_log").insert({
    entity_type: "invite",
    entity_id: null,
    actor_id: user.id,
    action: "deleted",
    payload: { email },
  });

  revalidatePath("/admin");
  return { success: "Convite removido." };
}
