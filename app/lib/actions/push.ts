"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getSessionProfile } from "@/lib/supabase/profile";

/**
 * Guardar e remover inscrições de push.
 *
 * Dois caminhos que não se misturam de propósito, exatamente como nos chamados:
 *   equipe → sessão (owner), grava direto na tabela sob RLS.
 *   portal → token, grava pela RPC SECURITY DEFINER, e o client_id é resolvido
 *            NO BANCO a partir do token. O navegador nunca diz de quem é a
 *            inscrição, senão bastaria mandar outro client_id pra receber
 *            notificação de um cliente que não é o seu.
 */

export type PushActionState = { error?: string; success?: string };

const inscricaoSchema = z.object({
  endpoint: z.string().url().max(2000),
  p256dh: z.string().min(1).max(500),
  auth: z.string().min(1).max(500),
  userAgent: z.string().max(400).optional(),
});

export type InscricaoInput = z.infer<typeof inscricaoSchema>;

// ---------------------------------------------------------------------------
// Lado equipe (sessão)
// ---------------------------------------------------------------------------

export async function salvarInscricaoEquipeAction(
  input: InscricaoInput
): Promise<PushActionState> {
  const parsed = inscricaoSchema.safeParse(input);
  if (!parsed.success) return { error: "Inscrição inválida." };

  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) return { error: "Sessão expirada. Entre de novo." };
  if (profile.role !== "owner") {
    return { error: "Por enquanto só owners recebem estas notificações." };
  }

  // Apaga antes de inserir em vez de upsert: o mesmo endpoint pode estar
  // gravado como inscrição de CLIENTE (o dispositivo visitou um portal antes),
  // e nesse caso o UPDATE não passaria pela policy. Apagar e inserir deixa a
  // linha sempre no estado que a ação atual pediu.
  await supabase.from("ops_push_subscriptions").delete().eq("endpoint", parsed.data.endpoint);

  const { error } = await supabase.from("ops_push_subscriptions").insert({
    endpoint: parsed.data.endpoint,
    p256dh: parsed.data.p256dh,
    auth: parsed.data.auth,
    audience: "equipe",
    user_id: user.id,
    client_id: null,
    user_agent: parsed.data.userAgent ?? null,
  });

  if (error) return { error: "Não consegui salvar a inscrição." };
  return { success: "Notificações ativadas neste aparelho." };
}

export async function removerInscricaoEquipeAction(endpoint: string): Promise<PushActionState> {
  const parsed = z.string().url().max(2000).safeParse(endpoint);
  if (!parsed.success) return { error: "Inscrição inválida." };

  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) return { error: "Sessão expirada. Entre de novo." };

  const { error } = await supabase
    .from("ops_push_subscriptions")
    .delete()
    .eq("endpoint", parsed.data);

  if (error) return { error: "Não consegui desativar." };
  return { success: "Notificações desativadas neste aparelho." };
}

// ---------------------------------------------------------------------------
// Lado cliente (portal, sem sessão: quem autentica é o token)
// ---------------------------------------------------------------------------

const portalSchema = inscricaoSchema.extend({ token: z.string().uuid() });

export async function salvarInscricaoPortalAction(
  input: z.infer<typeof portalSchema>
): Promise<PushActionState> {
  const parsed = portalSchema.safeParse(input);
  if (!parsed.success) return { error: "Inscrição inválida." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("ops_portal_push_subscribe", {
    p_token: parsed.data.token,
    p_endpoint: parsed.data.endpoint,
    p_p256dh: parsed.data.p256dh,
    p_auth: parsed.data.auth,
    p_user_agent: parsed.data.userAgent ?? null,
  });

  if (error) {
    if (/link_invalido/.test(error.message)) {
      return { error: "Este link não está mais ativo." };
    }
    return { error: "Não consegui ativar os avisos." };
  }
  return { success: "Avisos ativados neste aparelho." };
}

export async function removerInscricaoPortalAction(
  token: string,
  endpoint: string
): Promise<PushActionState> {
  const parsed = z
    .object({ token: z.string().uuid(), endpoint: z.string().url().max(2000) })
    .safeParse({ token, endpoint });
  if (!parsed.success) return { error: "Inscrição inválida." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("ops_portal_push_unsubscribe", {
    p_token: parsed.data.token,
    p_endpoint: parsed.data.endpoint,
  });

  if (error) return { error: "Não consegui desativar os avisos." };
  return { success: "Avisos desativados neste aparelho." };
}
