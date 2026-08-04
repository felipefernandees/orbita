import Link from "next/link";
import { Clock, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatHoursMinutes } from "@/lib/time-meta";
import { priorityMeta } from "@/lib/boards-meta";
import type { DashboardTaskGroups, DashboardTask, ActivityEntryView } from "@/lib/dashboard-meta";
import { activityEntityLabel } from "@/lib/dashboard-meta";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

function TaskRow({ task }: { task: DashboardTask }) {
  const priority = priorityMeta(task.priority);
  return (
    <Link
      href={`/entregas/${task.board_id}?task=${task.id}`}
      className="flex items-center justify-between gap-2 rounded-md px-2 py-1.5 hover:bg-accent/40"
    >
      <div className="flex min-w-0 flex-col">
        <span className="truncate text-sm font-medium">{task.title}</span>
        <span className="truncate text-xs text-muted-foreground">{task.board_name}</span>
      </div>
      <Badge variant="outline" className={cn("shrink-0 border-transparent", priority.className)}>
        {priority.label}
      </Badge>
    </Link>
  );
}

function TaskGroup({
  title,
  tasks,
  emptyLabel,
  tone,
}: {
  title: string;
  tasks: DashboardTask[];
  emptyLabel: string;
  tone?: "danger";
}) {
  return (
    <div className="flex flex-col gap-1">
      <span
        className={cn(
          "text-xs font-medium",
          tone === "danger" ? "text-red-500" : "text-muted-foreground"
        )}
      >
        {title} {tasks.length > 0 ? `(${tasks.length})` : ""}
      </span>
      {tasks.length === 0 ? (
        <p className="px-2 py-1 text-xs text-muted-foreground">{emptyLabel}</p>
      ) : (
        <div
          className={cn(
            "flex flex-col gap-0.5 rounded-lg",
            tone === "danger" ? "bg-red-500/5 ring-1 ring-red-500/20" : ""
          )}
        >
          {tasks.map((task) => (
            <TaskRow key={task.id} task={task} />
          ))}
        </div>
      )}
    </div>
  );
}

export function MyTasksCard({
  taskGroups,
  title = "Minhas tarefas",
  description,
}: {
  taskGroups: DashboardTaskGroups;
  /** Reusado no dashboard do cliente (item 5, rodada 9) com título/descrição próprios. */
  title?: string;
  description?: string;
}) {
  const total =
    taskGroups.atrasadas.length + taskGroups.hoje.length + taskGroups.semana.length;
  return (
    <Card className="lg:col-span-2">
      <CardHeader className="border-b">
        <CardTitle variant="eyebrow">{title}</CardTitle>
        <CardDescription>
          {description ??
            (total === 0
              ? "Nenhuma tarefa com prazo atribuída a você."
              : "Tarefas com prazo atribuídas a você, por urgência.")}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <TaskGroup
          title="Atrasadas"
          tasks={taskGroups.atrasadas}
          emptyLabel="Nenhuma tarefa atrasada."
          tone="danger"
        />
        <TaskGroup
          title="Vencem hoje"
          tasks={taskGroups.hoje}
          emptyLabel="Nada vencendo hoje."
        />
        <TaskGroup
          title="Próximos 7 dias"
          tasks={taskGroups.semana}
          emptyLabel="Nada nos próximos 7 dias."
        />
      </CardContent>
    </Card>
  );
}

