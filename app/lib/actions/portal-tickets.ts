"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { traduzErroChamado } from "@/lib/portal-tickets-meta";
import { enviaWhatsApp } from "@/lib/whatsapp";
import { enviaPushEquipe } from "@/lib/push";

/**
 * Server Actions do portal do cliente (aba de Chamados).
 *
 * ATENÇÃO ao mexer aqui: estas actions são PÚBLICAS, chamadas de uma página sem
 * sessão. Quem autentica é o token do portal, e quem valida o token é o banco,
 * dentro das RPCs SECURITY DEFINER (ops_portal_ticket_create / _reply), que
 * também aplicam teto e rate limit. Este arquivo nunca decide sozinho se o
 * token vale, só repassa: mesmo padrão do webhook de alertas e do Cofre, sem
 * service role key em lugar nenhum.
 */

export type PortalActionState = {
  error?: string;
  success?: string;
};

const tokenSchema = z.string().uuid();

// ---------------------------------------------------------------------------
// Aviso no WhatsApp (Evolution): lógica em lib/whatsapp.ts, compartilhada com
// o aviso de credencial revelada (lib/actions/portal-extras.ts).
// ---------------------------------------------------------------------------

async function avisaWhatsApp(clienteNome: string, titulo: string, quem: string | null) {
  const texto =
    `🎫 *Chamado novo* · ${clienteNome}\n\n` +
    `*${titulo}*\n` +
    (quem ? `\nAberto por: ${quem}` : "");
  await enviaWhatsApp(texto);
}

// ---------------------------------------------------------------------------
// Abrir chamado
// ---------------------------------------------------------------------------

const criarSchema = z.object({
  token: tokenSchema,
  title: z.string().trim().min(3, "Escreva um resumo do que está acontecendo.").max(160),
  description: z.string().trim().max(4000).optional(),
  openedBy: z.string().trim().max(120).optional(),
});

export async function abrirChamadoAction(
  _prevState: PortalActionState,
  formData: FormData
): Promise<PortalActionState> {
  const parsed = criarSchema.safeParse({
    token: formData.get("token"),
    title: formData.get("title"),
    description: formData.get("description") || undefined,
    openedBy: formData.get("openedBy") || undefined,
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Confira os dados e tente de novo." };
  }

  const { token, title, description, openedBy } = parsed.data;
  const supabase = await createClient();

  const { error } = await supabase.rpc("ops_portal_ticket_create", {
    p_token: token,
    p_title: title,
    p_description: description ?? null,
    p_opened_by: openedBy ?? null,
  });

  if (error) {
    return { error: traduzErroChamado(error.message) };
  }

  // Nome do cliente só para compor o aviso. Se falhar, o aviso vai sem ele.
  const { data: portal } = await supabase.rpc("ops_portal_tickets", { p_token: token });
  const clienteNome =
    (portal as { client_name?: string } | null)?.client_name ?? "Cliente";

  await avisaWhatsApp(clienteNome, title, openedBy ?? null);

  // Push pra equipe. Sem excludeUserId: quem abriu foi o cliente, não alguém
  // da equipe, então não existe "não avise quem fez" aqui.
  await enviaPushEquipe(
    {
      title: `Chamado novo · ${clienteNome}`,
      body: title,
      url: "/chamados",
    },
    { kind: "chamado_novo" }
  );

  revalidatePath(`/portal/${token}`);
  return { success: "Chamado aberto. Já vamos olhar." };
}

// ---------------------------------------------------------------------------
// Responder num chamado
// ---------------------------------------------------------------------------

const responderSchema = z.object({
  token: tokenSchema,
  ticketId: z.string().uuid(),
  body: z.string().trim().min(1, "Escreva a mensagem antes de enviar.").max(4000),
  authorName: z.string().trim().max(120).optional(),
});

export async function responderChamadoAction(
  _prevState: PortalActionState,
  formData: FormData
): Promise<PortalActionState> {
  const parsed = responderSchema.safeParse({
    token: formData.get("token"),
    ticketId: formData.get("ticketId"),
    body: formData.get("body"),
    authorName: formData.get("authorName") || undefined,
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Confira os dados e tente de novo." };
  }

  const { token, ticketId, body, authorName } = parsed.data;
  const supabase = await createClient();

  const { error } = await supabase.rpc("ops_portal_ticket_reply", {
    p_token: token,
    p_ticket_id: ticketId,
    p_body: body,
    p_author_name: authorName ?? null,
  });

  if (error) {
    return { error: traduzErroChamado(error.message) };
  }

  // Nome do cliente e título do chamado só pra compor o aviso. Se a leitura
  // falhar, o push vai com o texto genérico em vez de derrubar a resposta que
  // já foi gravada.
  const { data: portal } = await supabase.rpc("ops_portal_tickets", { p_token: token });
  const dados = portal as
    | { client_name?: string; tickets?: { id: string; title: string }[] }
    | null;
  const clienteNome = dados?.client_name ?? "Cliente";
  const titulo = dados?.tickets?.find((t) => t.id === ticketId)?.title ?? "Chamado";

  await enviaPushEquipe(
    {
      title: `Resposta de ${clienteNome}`,
      body: titulo,
      url: "/chamados",
      tag: `ticket-${ticketId}`,
    },
    { kind: "cliente_respondeu" }
  );

  revalidatePath(`/portal/${token}`);
  return { success: "Mensagem enviada." };
}

// ---------------------------------------------------------------------------
// Cancelar o próprio chamado (pedido 2c, rodada 9)
// ---------------------------------------------------------------------------

const cancelarSchema = z.object({
  token: tokenSchema,
  ticketId: z.string().uuid(),
});

/**
 * O cliente cancela um chamado que ele mesmo abriu (ex.: resolveu sozinho).
 * Nunca apaga - só muda o status, e a RPC (ops_portal_ticket_cancel) já
 * recusa cancelar algo resolvido ou já cancelado. Apagar continua sendo
 * ação exclusiva do owner, na tela interna.
 */
export async function cancelarChamadoAction(
  _prevState: PortalActionState,
  formData: FormData
): Promise<PortalActionState> {
  const parsed = cancelarSchema.safeParse({
    token: formData.get("token"),
    ticketId: formData.get("ticketId"),
  });

  if (!parsed.success) {
    return { error: "Confira os dados e tente de novo." };
  }

  const { token, ticketId } = parsed.data;
  const supabase = await createClient();

  const { error } = await supabase.rpc("ops_portal_ticket_cancel", {
    p_token: token,
    p_ticket_id: ticketId,
  });

  if (error) {
    return { error: traduzErroChamado(error.message) };
  }

  revalidatePath(`/portal/${token}`);
  return { success: "Chamado cancelado." };
}
