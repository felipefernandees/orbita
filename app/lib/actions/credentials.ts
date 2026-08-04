"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSessionProfile } from "@/lib/supabase/profile";
import { encryptSecret, decryptSecret } from "@/lib/vault/crypto";

export type CredentialActionResult = {
  error?: string;
  credentialId?: string;
};

export type RevealActionResult = {
  error?: string;
  secret?: string;
};

function revalidateCofreSurfaces(slugs: Array<string | null | undefined>) {
  revalidatePath("/cofre");
  for (const slug of slugs) {
    if (slug) revalidatePath(`/clientes/${slug}`);
  }
}

async function requireOwner() {
  const session = await getSessionProfile();
  if (!session.user || !session.profile) {
    return { ...session, error: "Sessão expirada. Entre de novo." };
  }
  if (session.profile.role !== "owner") {
    return { ...session, error: "Apenas owners podem gerenciar o cofre." };
  }
  return { ...session, error: undefined };
}

// ---------------------------------------------------------------------------
// CRUD de credenciais (owner only, reforcado aqui alem da RLS)
// ---------------------------------------------------------------------------

const createCredentialSchema = z.object({
  toolName: z.string().trim().min(1, "Informe a ferramenta."),
  label: z.string().trim().max(120).optional(),
  clientId: z.string().uuid().nullable().optional(),
  clientSlug: z.string().optional(),
  username: z.string().trim().max(200).optional(),
  secret: z.string().min(1, "Informe o segredo."),
  notes: z.string().trim().max(2000).optional(),
});

export async function createCredentialAction(input: {
  toolName: string;
  label?: string;
  clientId?: string | null;
  clientSlug?: string;
  username?: string;
  secret: string;
  notes?: string;
}): Promise<CredentialActionResult> {
  const parsed = createCredentialSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const { supabase, user, error: authError } = await requireOwner();
  if (authError || !user) return { error: authError };

  const { toolName, label, clientId, clientSlug, username, secret, notes } = parsed.data;

  let secretCiphertext: string;
  try {
    secretCiphertext = encryptSecret(secret);
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro ao criptografar o segredo." };
  }

  const { data: credential, error } = await supabase
    .from("ops_credentials")
    .insert({
      client_id: clientId || null,
      tool_name: toolName,
      label: label || null,
      username: username || null,
      secret_ciphertext: secretCiphertext,
      notes: notes || null,
      created_by: user.id,
    })
    .select("id")
    .single();

  if (error || !credential) return { error: "Erro ao criar a credencial." };

  await supabase.from("ops_activity_log").insert({
    entity_type: "credential",
    entity_id: credential.id,
    actor_id: user.id,
    action: "created",
    payload: { tool_name: toolName, label: label || null },
  });

  revalidateCofreSurfaces([clientSlug]);
  return { credentialId: credential.id as string };
}

const updateCredentialSchema = z.object({
  credentialId: z.string().uuid(),
  toolName: z.string().trim().min(1, "Informe a ferramenta."),
  label: z.string().trim().max(120).optional(),
  clientId: z.string().uuid().nullable().optional(),
  clientSlug: z.string().optional(),
  prevClientSlug: z.string().optional(),
  username: z.string().trim().max(200).optional(),
  // Vazio/ausente = mantem o segredo atual (nunca exibido de volta na edicao).
  secret: z.string().optional(),
  notes: z.string().trim().max(2000).optional(),
});

export async function updateCredentialAction(input: {
  credentialId: string;
  toolName: string;
  label?: string;
  clientId?: string | null;
  clientSlug?: string;
  prevClientSlug?: string;
  username?: string;
  secret?: string;
  notes?: string;
}): Promise<CredentialActionResult> {
  const parsed = updateCredentialSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const { supabase, user, error: authError } = await requireOwner();
  if (authError || !user) return { error: authError };

  const {
    credentialId,
    toolName,
    label,
    clientId,
    clientSlug,
    prevClientSlug,
    username,
    secret,
    notes,
  } = parsed.data;

  const patch: Record<string, unknown> = {
    client_id: clientId || null,
    tool_name: toolName,
    label: label || null,
    username: username || null,
    notes: notes || null,
  };

  if (secret && secret.trim() !== "") {
    try {
      patch.secret_ciphertext = encryptSecret(secret);
    } catch (err) {
      return { error: err instanceof Error ? err.message : "Erro ao criptografar o segredo." };
    }
  }

  const { error } = await supabase
    .from("ops_credentials")
    .update(patch)
    .eq("id", credentialId);

  if (error) return { error: "Erro ao salvar a credencial." };

  await supabase.from("ops_activity_log").insert({
    entity_type: "credential",
    entity_id: credentialId,
    actor_id: user.id,
    action: secret ? "updated_secret" : "updated",
    payload: { tool_name: toolName, label: label || null },
  });

  revalidateCofreSurfaces([clientSlug, prevClientSlug]);
  return { credentialId };
}