export function RunningTimerCard({
  runningTimer,
}: {
  runningTimer: { taskId: string; boardId: string; taskTitle: string; startedAt: string } | null;
}) {
  return (
    <Card>
      <CardHeader className="border-b">
        <CardTitle variant="eyebrow">Timer</CardTitle>
      </CardHeader>
      <CardContent>
        {runningTimer ? (
          <Link
            href={`/entregas/${runningTimer.boardId}?task=${runningTimer.taskId}`}
            className="flex items-center gap-2 rounded-full border border-brand/30 bg-brand/10 px-3 py-2 hover:bg-brand/15"
          >
            <span className="flex size-1.5 shrink-0 animate-pulse rounded-full bg-brand" />
            <span className="truncate text-sm font-medium">{runningTimer.taskTitle}</span>
          </Link>
        ) : (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Clock className="size-4" />
            Nenhum timer ativo agora.
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function MyHoursCard({
  ms,
  rangeLabel,
  title = "Minhas horas na semana",
}: {
  ms: number;
  rangeLabel: string;
  /** Reusado no dashboard do cliente (item 5, rodada 9) como "Horas no mês". */
  title?: string;
}) {
  return (
    <Card>
      <CardHeader className="border-b">
        <CardTitle variant="eyebrow">{title}</CardTitle>
        <CardDescription>{rangeLabel}</CardDescription>
      </CardHeader>
      <CardContent>
        <span className="text-2xl font-semibold tabular-nums">{formatHoursMinutes(ms)}</span>
      </CardContent>
    </Card>
  );
}

function ClientsPipelineCard({
  clientCounts,
}: {
  clientCounts: { status: string; label: string; dot: string; count: number }[];
}) {
  return (
    <Card className="lg:col-span-2">
      <CardHeader className="border-b">
        <CardTitle variant="eyebrow">Clientes por status</CardTitle>
        <CardDescription>Clique para ver o pipeline completo em Clientes.</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {clientCounts.map((c) => (
            <Link
              key={c.status}
              href="/clientes"
              className="flex flex-col gap-1 rounded-lg border border-border px-3 py-2 hover:border-ring/40 hover:bg-accent/30"
            >
              <div className="flex items-center gap-1.5">
                <span className={cn("size-2 rounded-full", c.dot)} />
                <span className="truncate text-xs text-muted-foreground">{c.label}</span>
              </div>
              <span className="text-lg font-semibold tabular-nums">{c.count}</span>
            </Link>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function TeamHoursCard({ teamHours }: { teamHours: { userId: string; name: string; ms: number }[] }) {
  return (
    <Card>
      <CardHeader className="border-b">
        <CardTitle variant="eyebrow">Horas da semana por pessoa</CardTitle>
        <CardDescription>Só quem lançou horas aparece aqui.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {teamHours.length === 0 ? (
          <p className="text-sm text-muted-foreground">Ninguém lançou horas esta semana ainda.</p>
        ) : (
          teamHours.map((p) => (
            <div key={p.userId} className="flex items-center justify-between text-sm">
              <span className="truncate">{p.name}</span>
              <span className="tabular-nums font-medium">{formatHoursMinutes(p.ms)}</span>
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}

function ActivityFeedCard({ activity }: { activity: ActivityEntryView[] }) {
  return (
    <Card className="lg:col-span-3">
      <CardHeader className="border-b">
        <CardTitle variant="eyebrow">Últimas atividades</CardTitle>
        <CardDescription>As 10 últimas ações registradas no sistema.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {activity.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma atividade registrada ainda.</p>
        ) : (
          activity.map((entry) => (
            <div key={entry.id} className="flex items-start gap-2 text-sm">
              <Badge variant="outline" className="mt-0.5 shrink-0 text-xs">
                {activityEntityLabel(entry.entity_type)}
              </Badge>
              <span className="text-muted-foreground">
                <span className="font-medium text-foreground">{entry.actorName}</span>{" "}
                {entry.verb}
                {entry.entityName ? ` "${entry.entityName}"` : ""}
              </span>
              <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                {new Date(entry.at).toLocaleString("pt-BR", {
                  day: "2-digit",
                  month: "2-digit",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </span>
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}

export function DashboardView({
  isOwner,
  taskGroups,
  runningTimer,
  myWeekHoursMs,
  weekRangeLabel,
  clientCounts,
  teamHours,
  activity,
}: {
  isOwner: boolean;
  taskGroups: DashboardTaskGroups;
  runningTimer: { taskId: string; boardId: string; taskTitle: string; startedAt: string } | null;
  myWeekHoursMs: number;
  weekRangeLabel: string;
  clientCounts: { status: string; label: string; dot: string; count: number }[];
  teamHours: { userId: string; name: string; ms: number }[];
  activity: ActivityEntryView[];
}) {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-lg font-semibold tracking-tight">Dashboard</h1>

      <div className="grid gap-3 lg:grid-cols-3">
        <MyTasksCard taskGroups={taskGroups} />
        <div className="flex flex-col gap-3">
          <RunningTimerCard runningTimer={runningTimer} />
          <MyHoursCard ms={myWeekHoursMs} rangeLabel={weekRangeLabel} />
        </div>
      </div>

      {isOwner ? (
        <>
          <div className="flex items-center gap-2 pt-2">
            <Users className="size-4 text-muted-foreground" />
            <h2 className="text-sm font-semibold text-muted-foreground">Visão geral (owner)</h2>
          </div>
          <div className="grid gap-3 lg:grid-cols-3">
            <ClientsPipelineCard clientCounts={clientCounts} />
            <TeamHoursCard teamHours={teamHours} />
            <ActivityFeedCard activity={activity} />
          </div>
        </>
      ) : null}
    </div>
  );
}
