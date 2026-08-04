"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSessionProfile } from "@/lib/supabase/profile";
import { enviaPushCliente, enviaPushEquipe } from "@/lib/push";
import { TICKET_STATUS_META } from "@/lib/portal-tickets-meta";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Ações internas dos Chamados (lado da equipe).
 *
 * Owner-only, reforçado aqui além da RLS de ops_tickets, no mesmo padrão do
 * resto do app. O lado do cliente vive em lib/actions/portal-tickets.ts e não
 * compartilha nada com este arquivo de propósito: lá a autenticação é o token
 * do portal, aqui é a sessão.
 */

export type TicketActionState = {
  error?: string;
  success?: string;
};

const STATUS = [
  "aberto",
  "em_andamento",
  "aguardando_cliente",
  "resolvido",
  "cancelado",
] as const;

async function requireOwner() {
  const session = await getSessionProfile();
  if (!session.user || !session.profile) {
    return { ...session, error: "Sessão expirada. Entre de novo." };
  }
  if (session.profile.role !== "owner") {
    return { ...session, error: "Apenas owners gerenciam chamados." };
  }
  return { ...session, error: undefined };
}

/**
 * Dados mínimos pra montar um push pro CLIENTE a partir de um chamado:
 * de quem é, como se chama e por qual link ele acompanha.
 *
 * O link é o portal do próprio cliente, senão a notificação abriria a tela de
 * login do time no celular dele. Se o cliente não tiver token habilitado, não
 * há push (a RPC de destinatários também recusaria).
 */
async function contextoDoChamado(supabase: SupabaseClient, ticketId: string) {
  const { data: ticket } = await supabase
    .from("ops_tickets")
    .select("id, title, client_id")
    .eq("id", ticketId)
    .maybeSingle<{ id: string; title: string; client_id: string }>();

  if (!ticket) return null;

  const { data: portalToken } = await supabase
    .from("ops_portal_tokens")
    .select("token")
    .eq("client_id", ticket.client_id)
    .eq("enabled", true)
    .limit(1)
    .maybeSingle<{ token: string }>();

  if (!portalToken) return null;
  return { ...ticket, url: `/portal/${portalToken.token}` };
}

/**
 * Abre um chamado pelo lado da equipe, não do cliente pelo
 * portal. `source: "interno"` (enum já aceitava, item 3 da rodada 9) e
 * `opened_by_name` grava o nome de quem abriu, pra nunca parecer que foi o
 * cliente que escreveu. client_id continua obrigatório (schema não mudou):
 * na visão geral o formulário pede qual cliente, na visão escopada o
 * cliente já vem fixo do contexto da URL.
 */
export async function criarChamadoInternoAction(
  _prev: TicketActionState,
  formData: FormData
): Promise<TicketActionState> {
  const parsed = z
    .object({
      clientId: z.string().uuid("Selecione um cliente."),
      title: z.string().trim().min(1, "Título obrigatório.").max(200),
      description: z.string().trim().max(4000).optional(),
      // Checkbox marcado = cortesia. Ausente = desconta, que é o padrão.
      naoDescontar: z.boolean().default(false),
    })
    .safeParse({
      clientId: formData.get("clientId"),
      title: formData.get("title"),
      description: formData.get("description") || undefined,
      naoDescontar: formData.get("naoDescontar") === "1",
    });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const { supabase, user, profile, error: authError } = await requireOwner();
  if (authError || !user || !profile) return { error: authError };

  const { error } = await supabase.from("ops_tickets").insert({
    client_id: parsed.data.clientId,
    title: parsed.data.title,
    description: parsed.data.description ?? null,
    source: "interno",
    opened_by_name: profile.name,
    created_by: user.id,
    // Padrão é descontar (ops_0025). A marcação só existe pra abrir exceção.
    discount_from_package: !parsed.data.naoDescontar,
  });

  if (error) return { error: "Erro ao abrir o chamado." };

  // Avisa o RESTO da equipe, nunca quem acabou de abrir: ninguém recebe push
  // da própria ação.
  await enviaPushEquipe(
    {
      title: "Chamado interno aberto",
      body: `${parsed.data.title} · por ${profile.name}`,
      url: "/chamados",
    },
    { excludeUserId: user.id, kind: "chamado_novo" }
  );

  revalidatePath("/chamados");
  revalidatePath("/clientes/[slug]/chamados", "page");
  return { success: "Chamado interno aberto." };
}

