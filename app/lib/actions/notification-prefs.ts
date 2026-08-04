"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getSessionProfile } from "@/lib/supabase/profile";
import {
  CLIENTE_KINDS,
  EQUIPE_KINDS,
  type NotificationPrefs,
} from "@/lib/notification-kinds";

/**
 * Ligar e desligar cada tipo de notificação.
 *
 * A preferência é da CONTA, não do aparelho: "isso me interessa" vale em
 * qualquer dispositivo. Por isso a chave é o usuário (equipe) ou o cliente
 * (portal), nunca a inscrição de push, que é por navegador.
 *
 * Ausência de linha significa LIGADO. Só é gravado o que foi mexido.
 */

export type PrefActionResult = { error?: string; success?: string };

const kindsEquipe = EQUIPE_KINDS.map((k) => k.kind) as [string, ...string[]];
const kindsCliente = CLIENTE_KINDS.map((k) => k.kind) as [string, ...string[]];

// ---------------------------------------------------------------------------
// Equipe (sessão)
// ---------------------------------------------------------------------------

export async function salvarPrefEquipeAction(input: {
  kind: string;
  enabled: boolean;
}): Promise<PrefActionResult> {
  const parsed = z
    .object({ kind: z.enum(kindsEquipe), enabled: z.boolean() })
    .safeParse(input);
  if (!parsed.success) return { error: "Tipo de notificação inválido." };

  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) return { error: "Sessão expirada. Entre de novo." };

  // Via RPC, e não .upsert(): o índice único desta tabela é PARCIAL
  // (where user_id is not null), e ON CONFLICT em índice parcial precisa do
  // predicado, que o PostgREST não deixa mandar. O upsert falhava sempre.
  // A função é SECURITY INVOKER, então a RLS continua valendo (ops_0027).
  const { error } = await supabase.rpc("ops_set_notification_pref", {
    p_kind: parsed.data.kind,
    p_enabled: parsed.data.enabled,
  });

  if (error) return { error: "Não consegui salvar a preferência." };

  revalidatePath("/", "layout");
  return { success: parsed.data.enabled ? "Notificação ligada." : "Notificação desligada." };
}

/** Lido pelo layout (Server Component) pra montar o sino já no estado certo. */
export async function getPrefsEquipe(): Promise<NotificationPrefs> {
  const { supabase, user } = await getSessionProfile();
  if (!user) return {};

  const { data } = await supabase
    .from("ops_notification_prefs")
    .select("kind, enabled")
    .eq("user_id", user.id);

  const prefs: NotificationPrefs = {};
  for (const row of (data ?? []) as { kind: string; enabled: boolean }[]) {
    prefs[row.kind] = row.enabled;
  }
  return prefs;
}

// ---------------------------------------------------------------------------
// Cliente (portal, sem sessão: quem autentica é o token)
// ---------------------------------------------------------------------------

export async function salvarPrefPortalAction(input: {
  token: string;
  kind: string;
  enabled: boolean;
}): Promise<PrefActionResult> {
  const parsed = z
    .object({
      token: z.string().uuid(),
      kind: z.enum(kindsCliente),
      enabled: z.boolean(),
    })
    .safeParse(input);
  if (!parsed.success) return { error: "Preferência inválida." };

  const supabase = await createClient();
  // A RPC revalida o token e tem a própria allowlist de tipos: o navegador
  // nunca decide de quem é a preferência nem grava chave inventada.
  const { error } = await supabase.rpc("ops_portal_push_pref_set", {
    p_token: parsed.data.token,
    p_kind: parsed.data.kind,
    p_enabled: parsed.data.enabled,
  });

  if (error) {
    if (/link_invalido/.test(error.message)) {
      return { error: "Este link não está mais ativo." };
    }
    return { error: "Não consegui salvar a preferência." };
  }

  revalidatePath(`/portal/${parsed.data.token}`);
  return { success: parsed.data.enabled ? "Aviso ligado." : "Aviso desligado." };
}
