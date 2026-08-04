import type { SupabaseClient } from "@supabase/supabase-js";
import type { TicketInterno } from "@/components/chamados/chamados-view";
import {
  deriveClientHours,
  type ClientHours,
  type ClientHoursSummaryRow,
} from "@/lib/contracted-hours";
import type { HourCredit } from "@/lib/actions/hour-credits";

/**
 * Busca os chamados (lado da equipe), opcionalmente filtrados por cliente.
 * Extraído de app/(app)/chamados/page.tsx na ampliação do seletor de cliente
 * (2026-07-30), pra ser reusado por /chamados (visão geral, sem filtro) e
 * /clientes/[slug]/chamados (contexto de um cliente só).
 *
 * Filtro por allowlist simples (.eq em client_id, coluna direta em
 * ops_tickets): sem isso, nenhuma outra tela muda de comportamento.
 */
export async function fetchChamadosTickets(
  supabase: SupabaseClient,
  options: { clientId?: string } = {}
): Promise<TicketInterno[]> {
  let query = supabase
    .from("ops_tickets")
    .select("id, client_id, title, description, status, source, opened_by_name, created_at, discount_from_package")
    .order("created_at", { ascending: false });

  if (options.clientId) {
    query = query.eq("client_id", options.clientId);
  }

  const { data: tickets } = await query;

  const lista = tickets ?? [];
  const ids = lista.map((t) => t.id);
  const clientIds = [...new Set(lista.map((t) => t.client_id))];

  const [{ data: clients }, { data: mensagens }, { data: horas }] = await Promise.all([
    clientIds.length
      ? supabase.from("ops_clients").select("id, name").in("id", clientIds)
      : Promise.resolve({ data: [] as { id: string; name: string }[] }),
    ids.length
      ? supabase
          .from("ops_ticket_messages")
          .select("ticket_id, author_kind, author_name, body, created_at")
          .in("ticket_id", ids)
          .order("created_at", { ascending: true })
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    // Apontamentos completos (não só a soma): a tela agora edita e apaga hora
    // por linha, sem mandar ninguém pra tela de Horas. Traz também o que está
    // com ended_at nulo, que é o timer rodando naquele chamado.
    ids.length
      ? supabase
          .from("ops_time_entries")
          .select("id, ticket_id, user_id, description, started_at, ended_at, duration_ms")
          .in("ticket_id", ids)
          .order("started_at", { ascending: false })
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
  ]);

  const nomePorCliente = new Map((clients ?? []).map((c) => [c.id, c.name]));

  const msgsPorTicket = new Map<string, TicketInterno["mensagens"]>();
  for (const m of (mensagens ?? []) as Record<string, string>[]) {
    const lista = msgsPorTicket.get(m.ticket_id) ?? [];
    lista.push({
      autor: m.author_kind as "cliente" | "equipe",
      nome: m.author_name ?? null,
      texto: m.body,
      em: m.created_at,
    });
    msgsPorTicket.set(m.ticket_id, lista);
  }

  type LinhaHora = {
    id: string;
    ticket_id: string;
    user_id: string;
    description: string | null;
    started_at: string;
    ended_at: string | null;
    duration_ms: number | null;
  };
  const linhasHora = (horas ?? []) as LinhaHora[];

  // Nome de quem apontou. Só o nome, nunca o perfil inteiro: o objeto de
  // perfil carrega hourly_rate, que não pode viajar pro Client Component.
  const autoresHora = [...new Set(linhasHora.map((h) => h.user_id))];
  const { data: perfisHora } = autoresHora.length
    ? await supabase.from("ops_profiles").select("user_id, name").in("user_id", autoresHora)
    : { data: [] as { user_id: string; name: string }[] };
  const nomePorUsuario = new Map((perfisHora ?? []).map((p) => [p.user_id, p.name]));

  const msPorTicket = new Map<string, number>();
  const apontamentosPorTicket = new Map<string, TicketInterno["apontamentos"]>();
  const timerPorTicket = new Map<string, { entryId: string; startedAt: string; userId: string }>();

  for (const h of linhasHora) {
    if (h.ended_at === null) {
      // Timer em andamento: não entra no total (ainda não terminou) e vira o
      // estado "rodando" do chamado.
      timerPorTicket.set(h.ticket_id, {
        entryId: h.id,
        startedAt: h.started_at,
        userId: h.user_id,
      });
      continue;
    }
    msPorTicket.set(h.ticket_id, (msPorTicket.get(h.ticket_id) ?? 0) + (h.duration_ms ?? 0));
    const atuais = apontamentosPorTicket.get(h.ticket_id) ?? [];
    atuais.push({
      id: h.id,
      userId: h.user_id,
      userName: nomePorUsuario.get(h.user_id) ?? "Equipe",
      description: h.description,
      startedAt: h.started_at,
      durationMs: h.duration_ms ?? 0,
    });
    apontamentosPorTicket.set(h.ticket_id, atuais);
  }

  return lista.map((t) => ({
    id: t.id,
    client_id: t.client_id,
    clientName: nomePorCliente.get(t.client_id) ?? "Cliente",
    title: t.title,
    description: t.description,
    status: t.status,
    source: t.source,
    descontaDoPacote: t.discount_from_package ?? true,
    opened_by_name: t.opened_by_name,
    created_at: t.created_at,
    tempoMs: msPorTicket.get(t.id) ?? 0,
    apontamentos: apontamentosPorTicket.get(t.id) ?? [],
    timerAtivo: timerPorTicket.get(t.id) ?? null,
    mensagens: msgsPorTicket.get(t.id) ?? [],
  }));
}