/** Responde ao cliente dentro do chamado. */
export async function responderTicketAction(
  _prev: TicketActionState,
  formData: FormData
): Promise<TicketActionState> {
  const parsed = z
    .object({
      ticketId: z.string().uuid(),
      body: z.string().trim().min(1, "Escreva a resposta.").max(4000),
    })
    .safeParse({ ticketId: formData.get("ticketId"), body: formData.get("body") });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const { supabase, user, profile, error: authError } = await requireOwner();
  if (authError || !user || !profile) return { error: authError };

  const { error } = await supabase.from("ops_ticket_messages").insert({
    ticket_id: parsed.data.ticketId,
    author_kind: "equipe",
    author_id: user.id,
    author_name: profile.name,
    body: parsed.data.body,
  });

  if (error) return { error: "Erro ao enviar a resposta." };

  // Respondeu: a bola passa pro cliente.
  await supabase
    .from("ops_tickets")
    .update({ status: "aguardando_cliente" })
    .eq("id", parsed.data.ticketId)
    .eq("status", "aberto");

  // Push pro cliente. O corpo da resposta NÃO vai na notificação de propósito:
  // notificação aparece na tela bloqueada, e o conteúdo do atendimento fica
  // dentro do portal.
  const contexto = await contextoDoChamado(supabase, parsed.data.ticketId);
  if (contexto) {
    await enviaPushCliente(
      contexto.client_id,
      {
        title: "Respondemos seu chamado",
        body: contexto.title,
        url: contexto.url,
        tag: `ticket-${contexto.id}`,
      },
      "chamado_andamento"
    );
  }

  revalidatePath("/chamados");
  return { success: "Resposta enviada." };
}

/** Muda o status do chamado. Resolver carimba resolved_at/resolved_by. */
export async function mudarStatusTicketAction(input: {
  ticketId: string;
  status: string;
}): Promise<TicketActionState> {
  const parsed = z
    .object({ ticketId: z.string().uuid(), status: z.enum(STATUS) })
    .safeParse(input);
  if (!parsed.success) return { error: "Status inválido." };

  const { supabase, user, error: authError } = await requireOwner();
  if (authError || !user) return { error: authError };

  const resolvido = parsed.data.status === "resolvido";
  const { error } = await supabase
    .from("ops_tickets")
    .update({
      status: parsed.data.status,
      resolved_at: resolvido ? new Date().toISOString() : null,
      resolved_by: resolvido ? user.id : null,
    })
    .eq("id", parsed.data.ticketId);

  if (error) return { error: "Erro ao mudar o status." };

  await supabase.from("ops_activity_log").insert({
    entity_type: "ticket",
    entity_id: parsed.data.ticketId,
    actor_id: user.id,
    action: "status_changed",
    payload: { status: parsed.data.status },
  });

  // Push pro cliente, com o rótulo que ELE lê no portal (TICKET_STATUS_META),
  // não o nome interno da coluna. "cancelado" não vira push: quando o cliente
  // cancela, ele já sabe; quando a equipe cancela, o assunto merece conversa,
  // não notificação seca.
  if (parsed.data.status !== "cancelado") {
    const contexto = await contextoDoChamado(supabase, parsed.data.ticketId);
    if (contexto) {
      const rotulo = TICKET_STATUS_META[parsed.data.status].label;
      await enviaPushCliente(
        contexto.client_id,
        {
          title: resolvido ? "Chamado resolvido" : "Seu chamado foi atualizado",
          body: resolvido ? contexto.title : `${contexto.title} · ${rotulo}`,
          url: contexto.url,
          tag: `ticket-${contexto.id}`,
        },
        "chamado_andamento"
      );
    }
  }

  revalidatePath("/chamados");
  revalidatePath("/clientes/[slug]/chamados", "page");
  return { success: "Status atualizado." };
}

/**
 * Aponta tempo gasto no chamado. É isto que vira o "resolvido em 1h20" que o
 * cliente vê, então grava em ops_time_entries (a mesma tabela das horas), com
 * ticket_id em vez de task_id.
 */
export async function apontarTempoTicketAction(
  _prev: TicketActionState,
  formData: FormData
): Promise<TicketActionState> {
  const parsed = z
    .object({
      ticketId: z.string().uuid(),
      minutos: z.coerce.number().int().min(1, "Informe os minutos.").max(24 * 60),
      descricao: z.string().trim().max(500).optional(),
    })
    .safeParse({
      ticketId: formData.get("ticketId"),
      minutos: formData.get("minutos"),
      descricao: formData.get("descricao") || undefined,
    });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const { supabase, user, error: authError } = await requireOwner();
  if (authError || !user) return { error: authError };

  const fim = new Date();
  const inicio = new Date(fim.getTime() - parsed.data.minutos * 60_000);

  const { error } = await supabase.from("ops_time_entries").insert({
    ticket_id: parsed.data.ticketId,
    task_id: null,
    user_id: user.id,
    description: parsed.data.descricao ?? null,
    started_at: inicio.toISOString(),
    ended_at: fim.toISOString(),
    billable: true,
  });

  if (error) return { error: "Erro ao apontar o tempo." };

  revalidatePath("/chamados");
  return { success: "Tempo apontado." };
}

// ---------------------------------------------------------------------------
// Apagar chamado (pedido 2b, rodada 9)
// ---------------------------------------------------------------------------

