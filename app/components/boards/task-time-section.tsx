"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { deleteTimeEntryAction } from "@/lib/actions/time-entries";
import { formatDate } from "@/lib/format";
import { brTime, formatHoursMinutes, type TimeEntry } from "@/lib/time-meta";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TimerToggleButton } from "@/components/time/timer-toggle-button";
import { TimeEntryForm } from "@/components/time/time-entry-form";

function EntryRow({
  entry,
  boardId,
  canManage,
  authorName,
}: {
  entry: TimeEntry;
  boardId: string;
  canManage: boolean;
  authorName?: string;
}) {
  const [isPending, startTransition] = useTransition();

  function remove() {
    startTransition(async () => {
      const result = await deleteTimeEntryAction({ entryId: entry.id, boardId });
      if (result.error) toast.error(result.error);
      else toast.success("Entrada excluída.");
    });
  }

  return (
    <div className="flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-accent/40">
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm">
          {entry.description || <span className="text-muted-foreground">Sem descrição</span>}
        </span>
        <span className="text-xs text-muted-foreground">
          {formatDate(entry.started_at)} · {brTime(entry.started_at)}
          {entry.ended_at ? ` – ${brTime(entry.ended_at)}` : ""}
          {authorName ? ` · ${authorName}` : ""}
        </span>
      </div>
      {!entry.billable ? (
        <Badge variant="outline" className="shrink-0 text-xs">
          Não billable
        </Badge>
      ) : null}
      <span className="shrink-0 text-sm font-medium tabular-nums">
        {formatHoursMinutes(entry.duration_ms)}
      </span>
      {canManage ? (
        <div className="flex shrink-0 items-center gap-0.5">
          <TimeEntryForm
            boardId={boardId}
            entry={entry}
            trigger={
              <Button type="button" size="icon-xs" variant="ghost" title="Editar">
                <Pencil />
              </Button>
            }
          />
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            title="Excluir"
            disabled={isPending}
            onClick={remove}
          >
            <Trash2 />
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export function TaskTimeSection({
  taskId,
  boardId,
  currentUserId,
  isOwner,
  totalMs,
  entries,
  isRunningForThisTask,
  profilesById,
}: {
  taskId: string;
  boardId: string;
  currentUserId: string;
  isOwner: boolean;
  totalMs: number;
  entries: TimeEntry[];
  isRunningForThisTask: boolean;
  profilesById?: Record<string, string>;
}) {
  const sorted = [...entries].sort(
    (a, b) => new Date(b.started_at).getTime() - new Date(a.started_at).getTime()
  );
  const recent = sorted.slice(0, 5);

  return (
    <Card className="border-dashed">
      <CardHeader className="border-b">
        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-col gap-1">
            <CardTitle variant="eyebrow">Horas</CardTitle>
            <CardDescription>
              Total acumulado: {formatHoursMinutes(totalMs)}
            </CardDescription>
          </div>
          <div className="flex items-center gap-1.5">
            <TimerToggleButton
              taskId={taskId}
              boardId={boardId}
              isRunning={isRunningForThisTask}
              size="icon-sm"
            />
            <TimeEntryForm
              boardId={boardId}
              fixedTaskId={taskId}
              trigger={
                <Button type="button" size="sm" variant="outline">
                  <Plus data-icon="inline-start" />
                  Entrada manual
                </Button>
              }
            />
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-0.5">
        {recent.length === 0 ? (
          <p className="py-2 text-sm text-muted-foreground">Nenhuma entrada de horas ainda.</p>
        ) : (
          recent.map((entry) => (
            <EntryRow
              key={entry.id}
              entry={entry}
              boardId={boardId}
              canManage={isOwner || entry.user_id === currentUserId}
              authorName={
                isOwner && profilesById && entry.user_id !== currentUserId
                  ? profilesById[entry.user_id]
                  : undefined
              }
            />
          ))
        )}
      </CardContent>
    </Card>
  );
}
