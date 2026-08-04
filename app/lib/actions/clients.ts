"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getSessionProfile } from "@/lib/supabase/profile";
import { parseBRL } from "@/lib/format";
import { CLIENT_STATUS_VALUES } from "@/lib/clients-meta";
import { createBoardWithDefaults } from "@/lib/actions/boards";

export type ActionState = {
  error?: string;
  success?: string;
};

function slugify(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

const createClientSchema = z.object({
  name: z.string().trim().min(2, "O nome precisa ter pelo menos 2 caracteres."),
  status: z.enum(CLIENT_STATUS_VALUES),
});

export async function createClientAction(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const parsed = createClientSchema.safeParse({
    name: formData.get("name"),
    status: formData.get("status"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) return { error: "Sessão expirada. Entre de novo." };
  if (profile.role !== "owner") {
    return { error: "Apenas owners podem criar clientes." };
  }

  const { name, status } = parsed.data;

  // Slug kebab-case unico: base + sufixo numerico se ja existir.
  const base = slugify(name) || "cliente";
  const { data: existing, error: slugError } = await supabase
    .from("ops_clients")
    .select("slug")
    .like("slug", `${base}%`);

  if (slugError) return { error: "Erro ao verificar o slug do cliente." };

  const taken = new Set((existing ?? []).map((row) => row.slug));
  let slug = base;
  let suffix = 2;
  while (taken.has(slug)) {
    slug = `${base}-${suffix}`;
    suffix += 1;
  }

  const { data: client, error: clientError } = await supabase
    .from("ops_clients")
    .insert({ name, slug, status })
    .select("id, slug")
    .single();

  if (clientError || !client) {
    return { error: "Erro ao criar o cliente. Tente de novo." };
  }

  // Board do cliente + statuses padrao (funcao compartilhada com o modulo
  // Boards) + financeiro vazio + activity log.
  const boardResult = await createBoardWithDefaults(supabase, {
    name,
    type: "cliente",
    clientId: client.id,
  });
  if (boardResult.error || !boardResult.boardId) {
    return { error: boardResult.error ?? "Cliente criado, mas houve erro ao criar o board dele." };
  }

  const { error: finError } = await supabase
    .from("ops_client_financials")
    .insert({ client_id: client.id });
  if (finError) {
    return { error: "Cliente criado, mas houve erro no registro financeiro." };
  }

  await supabase.from("ops_activity_log").insert({
    entity_type: "client",
    entity_id: client.id,
    actor_id: user.id,
    action: "created",
    payload: { name, slug, status },
  });

  revalidatePath("/clientes");
  redirect(`/clientes/${client.slug}`);
}

const updateClientSchema = z.object({
  clientId: z.string().uuid(),
  slug: z.string().min(1),
  name: z.string().trim().min(2, "O nome precisa ter pelo menos 2 caracteres."),
  status: z.enum(CLIENT_STATUS_VALUES),
  cnpj: z.string().trim().max(30).optional(),
  cpf: z.string().trim().max(20).optional(),
  email: z
    .string()
    .trim()
    .email("E-mail inválido.")
    .optional()
    .or(z.literal("")),
  whatsapp: z.string().trim().max(30).optional(),
  endereco: z.string().trim().max(300).optional(),
  socio_admin: z.string().trim().max(120).optional(),
  produto: z.string().trim().max(200).optional(),
  tempo_implementacao: z.string().trim().max(120).optional(),
  start_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.")
    .optional()
    .or(z.literal("")),
});

export async function updateClientAction(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const raw: Record<string, unknown> = {};
  for (const key of Object.keys(updateClientSchema.shape)) {
    const value = formData.get(key);
    if (value !== null) raw[key] = value;
  }

  const parsed = updateClientSchema.safeParse(raw);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) return { error: "Sessão expirada. Entre de novo." };
  if (profile.role !== "owner") {
    return { error: "Apenas owners podem editar os dados do cliente." };
  }

  const { clientId, slug, ...fields } = parsed.data;

  const { error } = await supabase
    .from("ops_clients")
    .update({
      name: fields.name,
      status: fields.status,
      cnpj: fields.cnpj || null,
      cpf: fields.cpf || null,
      email: fields.email || null,
      whatsapp: fields.whatsapp || null,
      endereco: fields.endereco || null,
      socio_admin: fields.socio_admin || null,
      produto: fields.produto || null,
      tempo_implementacao: fields.tempo_implementacao || null,
      start_date: fields.start_date || null,
    })
    .eq("id", clientId);

  if (error) return { error: "Erro ao salvar os dados do cliente." };

  await supabase.from("ops_activity_log").insert({
    entity_type: "client",
    entity_id: clientId,
    actor_id: user.id,
    action: "updated",
    payload: { slug },
  });

  revalidatePath("/clientes");
  revalidatePath(`/clientes/${slug}`);
  return { success: "Dados do cliente salvos." };
}

const updateFinancialsSchema = z.object({
  clientId: z.string().uuid(),
  slug: z.string().min(1),
  valor_contrato: z.string().optional(),
  recorrencia_mensal: z.string().optional(),
  horas_contratadas_mes: z.string().optional(),
  custo_mensal: z.string().optional(),
  notas: z.string().trim().max(2000).optional(),
});

export async function updateFinancialsAction(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const parsed = updateFinancialsSchema.safeParse({
    clientId: formData.get("clientId"),
    slug: formData.get("slug"),
    valor_contrato: formData.get("valor_contrato") ?? undefined,
    recorrencia_mensal: formData.get("recorrencia_mensal") ?? undefined,
    horas_contratadas_mes: formData.get("horas_contratadas_mes") ?? undefined,
    custo_mensal: formData.get("custo_mensal") ?? undefined,
    notas: formData.get("notas") ?? undefined,
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) return { error: "Sessão expirada. Entre de novo." };
  if (profile.role !== "owner") {
    return { error: "Apenas owners podem editar o financeiro." };
  }

  const {
    clientId,
    slug,
    valor_contrato,
    recorrencia_mensal,
    horas_contratadas_mes,
    custo_mensal,
    notas,
  } = parsed.data;

  const valorParsed =
    valor_contrato && valor_contrato.trim() !== "" ? parseBRL(valor_contrato) : null;
  const recorrenciaParsed =
    recorrencia_mensal && recorrencia_mensal.trim() !== ""
      ? parseBRL(recorrencia_mensal)
      : null;
  const horasContratadasParsed =
    horas_contratadas_mes && horas_contratadas_mes.trim() !== ""
      ? parseBRL(horas_contratadas_mes)
      : null;
  const custoParsed =
    custo_mensal && custo_mensal.trim() !== "" ? parseBRL(custo_mensal) : null;

  if (valor_contrato && valor_contrato.trim() !== "" && valorParsed === null) {
    return { error: "Valor de contrato inválido. Use o formato 1.500,00." };
  }
  if (
    recorrencia_mensal &&
    recorrencia_mensal.trim() !== "" &&
    recorrenciaParsed === null
  ) {
    return { error: "Recorrência mensal inválida. Use o formato 1.500,00." };
  }
  if (
    horas_contratadas_mes &&
    horas_contratadas_mes.trim() !== "" &&
    horasContratadasParsed === null
  ) {
    return { error: "Horas contratadas inválidas. Use o formato 20 ou 20,5." };
  }
  if (custo_mensal && custo_mensal.trim() !== "" && custoParsed === null) {
    return { error: "Custo mensal inválido. Use o formato 500,00." };
  }

  const { error } = await supabase
    .from("ops_client_financials")
    .update({
      valor_contrato: valorParsed,
      recorrencia_mensal: recorrenciaParsed,
      horas_contratadas_mes: horasContratadasParsed,
      custo_mensal: custoParsed,
      notas: notas || null,
    })
    .eq("client_id", clientId);

  if (error) return { error: "Erro ao salvar o financeiro." };

  await supabase.from("ops_activity_log").insert({
    entity_type: "client_financials",
    entity_id: clientId,
    actor_id: user.id,
    action: "updated",
    payload: { slug },
  });

  revalidatePath(`/clientes/${slug}`);
  return { success: "Financeiro salvo." };
}

// ---------------------------------------------------------------------------
// Ativo / inativo (pedido novo, rodada 9)
// ---------------------------------------------------------------------------

export type ClientDeactivationImpact = {
  openTicketsCount: number;
  hasRunningTimer: boolean;
};

const clientIdSchema = z.string().uuid();

/** Só leitura: impacto de desativar, mostrado na confirmação antes de decidir. */
export async function getClientDeactivationImpactAction(
  clientId: string
): Promise<{ error?: string; impact?: ClientDeactivationImpact }> {
  const parsed = clientIdSchema.safeParse(clientId);
  if (!parsed.success) return { error: "Cliente inválido." };

  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) return { error: "Sessão expirada. Entre de novo." };
  if (profile.role !== "owner") return { error: "Apenas owners podem desativar clientes." };

  const { count: openTicketsCount } = await supabase
    .from("ops_tickets")
    .select("id", { count: "exact", head: true })
    .eq("client_id", parsed.data)
    .not("status", "in", "(resolvido,cancelado)");

  const { data: board } = await supabase
    .from("ops_boards")
    .select("id")
    .eq("client_id", parsed.data)
    .eq("type", "cliente")
    .maybeSingle();

  let hasRunningTimer = false;
  if (board) {
    const { data: tasks } = await supabase
      .from("ops_tasks")
      .select("id")
      .eq("board_id", board.id);
    const taskIds = (tasks ?? []).map((t) => t.id);
    if (taskIds.length) {
      const { count } = await supabase
        .from("ops_time_entries")
        .select("id", { count: "exact", head: true })
        .in("task_id", taskIds)
        .is("ended_at", null);
      hasRunningTimer = (count ?? 0) > 0;
    }
  }
  // Timer também pode estar rodando num chamado do cliente, não só numa
  // tarefa. Mesmo padrão de dois passos (busca ids, depois filtra) usado em
  // lib/reports/time-report.ts, em vez de embed filter do PostgREST.
  if (!hasRunningTimer) {
    const { data: clientTickets } = await supabase
      .from("ops_tickets")
      .select("id")
      .eq("client_id", parsed.data);
    const ticketIds = (clientTickets ?? []).map((t) => t.id);
    if (ticketIds.length) {
      const { count } = await supabase
        .from("ops_time_entries")
        .select("id", { count: "exact", head: true })
        .in("ticket_id", ticketIds)
        .is("ended_at", null);
      hasRunningTimer = (count ?? 0) > 0;
    }
  }

  return { impact: { openTicketsCount: openTicketsCount ?? 0, hasRunningTimer } };
}

/**
 * Ativa/desativa o cliente. NUNCA apaga nada: tarefas, horas, chamados e
 * financeiro continuam intactos, é só visibilidade. Desativar tira o
 * cliente do seletor de contexto da sidebar (filtro em app/(app)/layout.tsx)
 * e desliga o portal dele junto (decisão consciente: um ex-cliente abrindo
 * chamado por um link antigo é vazamento silencioso, do tipo que não gera
 * erro e ninguém percebe). Reativar devolve os dois: volta pro seletor,
 * portal liga de novo.
 */
export async function setClientActiveAction(
  clientId: string,
  active: boolean
): Promise<ActionState> {
  const parsedId = clientIdSchema.safeParse(clientId);
  if (!parsedId.success) return { error: "Cliente inválido." };

  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) return { error: "Sessão expirada. Entre de novo." };
  if (profile.role !== "owner") {
    return { error: "Apenas owners podem desativar clientes." };
  }

  const { data: client } = await supabase
    .from("ops_clients")
    .select("id, name, slug")
    .eq("id", parsedId.data)
    .maybeSingle<{ id: string; name: string; slug: string }>();

  if (!client) return { error: "Cliente não encontrado." };

  const { error } = await supabase
    .from("ops_clients")
    .update({ active })
    .eq("id", parsedId.data);

  if (error) return { error: "Erro ao atualizar o cliente." };

  // Portal segue o mesmo estado do cliente (ver doc acima).
  await supabase
    .from("ops_portal_tokens")
    .update({ enabled: active })
    .eq("client_id", parsedId.data);

  await supabase.from("ops_activity_log").insert({
    entity_type: "client",
    entity_id: parsedId.data,
    actor_id: user.id,
    action: active ? "reactivated" : "deactivated",
    payload: { name: client.name },
  });

  revalidatePath("/clientes");
  revalidatePath(`/clientes/${client.slug}`);
  return {
    success: active
      ? `${client.name} reativado. Volta a aparecer no seletor e o portal liga de novo.`
      : `${client.name} desativado. Some do seletor e o portal fica desligado. Nada foi apagado.`,
  };
}
