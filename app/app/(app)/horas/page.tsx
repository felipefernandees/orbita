import { redirect } from "next/navigation";
import { getSessionProfile } from "@/lib/supabase/profile";
import { enumerateDays, weekRange } from "@/lib/time-meta";
import { fetchTimeReport } from "@/lib/reports/time-report";
import { TimesheetView } from "@/components/time/timesheet-view";
import type { TaskOption } from "@/components/time/time-entry-form";

/**
 * Horas: timesheet estilo ClickUp (reformulacao v2, 2026-07-08). Grade
 * pessoas x dias da semana + coluna Total, navegacao de semana e seletor de
 * intervalo de datas, filtro de membros (owner) e drill por pessoa (tarefas
 * x dias). Owner ve todo mundo; collaborator so a si - reforcado aqui alem
 * da RLS de ops_time_entries (que ja bloqueia a leitura de horas alheias).
 */
export default async function HorasPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; person?: string }>;
}) {
  const sp = await searchParams;
  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) redirect("/login");

  const isOwner = profile.role === "owner";

  const range = sp.from && sp.to ? { start: sp.from, end: sp.to } : weekRange();
  const person = isOwner ? (sp.person ?? "todos") : user.id;

  const { rows, profiles } = await fetchTimeReport(
    supabase,
    {
      period: "custom",
      from: range.start,
      to: range.end,
      person,
      billable: "todos",
    },
    { userId: user.id, isOwner }
  );

  // O TimesheetView é Client Component: tudo que for passado como prop viaja
  // serializado no payload RSC, apareça na tela ou não. Por isso só vão daqui
  // user_id e name, nunca o objeto de perfil inteiro (que carrega hourly_rate).
  const people = profiles.map((p) => ({ user_id: p.user_id, name: p.name }));

  // Tarefas do usuario (assignee ou criador) para o seletor da entrada manual.
  const { data: myTasks } = await supabase
    .from("ops_tasks")
    .select("id, title, board_id")
    .or(`assignee_id.eq.${user.id},created_by.eq.${user.id}`)
    .order("updated_at", { ascending: false })
    .limit(50);
  const myTaskBoardIds = [...new Set((myTasks ?? []).map((t) => t.board_id))];
  const { data: myTaskBoards } = myTaskBoardIds.length
    ? await supabase.from("ops_boards").select("id, name").in("id", myTaskBoardIds)
    : { data: [] as { id: string; name: string }[] };
  const myTaskBoardNameById = new Map((myTaskBoards ?? []).map((b) => [b.id, b.name]));
  const taskOptions: TaskOption[] = (myTasks ?? []).map((t) => ({
    id: t.id,
    title: t.title,
    boardName: myTaskBoardNameById.get(t.board_id) ?? null,
  }));

  const exportParams = new URLSearchParams({
    period: "custom",
    from: range.start,
    to: range.end,
    person,
    billable: "todos",
  });
  const exportHref = `/api/horas/exportar?${exportParams.toString()}`;

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-lg font-semibold tracking-tight">Horas</h1>
      <TimesheetView
        isOwner={isOwner}
        range={range}
        days={enumerateDays(range)}
        rows={rows}
        profiles={people}
        currentUserId={user.id}
        currentUserName={profile.name}
        selectedPerson={person}
        taskOptions={taskOptions}
        exportHref={exportHref}
      />
    </div>
  );
}
