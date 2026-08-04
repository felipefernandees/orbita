import { redirect } from "next/navigation";
import { getSessionProfile } from "@/lib/supabase/profile";
import { CLIENT_STATUSES } from "@/lib/clients-meta";
import { fetchTimeReport } from "@/lib/reports/time-report";
import { fetchActivityLog } from "@/lib/reports/activity-log";
import { weekRange } from "@/lib/time-meta";
import { formatDate } from "@/lib/format";
import { groupDashboardTasks, type DashboardTask, type ActivityEntryView } from "@/lib/dashboard-meta";
import { DashboardView } from "@/components/dashboard/dashboard-view";

export default async function DashboardPage() {
  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) redirect("/login");

  const isOwner = profile.role === "owner";

  // Minhas tarefas em aberto com prazo, para os buckets atrasadas/hoje/proximos 7 dias.
  const { data: myTasksRaw } = await supabase
    .from("ops_tasks")
    .select("id, title, board_id, due_date, priority")
    .eq("assignee_id", user.id)
    .is("closed_at", null)
    .not("due_date", "is", null)
    .order("due_date", { ascending: true });

  const taskBoardIds = [...new Set((myTasksRaw ?? []).map((t) => t.board_id))];
  const { data: taskBoards } = taskBoardIds.length
    ? await supabase.from("ops_boards").select("id, name").in("id", taskBoardIds)
    : { data: [] as { id: string; name: string }[] };
  const boardNameById = new Map((taskBoards ?? []).map((b) => [b.id, b.name]));

  const myTasks: DashboardTask[] = (myTasksRaw ?? []).map((t) => ({
    id: t.id,
    title: t.title,
    board_id: t.board_id,
    board_name: boardNameById.get(t.board_id) ?? "",
    due_date: t.due_date,
    priority: t.priority,
  }));

  const taskGroups = groupDashboardTasks(myTasks);

  // Timer em andamento (mesma consulta do layout, refeita aqui para o dashboard exibir tambem).
  const { data: runningEntry } = await supabase
    .from("ops_time_entries")
    .select("id, started_at, task_id")
    .eq("user_id", user.id)
    .is("ended_at", null)
    .maybeSingle();

  let runningTimer: {
    taskId: string;
    boardId: string;
    taskTitle: string;
    startedAt: string;
  } | null = null;

  if (runningEntry?.task_id) {
    const { data: task } = await supabase
      .from("ops_tasks")
      .select("title, board_id")
      .eq("id", runningEntry.task_id)
      .maybeSingle();
    if (task) {
      runningTimer = {
        taskId: runningEntry.task_id as string,
        boardId: task.board_id,
        taskTitle: task.title,
        startedAt: runningEntry.started_at as string,
      };
    }
  }

  // Horas da semana do usuario logado.
  const { rows: myWeekRows } = await fetchTimeReport(
    supabase,
    {
      period: "esta_semana",
      person: user.id,
      billable: "todos",
    },
    { userId: user.id, isOwner }
  );
  const myWeekHoursMs = myWeekRows.reduce(
    (sum, r) => sum + (r.entry.duration_ms ?? 0),
    0
  );
  const range = weekRange();
  const weekRangeLabel = `${formatDate(range.start)} – ${formatDate(range.end)}`;

  let clientCounts: { status: string; label: string; dot: string; count: number }[] = [];
  let teamHours: { userId: string; name: string; ms: number }[] = [];
  let activity: ActivityEntryView[] = [];

  if (isOwner) {
    // Cliente inativo não entra no pipeline: é o ponto do campo `active`
    // (pedido novo, rodada 9) - não deixar a operação virar cemitério.
    const { data: clients } = await supabase
      .from("ops_clients")
      .select("status")
      .eq("active", true);
    clientCounts = CLIENT_STATUSES.map((s) => ({
      status: s.value,
      label: s.label,
      dot: s.dot,
      count: (clients ?? []).filter((c) => c.status === s.value).length,
    }));

    const { rows: teamRows, profiles: teamProfiles } = await fetchTimeReport(
      supabase,
      {
        period: "esta_semana",
        person: "todos",
        billable: "todos",
      },
      { userId: user.id, isOwner }
    );
    const msByUser = new Map<string, number>();
    for (const row of teamRows) {
      msByUser.set(
        row.entry.user_id,
        (msByUser.get(row.entry.user_id) ?? 0) + (row.entry.duration_ms ?? 0)
      );
    }
    teamHours = teamProfiles
      .map((p) => ({ userId: p.user_id, name: p.name, ms: msByUser.get(p.user_id) ?? 0 }))
      .filter((p) => p.ms > 0)
      .sort((a, b) => b.ms - a.ms);

    activity = await fetchActivityLog(supabase, { limit: 10 });
  }

  return (
    <DashboardView
      isOwner={isOwner}
      taskGroups={taskGroups}
      runningTimer={runningTimer}
      myWeekHoursMs={myWeekHoursMs}
      weekRangeLabel={weekRangeLabel}
      clientCounts={clientCounts}
      teamHours={teamHours}
      activity={activity}
    />
  );
}
