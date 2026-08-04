"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { traduzErroCredencialPortal } from "@/lib/portal-tickets-meta";
import { enviaWhatsApp } from "@/lib/whatsapp";
import { decryptSecret } from "@/lib/vault/crypto";

/**
 * Server Actions do portal do cliente para os blocos de documentos e
 * credenciais liberadas. Mesma regra de lib/actions/portal-tickets.ts: são
 * actions PÚBLICAS, sem sessão. Quem autentica é o token do portal, validado
 * dentro das RPCs SECURITY DEFINER. Este arquivo nunca decide sozinho o que
 * pode ser revelado.
 *
 * Credencial é revelada UMA POR VEZ, sob clique explícito (nunca lista
 * aberta), e cada revelação: (1) já foi logada dentro da própria RPC antes de
 * devolver o ciphertext, (2) dispara aviso no WhatsApp pra equipe aqui embaixo.
 * O aviso roda depois da revelação já ter acontecido, de propósito: se a
 * Evolution cair, quem revelou já recebeu a credencial (é o dono da conta),
 * o aviso é auditoria, não trava de acesso.
 */

const tokenSchema = z.string().uuid();

// ---------------------------------------------------------------------------
// Revelar credencial liberada
// ---------------------------------------------------------------------------

export type RevelarCredencialResult = {
  error?: string;
  credencial?: {
    ferramenta: string;
    rotulo: string | null;
    usuario: string | null;
    segredo: string;
  };
};

const revelarSchema = z.object({
  token: tokenSchema,
  credentialId: z.string().uuid(),
});

export async function revelarCredencialPortalAction(input: {
  token: string;
  credentialId: string;
}): Promise<RevelarCredencialResult> {
  const parsed = revelarSchema.safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };

  const { token, credentialId } = parsed.data;
  const supabase = await createClient();

  const { data, error } = await supabase.rpc("ops_portal_credential_reveal", {
    p_token: token,
    p_credential_id: credentialId,
  });

  if (error) {
    return { error: traduzErroCredencialPortal(error.message) };
  }

  const payload = data as {
    ciphertext: string;
    tool_name: string;
    label: string | null;
    username: string | null;
  } | null;

  if (!payload) return { error: "Credencial não encontrada." };

  let segredo: string;
  try {
    segredo = decryptSecret(payload.ciphertext);
  } catch {
    return { error: "Erro ao decifrar a credencial." };
  }

  await enviaWhatsApp(
    `🔑 *Credencial revelada no portal*\n\n` +
      `${payload.tool_name}${payload.label ? ` (${payload.label})` : ""}\n` +
      `Alguém com o link do portal acabou de ver esta credencial.`
  );

  return {
    credencial: {
      ferramenta: payload.tool_name,
      rotulo: payload.label,
      usuario: payload.username,
      segredo,
    },
  };
}

// ---------------------------------------------------------------------------
// Assinar URL de documento liberado
// ---------------------------------------------------------------------------

const ATTACHMENTS_BUCKET = "ops-attachments";

export type PortalDocumentUrlResult = {
  error?: string;
  url?: string;
};

const documentoSchema = z.object({
  caminho: z.string().min(1),
  nome: z.string().min(1),
});

/**
 * Assina a URL do documento diretamente pelo storage, sem passar por
 * service role: quem barra é a policy de storage.objects (bucket
 * ops-attachments, só objetos com visible_to_client = true), a mesma trava
 * dupla descrita na migration ops_0017. O caminho só chega até aqui porque
 * veio da RPC ops_portal_tickets, que já filtra por cliente.
 */
export async function getPortalDocumentUrlAction(
  input: { caminho: string; nome: string }
): Promise<PortalDocumentUrlResult> {
  const parsed = documentoSchema.safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };

  const supabase = await createClient();
  const { data, error } = await supabase.storage
    .from(ATTACHMENTS_BUCKET)
    .createSignedUrl(parsed.data.caminho, 120, { download: parsed.data.nome });

  if (error || !data?.signedUrl) return { error: "Erro ao gerar o link do documento." };
  return { url: data.signedUrl };
}