export type TicketRemovalImpact = {
  timeEntriesCount: number;
  totalDurationMs: number;
  messagesCount: number;
};

const ticketIdSchema = z.string().uuid();

/** Só leitura: impacto de apagar, pra decidir e mostrar antes de confirmar. */
export async function getTicketRemovalImpactAction(
  ticketId: string
): Promise<{ error?: string; impact?: TicketRemovalImpact }> {
  const parsed = ticketIdSchema.safeParse(ticketId);
  if (!parsed.success) return { error: "Chamado inválido." };

  const { supabase, error: authError } = await requireOwner();
  if (authError) return { error: authError };

  const [{ data: entries }, { count: messagesCount }] = await Promise.all([
    supabase.from("ops_time_entries").select("duration_ms").eq("ticket_id", parsed.data),
    supabase
      .from("ops_ticket_messages")
      .select("id", { count: "exact", head: true })
      .eq("ticket_id", parsed.data),
  ]);

  const totalDurationMs = (entries ?? []).reduce((sum, e) => sum + (e.duration_ms ?? 0), 0);

  return {
    impact: {
      timeEntriesCount: entries?.length ?? 0,
      totalDurationMs,
      messagesCount: messagesCount ?? 0,
    },
  };
}

/**
 * Apaga um chamado de vez - serve pra engano e duplicado. NUNCA apaga hora
 * lançada em silêncio: se existe qualquer ops_time_entries apontado neste
 * chamado, bloqueia e explica (a FK é ON DELETE SET NULL, então o
 * apontamento sobreviveria órfão e sumiria dos relatórios do cliente sem
 * ninguém perceber - pior que preservar visivelmente). Mensagens (thread)
 * não são base de cobrança e são apagadas junto via ON DELETE CASCADE.
 */
export async function apagarChamadoAction(ticketId: string): Promise<TicketActionState> {
  const parsed = ticketIdSchema.safeParse(ticketId);
  if (!parsed.success) return { error: "Chamado inválido." };

  const { supabase, user, error: authError } = await requireOwner();
  if (authError || !user) return { error: authError };

  const { data: ticket } = await supabase
    .from("ops_tickets")
    .select("id, title, client_id")
    .eq("id", parsed.data)
    .maybeSingle<{ id: string; title: string; client_id: string }>();

  if (!ticket) return { error: "Chamado não encontrado." };

  const { count: timeEntriesCount } = await supabase
    .from("ops_time_entries")
    .select("id", { count: "exact", head: true })
    .eq("ticket_id", parsed.data);

  if ((timeEntriesCount ?? 0) > 0) {
    return {
      error:
        "Este chamado tem tempo apontado, que é base de cobrança. Cancele em vez de apagar.",
    };
  }

  const { error } = await supabase.from("ops_tickets").delete().eq("id", parsed.data);
  if (error) return { error: "Erro ao apagar o chamado." };

  await supabase.from("ops_activity_log").insert({
    entity_type: "ticket",
    entity_id: parsed.data,
    actor_id: user.id,
    action: "deleted",
    payload: { title: ticket.title },
  });

  revalidatePath("/chamados");
  revalidatePath("/clientes/[slug]/chamados", "page");
  return { success: "Chamado apagado." };
}

// ---------------------------------------------------------------------------
// Cortesia: ligar e desligar o desconto depois que o chamado já existe
// ---------------------------------------------------------------------------

/**
 * Alterna se o tempo deste chamado consome o pacote de horas do cliente.
 *
 * Existe porque a decisão nem sempre é tomada na abertura: você resolve
 * algo, vê que levou mais tempo do que devia e decide não cobrar daquele
 * cliente. Owner-only, e o efeito é imediato no saldo das três telas, porque
 * todas leem a mesma função do banco.
 */
export async function alternarDescontoTicketAction(input: {
  ticketId: string;
  desconta: boolean;
}): Promise<TicketActionState> {
  const parsed = z
    .object({ ticketId: z.string().uuid(), desconta: z.boolean() })
    .safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };

  const { supabase, user, error: authError } = await requireOwner();
  if (authError || !user) return { error: authError };

  const { error } = await supabase
    .from("ops_tickets")
    .update({ discount_from_package: parsed.data.desconta })
    .eq("id", parsed.data.ticketId);

  if (error) return { error: "Erro ao mudar o desconto." };

  await supabase.from("ops_activity_log").insert({
    entity_type: "ticket",
    entity_id: parsed.data.ticketId,
    actor_id: user.id,
    action: parsed.data.desconta ? "package_discount_on" : "package_discount_off",
    payload: {},
  });

  revalidatePath("/chamados");
  revalidatePath("/clientes/[slug]/chamados", "page");
  revalidatePath("/clientes/[slug]", "page");
  return {
    success: parsed.data.desconta
      ? "Este chamado voltou a descontar do pacote."
      : "Este chamado não desconta mais do pacote.",
  };
}