export async function deleteCredentialAction(input: {
  credentialId: string;
  clientSlug?: string;
}): Promise<CredentialActionResult> {
  const parsed = z
    .object({ credentialId: z.string().uuid(), clientSlug: z.string().optional() })
    .safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };

  const { supabase, user, error: authError } = await requireOwner();
  if (authError || !user) return { error: authError };

  const { error } = await supabase
    .from("ops_credentials")
    .delete()
    .eq("id", parsed.data.credentialId);

  if (error) return { error: "Erro ao excluir a credencial." };

  await supabase.from("ops_activity_log").insert({
    entity_type: "credential",
    entity_id: parsed.data.credentialId,
    actor_id: user.id,
    action: "deleted",
    payload: {},
  });

  revalidateCofreSurfaces([parsed.data.clientSlug]);
  return {};
}

// ---------------------------------------------------------------------------
// Grants (owner only)
// ---------------------------------------------------------------------------

export async function toggleCredentialGrantAction(input: {
  credentialId: string;
  userId: string;
  granted: boolean;
  clientSlug?: string;
}): Promise<CredentialActionResult> {
  const parsed = z
    .object({
      credentialId: z.string().uuid(),
      userId: z.string().uuid(),
      granted: z.boolean(),
      clientSlug: z.string().optional(),
    })
    .safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };

  const { supabase, user, error: authError } = await requireOwner();
  if (authError || !user) return { error: authError };

  const { credentialId, userId, granted, clientSlug } = parsed.data;

  if (granted) {
    const { error } = await supabase
      .from("ops_credential_grants")
      .insert({ credential_id: credentialId, user_id: userId, granted_by: user.id });
    if (error) return { error: "Erro ao conceder o acesso." };
  } else {
    const { error } = await supabase
      .from("ops_credential_grants")
      .delete()
      .eq("credential_id", credentialId)
      .eq("user_id", userId);
    if (error) return { error: "Erro ao revogar o acesso." };
  }

  await supabase.from("ops_activity_log").insert({
    entity_type: "credential_grant",
    entity_id: credentialId,
    actor_id: user.id,
    action: granted ? "granted" : "revoked",
    payload: { user_id: userId },
  });

  revalidateCofreSurfaces([clientSlug]);
  return { credentialId };
}

/**
 * Liberar/revogar uma credencial no portal do cliente (ampliação do portal,
 * ops_0017). Caminho próprio de ops_credential_grants (que é por
 * user_id/colaborador): aqui o ator é o cliente via link mágico, chaveado
 * por client_id. Opt-in explícito, sempre por credencial: nunca herda de
 * outro grant nem liga sozinho.
 */
export async function togglePortalCredentialGrantAction(input: {
  credentialId: string;
  clientId: string;
  granted: boolean;
  clientSlug?: string;
}): Promise<CredentialActionResult> {
  const parsed = z
    .object({
      credentialId: z.string().uuid(),
      clientId: z.string().uuid(),
      granted: z.boolean(),
      clientSlug: z.string().optional(),
    })
    .safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };

  const { supabase, user, error: authError } = await requireOwner();
  if (authError || !user) return { error: authError };

  const { credentialId, clientId, granted, clientSlug } = parsed.data;

  if (granted) {
    const { error } = await supabase
      .from("ops_credential_portal_grants")
      .insert({ credential_id: credentialId, client_id: clientId, granted_by: user.id });
    if (error) return { error: "Erro ao liberar no portal." };
  } else {
    const { error } = await supabase
      .from("ops_credential_portal_grants")
      .delete()
      .eq("credential_id", credentialId)
      .eq("client_id", clientId);
    if (error) return { error: "Erro ao revogar do portal." };
  }

  await supabase.from("ops_activity_log").insert({
    entity_type: "credential_portal_grant",
    entity_id: credentialId,
    actor_id: user.id,
    action: granted ? "granted" : "revoked",
    payload: { client_id: clientId },
  });

  revalidateCofreSurfaces([clientSlug]);
  return { credentialId };
}

// ---------------------------------------------------------------------------
// Revelar / copiar (owner ou colaborador com grant, checado no banco)
//
// A coluna secret_ciphertext e bloqueada por privilegio de coluna do Postgres
// (ops_0011 REVOKE SELECT + GRANT SELECT só nas colunas nao sensiveis): nem o
// proprio owner consegue ler essa coluna via um `.select()` comum, mesmo que
// a RLS de linha permitisse. A unica porta de entrada e a funcao SECURITY
// DEFINER ops_reveal_ciphertext (ops_0012), que valida owner-ou-grant, grava
// a linha em ops_credential_access_log e só então devolve o ciphertext -
// tudo atomico, dentro da mesma transacao no banco. O Node so decifra o que
// a RPC devolve; nao ha necessidade de service role key aqui.
// ---------------------------------------------------------------------------

const revealSchema = z.object({
  credentialId: z.string().uuid(),
  kind: z.enum(["view", "copy"]),
});

export async function revealCredentialAction(input: {
  credentialId: string;
  kind: "view" | "copy";
}): Promise<RevealActionResult> {
  const parsed = revealSchema.safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };

  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) return { error: "Sessão expirada. Entre de novo." };

  const { data, error } = await supabase.rpc("ops_reveal_ciphertext", {
    p_credential_id: parsed.data.credentialId,
    p_kind: parsed.data.kind,
  });

  if (error || typeof data !== "string") {
    return { error: "Sem permissão para revelar esta credencial." };
  }

  try {
    const secret = decryptSecret(data);
    return { secret };
  } catch {
    return { error: "Erro ao descriptografar o segredo. Verifique a VAULT_MASTER_KEY." };
  }
}
