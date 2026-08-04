"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSessionProfile } from "@/lib/supabase/profile";

/**
 * Crédito de horas EXTRAS (avulsas) de um cliente.
 *
 * Isto NÃO é apontamento de hora: aqui se AUMENTA o saldo do cliente (venda ou
 * cortesia), enquanto apontar tempo CONSOME o saldo. Um soma, o outro subtrai,
 * e os dois moram na mesma tela de propósito, pra não precisar ir no financeiro
 * pra cada hora vendida.
 *
 * Owner e só owner, checado aqui além da RLS de ops_client_hour_credits:
 * conceder hora é ato comercial, e colaborador nunca pode criar saldo.
 */

export type HourCreditResult = { error?: string; success?: string };

export type HourCredit = {
  id: string;
  hours: number;
  note: string | null;
  createdAt: string;
  createdByName: string | null;
};

async function requireOwner() {
  const session = await getSessionProfile();
  if (!session.user || !session.profile) {
    return { ...session, error: "Sessão expirada. Entre de novo." };
  }
  if (session.profile.role !== "owner") {
    return { ...session, error: "Apenas owners lançam horas extras." };
  }
  return { ...session, error: undefined };
}

function revalidarHoras(clientSlug?: string | null) {
  revalidatePath("/chamados");
  if (clientSlug) {
    revalidatePath(`/clientes/${clientSlug}/chamados`);
    revalidatePath(`/clientes/${clientSlug}`);
  }
}

const creditarSchema = z.object({
  clientId: z.string().uuid("Selecione um cliente."),
  clientSlug: z.string().min(1).optional(),
  // Em horas, aceita fração (0.5 = meia hora). Teto alto só pra barrar erro
  // de digitação do tipo "500" no lugar de "5".
  hours: z.coerce
    .number()
    .positive("Informe um número de horas maior que zero.")
    .max(1000, "Confira o número: parece alto demais."),
  note: z.string().trim().max(500).optional(),
});

export async function creditarHorasAction(input: {
  clientId: string;
  clientSlug?: string;
  hours: number;
  note?: string;
}): Promise<HourCreditResult> {
  const parsed = creditarSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const { supabase, user, error: authError } = await requireOwner();
  if (authError || !user) return { error: authError };

  const { error } = await supabase.from("ops_client_hour_credits").insert({
    client_id: parsed.data.clientId,
    hours: parsed.data.hours,
    note: parsed.data.note || null,
    created_by: user.id,
  });

  if (error) return { error: "Erro ao lançar as horas." };

  await supabase.from("ops_activity_log").insert({
    entity_type: "client",
    entity_id: parsed.data.clientId,
    actor_id: user.id,
    action: "hour_credit_added",
    payload: { hours: parsed.data.hours, note: parsed.data.note ?? null },
  });

  revalidarHoras(parsed.data.clientSlug);
  return { success: "Horas lançadas." };
}

/**
 * Remove um crédito lançado por engano. Apagar é o estorno: some do saldo na
 * hora e fica registrado no log de atividade.
 */
export async function removerCreditoHorasAction(input: {
  creditId: string;
  clientSlug?: string;
}): Promise<HourCreditResult> {
  const parsed = z
    .object({ creditId: z.string().uuid(), clientSlug: z.string().min(1).optional() })
    .safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };

  const { supabase, user, error: authError } = await requireOwner();
  if (authError || !user) return { error: authError };

  const { data: removido, error } = await supabase
    .from("ops_client_hour_credits")
    .delete()
    .eq("id", parsed.data.creditId)
    .select("id, client_id, hours")
    .maybeSingle<{ id: string; client_id: string; hours: number }>();

  if (error) return { error: "Erro ao remover o lançamento." };
  if (!removido) return { error: "Lançamento não encontrado." };

  await supabase.from("ops_activity_log").insert({
    entity_type: "client",
    entity_id: removido.client_id,
    actor_id: user.id,
    action: "hour_credit_removed",
    payload: { hours: removido.hours },
  });

  revalidarHoras(parsed.data.clientSlug);
  return { success: "Lançamento removido." };
}