/**
 * Horas do cliente pro painel do topo da tela de chamados: o resumo (mensal
 * contratada, consumo do mês e saldo de extras) e a lista de lançamentos de
 * extra.
 *
 * O resumo vem da função ops_client_hours_summary, a MESMA que o portal usa,
 * pra equipe e cliente nunca verem números diferentes. Ela é SECURITY INVOKER:
 * quem não pode ver valor financeiro recebe zeros pela própria RLS, sem
 * nenhuma checagem de papel aqui.
 */
export async function fetchClientHours(
  supabase: SupabaseClient,
  clientId: string
): Promise<{ hours: ClientHours; credits: HourCredit[] }> {
  const [{ data: resumo }, { data: creditos }] = await Promise.all([
    supabase.rpc("ops_client_hours_summary", { p_client_id: clientId }),
    supabase
      .from("ops_client_hour_credits")
      .select("id, hours, note, created_at, created_by")
      .eq("client_id", clientId)
      .order("created_at", { ascending: false }),
  ]);

  const lista = (creditos ?? []) as {
    id: string;
    hours: number | string;
    note: string | null;
    created_at: string;
    created_by: string | null;
  }[];

  // Nome de quem lançou, em query separada (ops_client_hour_credits.created_by
  // aponta pra ops_profiles, mas o app não usa embed do PostgREST em lugar
  // nenhum). Só o nome: nunca o perfil inteiro, que carregaria hourly_rate
  // pro Client Component.
  const autores = [...new Set(lista.map((c) => c.created_by).filter(Boolean))] as string[];
  const { data: perfis } = autores.length
    ? await supabase.from("ops_profiles").select("user_id, name").in("user_id", autores)
    : { data: [] as { user_id: string; name: string }[] };
  const nomePorUsuario = new Map((perfis ?? []).map((p) => [p.user_id, p.name]));

  return {
    hours: deriveClientHours(resumo as ClientHoursSummaryRow | null),
    credits: lista.map((c) => ({
      id: c.id,
      hours: typeof c.hours === "number" ? c.hours : Number(c.hours),
      note: c.note,
      createdAt: c.created_at,
      createdByName: c.created_by ? (nomePorUsuario.get(c.created_by) ?? null) : null,
    })),
  };
}
