"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSessionProfile } from "@/lib/supabase/profile";

export type PortalTokenActionResult = {
  error?: string;
  token?: string;
  enabled?: boolean;
};

async function requireOwner() {
  const session = await getSessionProfile();
  if (!session.user || !session.profile) {
    return { ...session, error: "Sessão expirada. Entre de novo." };
  }
  if (session.profile.role !== "owner") {
    return { ...session, error: "Apenas owners podem gerenciar o portal do cliente." };
  }
  return { ...session, error: undefined };
}

const baseSchema = z.object({
  clientId: z.string().uuid(),
  slug: z.string().min(1),
});

/**
 * Gera o token do portal deste cliente. Se ja existir (unique em client_id,
 * ops_0015), so devolve o existente em vez de duplicar.
 */
export async function createPortalTokenAction(input: {
  clientId: string;
  slug: string;
}): Promise<PortalTokenActionResult> {
  const parsed = baseSchema.safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };

  const { supabase, user, error: authError } = await requireOwner();
  if (authError || !user) return { error: authError };

  const { clientId, slug } = parsed.data;

  const { data: existing } = await supabase
    .from("ops_portal_tokens")
    .select("token, enabled")
    .eq("client_id", clientId)
    .maybeSingle();

  if (existing) {
    return { token: existing.token as string, enabled: existing.enabled as boolean };
  }

  const { data, error } = await supabase
    .from("ops_portal_tokens")
    .insert({ client_id: clientId })
    .select("token, enabled")
    .single();

  if (error || !data) return { error: "Erro ao gerar o link do portal." };

  await supabase.from("ops_activity_log").insert({
    entity_type: "portal_token",
    entity_id: clientId,
    actor_id: user.id,
    action: "created",
    payload: {},
  });

  revalidatePath(`/clientes/${slug}`);
  return { token: data.token as string, enabled: data.enabled as boolean };
}

export async function togglePortalTokenAction(input: {
  clientId: string;
  slug: string;
  enabled: boolean;
}): Promise<PortalTokenActionResult> {
  const parsed = baseSchema.extend({ enabled: z.boolean() }).safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };

  const { supabase, user, error: authError } = await requireOwner();
  if (authError || !user) return { error: authError };

  const { clientId, slug, enabled } = parsed.data;

  const { error } = await supabase
    .from("ops_portal_tokens")
    .update({ enabled })
    .eq("client_id", clientId);

  if (error) return { error: "Erro ao atualizar o portal." };

  await supabase.from("ops_activity_log").insert({
    entity_type: "portal_token",
    entity_id: clientId,
    actor_id: user.id,
    action: enabled ? "enabled" : "disabled",
    payload: {},
  });

  revalidatePath(`/clientes/${slug}`);
  return { enabled };
}

/** Troca o uuid do token: o link antigo para de funcionar imediatamente. */
export async function regeneratePortalTokenAction(input: {
  clientId: string;
  slug: string;
}): Promise<PortalTokenActionResult> {
  const parsed = baseSchema.safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };

  const { supabase, user, error: authError } = await requireOwner();
  if (authError || !user) return { error: authError };

  const { clientId, slug } = parsed.data;
  const newToken = randomUUID();

  const { data, error } = await supabase
    .from("ops_portal_tokens")
    .update({ token: newToken, last_seen_at: null })
    .eq("client_id", clientId)
    .select("token, enabled")
    .single();

  if (error || !data) return { error: "Erro ao regenerar o link do portal." };

  await supabase.from("ops_activity_log").insert({
    entity_type: "portal_token",
    entity_id: clientId,
    actor_id: user.id,
    action: "regenerated",
    payload: {},
  });

  revalidatePath(`/clientes/${slug}`);
  return { token: data.token as string, enabled: data.enabled as boolean };
}
