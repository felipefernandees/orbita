"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Pencil, Trash2 } from "lucide-react";
import { deleteTimeEntryAction } from "@/lib/actions/time-entries";
import { brTime, formatHoursMinutes, type TimeEntry } from "@/lib/time-meta";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TimeEntryForm, type TaskOption } from "@/components/time/time-entry-form";

/**
 * Linha de entrada de horas usada na pagina /horas (Minhas horas): ao
 * contrario de EntryRow do modal de tarefa, mostra o nome/board da tarefa
 * (aqui as entradas nao estao dentro do contexto de uma unica tarefa).
 */
export function MyTimeEntryRow({
  entry,
  taskLabel,
  taskOptions,
  canManage,
}: {
  entry: TimeEntry;
  taskLabel: string | null;
  taskOptions: TaskOption[];
  canManage: boolean;
}) {
  const [isPending, startTransition] = useTransition();

  function remove() {
    startTransition(async () => {
      const result = await deleteTimeEntryAction({ entryId: entry.id });
      if (result.error) toast.error(result.error);
      else toast.success("Entrada excluída.");
    });
  }

  return (
    <div className="flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-accent/40">
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm">
          {taskLabel ?? <span className="text-muted-foreground">Sem tarefa</span>}
        </span>
        <span className="truncate text-xs text-muted-foreground">
          {brTime(entry.started_at)}
          {entry.ended_at ? ` – ${brTime(entry.ended_at)}` : ""}
          {entry.description ? ` · ${entry.description}` : ""}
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
            entry={entry}
            taskOptions={taskOptions}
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
