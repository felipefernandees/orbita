"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  createManualEntryAction,
  updateManualEntryAction,
} from "@/lib/actions/time-entries";
import { brDateKey, brTime, type TimeEntry } from "@/lib/time-meta";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

const NONE = "none";

export type TaskOption = { id: string; title: string; boardName?: string | null };

function todayDateKey(): string {
  return brDateKey(new Date().toISOString());
}

function durationFromMs(ms: number | null): { hours: number; minutes: number } {
  if (!ms || ms <= 0) return { hours: 0, minutes: 0 };
  const totalMinutes = Math.round(ms / 60000);
  return { hours: Math.floor(totalMinutes / 60), minutes: totalMinutes % 60 };
}

export function TimeEntryForm({
  boardId = null,
  fixedTaskId = null,
  taskOptions,
  entry,
  trigger,
  onSaved,
}: {
  boardId?: string | null;
  fixedTaskId?: string | null;
  taskOptions?: TaskOption[];
  entry?: TimeEntry;
  trigger: React.ReactElement;
  onSaved?: () => void;
}) {
  const isEdit = Boolean(entry);
  const initialDuration = durationFromMs(entry?.duration_ms ?? null);

  const [open, setOpen] = useState(false);
  const [taskId, setTaskId] = useState<string>(fixedTaskId ?? entry?.task_id ?? NONE);
  const [date, setDate] = useState(entry ? brDateKey(entry.started_at) : todayDateKey());
  const [mode, setMode] = useState<"horario" | "duracao">(
    entry?.ended_at ? "horario" : "duracao"
  );
  const [startTime, setStartTime] = useState(entry ? brTime(entry.started_at) : "");
  const [endTime, setEndTime] = useState(entry?.ended_at ? brTime(entry.ended_at) : "");
  const [durationHours, setDurationHours] = useState(String(initialDuration.hours || ""));
  const [durationMinutes, setDurationMinutes] = useState(String(initialDuration.minutes || ""));
  const [description, setDescription] = useState(entry?.description ?? "");
  const [billable, setBillable] = useState(entry?.billable ?? true);
  const [isPending, startTransition] = useTransition();

  function resetIfCreate() {
    if (isEdit) return;
    setDate(todayDateKey());
    setStartTime("");
    setEndTime("");
    setDurationHours("");
    setDurationMinutes("");
    setDescription("");
    setBillable(true);
    setTaskId(fixedTaskId ?? NONE);
  }

  function submit() {
    const payload = {
      taskId: taskId === NONE ? null : taskId,
      boardId,
      date,
      mode,
      startTime: mode === "horario" ? startTime : undefined,
      endTime: mode === "horario" ? endTime : undefined,
      durationHours: mode === "duracao" ? Number(durationHours || 0) : undefined,
      durationMinutes: mode === "duracao" ? Number(durationMinutes || 0) : undefined,
      description: description.trim() || null,
      billable,
    };

    startTransition(async () => {
      const result = isEdit
        ? await updateManualEntryAction({ entryId: entry!.id, ...payload })
        : await createManualEntryAction(payload);

      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success(isEdit ? "Entrada atualizada." : "Entrada criada.");
      setOpen(false);
      resetIfCreate();
      onSaved?.();
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={trigger} />
      <DialogContent className="max-w-md sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Editar entrada" : "Nova entrada manual"}</DialogTitle>
          <DialogDescription>
            Registre horas trabalhadas informando o horário ou a duração direta.
          </DialogDescription>
        </DialogHeader>

        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          {taskOptions ? (
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-muted-foreground">Tarefa</label>
              <Select
                items={[
                  { value: NONE, label: "Sem tarefa" },
                  ...taskOptions.map((t) => ({
                    value: t.id,
                    label: t.boardName ? `${t.title} · ${t.boardName}` : t.title,
                  })),
                ]}
                value={taskId}
                onValueChange={(v) => setTaskId(String(v))}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Sem tarefa</SelectItem>
                  {taskOptions.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.boardName ? `${t.title} · ${t.boardName}` : t.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-muted-foreground">Data</label>
            <Input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </div>

          <div className="flex gap-1 rounded-full border border-border bg-card p-1">
            <button
              type="button"
              onClick={() => setMode("horario")}
              className={
                "flex-1 rounded-full px-2 py-1 text-xs font-medium transition-colors " +
                (mode === "horario"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground")
              }
            >
              Horário início/fim
            </button>
            <button
              type="button"
              onClick={() => setMode("duracao")}
              className={
                "flex-1 rounded-full px-2 py-1 text-xs font-medium transition-colors " +
                (mode === "duracao"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground")
              }
            >
              Duração direta
            </button>
          </div>

          {mode === "horario" ? (
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">Início</label>
                <Input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  required
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">Fim</label>
                <Input
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  required
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">Horas</label>
                <Input
                  type="number"
                  min={0}
                  max={24}
                  value={durationHours}
                  onChange={(e) => setDurationHours(e.target.value)}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">Minutos</label>
                <Input
                  type="number"
                  min={0}
                  max={59}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(e.target.value)}
                />
              </div>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-muted-foreground">Descrição</label>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              placeholder="O que foi feito..."
            />
          </div>

          <label className="flex items-center gap-2">
            <Checkbox
              checked={billable}
              onCheckedChange={(checked) => setBillable(checked === true)}
            />
            <span className="text-sm">Billable</span>
          </label>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={isPending}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? "Salvando..." : "Salvar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
