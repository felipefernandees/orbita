"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSessionProfile } from "@/lib/supabase/profile";
import { enviaPushEquipe } from "@/lib/push";

export type AlertActionResult = {
  error?: string;
  alertId?: string;
};

async function requireOwner() {
  const session = await getSessionProfile();
  if (!session.user || !session.profile) {
    return { ...session, error: "Sessão expirada. Entre de novo." };
  }
  if (session.profile.role !== "owner") {
    return { ...session, error: "Apenas owners podem gerenciar alertas." };
  }
  return { ...session, error: undefined };
}

function revalidateAlertSurfaces(clientSlug?: string | null) {
  revalidatePath("/alertas");
  if (clientSlug) revalidatePath(`/alertas/${clientSlug}`);
}

const createAlertSchema = z.object({
  clientId: z.string().uuid(),
  clientSlug: z.string().min(1),
  title: z.string().trim().min(1, "Informe um título.").max(300, "Título longo demais."),
  description: z.string().trim().max(4000).optional(),
  flowName: z.string().trim().max(200).optional(),
});

/** Cadastro manual de alerta (owner only, reforcado aqui alem da RLS). */
export async function createAlertAction(input: {
  clientId: string;
  clientSlug: string;
  title: string;
  description?: string;
  flowName?: string;
}): Promise<AlertActionResult> {
  const parsed = createAlertSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const { supabase, user, error: authError } = await requireOwner();
  if (authError || !user) return { error: authError };

  const { clientId, clientSlug, title, description, flowName } = parsed.data;

  const { data: alert, error } = await supabase
    .from("ops_alerts")
    .insert({
      client_id: clientId,
      title,
      description: description || null,
      flow_name: flowName || null,
      status: "aberto",
      source: "manual",
      created_by: user.id,
    })
    .select("id")
    .single();

  if (error || !alert) return { error: "Erro ao cadastrar o alerta." };

  await supabase.from("ops_activity_log").insert({
    entity_type: "alert",
    entity_id: alert.id,
    actor_id: user.id,
    action: "created",
    payload: { title, client_id: clientId },
  });

  // Alerta cadastrado à mão pelo próprio owner: avisa só o resto da equipe.
  await enviaPushEquipe(
    { title: "Alerta novo", body: title, url: `/alertas/${clientSlug}` },
    { excludeUserId: user.id, kind: "alerta_novo" }
  );

  revalidateAlertSurfaces(clientSlug);
  return { alertId: alert.id as string };
}

const resolveAlertSchema = z.object({
  alertId: z.string().uuid(),
  clientSlug: z.string().min(1),
});

export async function resolveAlertAction(input: {
  alertId: string;
  clientSlug: string;
}): Promise<AlertActionResult> {
  const parsed = resolveAlertSchema.safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };

  const { supabase, user, error: authError } = await requireOwner();
  if (authError || !user) return { error: authError };

  const { alertId, clientSlug } = parsed.data;

  const { error } = await supabase
    .from("ops_alerts")
    .update({
      status: "resolvido",
      resolved_at: new Date().toISOString(),
      resolved_by: user.id,
    })
    .eq("id", alertId);

  if (error) return { error: "Erro ao resolver o alerta." };

  await supabase.from("ops_activity_log").insert({
    entity_type: "alert",
    entity_id: alertId,
    actor_id: user.id,
    action: "resolved",
    payload: {},
  });

  revalidateAlertSurfaces(clientSlug);
  return { alertId };
}

const reopenAlertSchema = resolveAlertSchema;

export async function reopenAlertAction(input: {
  alertId: string;
  clientSlug: string;
}): Promise<AlertActionResult> {
  const parsed = reopenAlertSchema.safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };

  const { supabase, user, error: authError } = await requireOwner();
  if (authError || !user) return { error: authError };

  const { alertId, clientSlug } = parsed.data;

  const { error } = await supabase
    .from("ops_alerts")
    .update({ status: "aberto", resolved_at: null, resolved_by: null })
    .eq("id", alertId);

  if (error) return { error: "Erro ao reabrir o alerta." };

  await supabase.from("ops_activity_log").insert({
    entity_type: "alert",
    entity_id: alertId,
    actor_id: user.id,
    action: "reopened",
    payload: {},
  });

  revalidateAlertSurfaces(clientSlug);
  return { alertId };
}
