import type { SupabaseClient } from "@supabase/supabase-js";
import { activityVerb, type ActivityLogRow, type ActivityEntryView } from "@/lib/dashboard-meta";

/**
 * Busca e monta as linhas do ops_activity_log com nome de quem agiu e nome da
 * entidade afetada (quando resolvivel). Owner-only por construcao: RLS de
 * ops_activity_log so devolve linhas pra quem tem role owner.
 *
 * Segue o padrao do resto do app: query flat + join manual em JS. Reusada
 * pelo Dashboard (ultimas 10) e pelo Admin (janela maior com filtros no
 * cliente).
 */
export async function fetchActivityLog(
  supabase: SupabaseClient,
  options: { limit?: number } = {}
): Promise<ActivityEntryView[]> {
  const { data: logRows } = await supabase
    .from("ops_activity_log")
    .select("id, entity_type, entity_id, actor_id, action, payload, at")
    .order("at", { ascending: false })
    .limit(options.limit ?? 10)
    .returns<ActivityLogRow[]>();

  const safeLog = logRows ?? [];
  if (safeLog.length === 0) return [];

  const actorIds = [
    ...new Set(safeLog.map((l) => l.actor_id).filter((v): v is string => Boolean(v))),
  ];
  const { data: actors } = actorIds.length
    ? await supabase.from("ops_profiles").select("user_id, name").in("user_id", actorIds)
    : { data: [] as { user_id: string; name: string }[] };
  const actorNameById = new Map((actors ?? []).map((a) => [a.user_id, a.name]));

  const idsOf = (entityType: string) => [
    ...new Set(
      safeLog
        .filter((l) => l.entity_type === entityType)
        .map((l) => l.entity_id)
        .filter((v): v is string => Boolean(v))
    ),
  ];

  const clientEntityIds = [...idsOf("client"), ...idsOf("client_financials")];
  const taskEntityIds = idsOf("task");
  const boardEntityIds = idsOf("board");

  const [{ data: clientsForLog }, { data: tasksForLog }, { data: boardsForLog }] =
    await Promise.all([
      clientEntityIds.length
        ? supabase.from("ops_clients").select("id, name").in("id", clientEntityIds)
        : Promise.resolve({ data: [] as { id: string; name: string }[] }),
      taskEntityIds.length
        ? supabase.from("ops_tasks").select("id, title").in("id", taskEntityIds)
        : Promise.resolve({ data: [] as { id: string; title: string }[] }),
      boardEntityIds.length
        ? supabase.from("ops_boards").select("id, name").in("id", boardEntityIds)
        : Promise.resolve({ data: [] as { id: string; name: string }[] }),
    ]);

  const clientNameById = new Map((clientsForLog ?? []).map((c) => [c.id, c.name]));
  const taskTitleById = new Map((tasksForLog ?? []).map((t) => [t.id, t.title]));
  const boardNameById = new Map((boardsForLog ?? []).map((b) => [b.id, b.name]));

  return safeLog.map((entry) => {
    let entityName: string | null = null;
    if (entry.entity_type === "client" || entry.entity_type === "client_financials") {
      entityName = entry.entity_id ? clientNameById.get(entry.entity_id) ?? null : null;
    } else if (entry.entity_type === "task") {
      entityName =
        (entry.payload?.title as string | undefined) ??
        (entry.entity_id ? taskTitleById.get(entry.entity_id) ?? null : null) ??
        null;
    } else if (entry.entity_type === "board") {
      entityName = entry.entity_id ? boardNameById.get(entry.entity_id) ?? null : null;
    } else if (entry.entity_type === "invite") {
      entityName = (entry.payload?.email as string | undefined) ?? null;
    }

    return {
      ...entry,
      actorName: entry.actor_id ? actorNameById.get(entry.actor_id) ?? "Alguém" : "Alguém",
      verb: activityVerb(entry.entity_type, entry.action),
      entityName,
    };
  });
}
