"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ChevronLeft, ChevronRight, Download, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDate } from "@/lib/format";
import {
  brDateKey,
  formatHoursMinutes,
  isTodayKey,
  shiftRange,
  weekdayShortLabel,
  type DateRange,
} from "@/lib/time-meta";
import type { ReportRow } from "@/lib/reports/time-report";

/**
 * O que este componente precisa saber sobre uma pessoa: nome e id, mais nada.
 * De propósito NÃO é o ReportProfile do servidor, que carrega hourly_rate:
 * como aqui é Client Component, toda prop vai serializada no payload RSC e o
 * valor/hora chegaria ao browser de qualquer colaborador que abrisse /horas.
 */
export type TimesheetPerson = {
  user_id: string;
  name: string;
};
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { MyTimeEntryRow } from "@/components/time/my-time-entry-row";
import { TimeEntryForm, type TaskOption } from "@/components/time/time-entry-form";

const ALL_PEOPLE = "todos";

type PersonRow = { userId: string; name: string; days: Record<string, number>; totalMs: number };
type TaskRow = { key: string; label: string; days: Record<string, number>; totalMs: number };

function buildPersonRows(
  people: { user_id: string; name: string }[],
  rows: ReportRow[],
  days: string[]
): PersonRow[] {
  return people
    .map((p) => {
      const entryDays: Record<string, number> = {};
      let totalMs = 0;
      for (const day of days) entryDays[day] = 0;
      for (const row of rows) {
        if (row.entry.user_id !== p.user_id) continue;
        const day = brDateKey(row.entry.started_at);
        if (!(day in entryDays)) continue;
        entryDays[day] += row.entry.duration_ms ?? 0;
        totalMs += row.entry.duration_ms ?? 0;
      }
      return { userId: p.user_id, name: p.name, days: entryDays, totalMs };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

function buildTaskRows(rows: ReportRow[], userId: string, days: string[]): TaskRow[] {
  const byTask = new Map<string, TaskRow>();
  for (const row of rows) {
    if (row.entry.user_id !== userId) continue;
    const key = row.taskTitle ?? "sem-tarefa";
    const label = row.taskTitle
      ? row.clientName
        ? `${row.taskTitle} · ${row.clientName}`
        : row.taskTitle
      : "Sem tarefa";
    let task = byTask.get(key);
    if (!task) {
      task = { key, label, days: Object.fromEntries(days.map((d) => [d, 0])), totalMs: 0 };
      byTask.set(key, task);
    }
    const day = brDateKey(row.entry.started_at);
    if (day in task.days) task.days[day] += row.entry.duration_ms ?? 0;
    task.totalMs += row.entry.duration_ms ?? 0;
  }
  return [...byTask.values()].sort((a, b) => b.totalMs - a.totalMs);
}

function DayHeaderCell({ day }: { day: string }) {
  return (
    <TableHead className={cn(isTodayKey(day) ? "bg-brand/10" : undefined)}>
      <div className="flex flex-col items-end leading-tight">
        <span className={cn("text-xs", isTodayKey(day) ? "font-semibold text-brand" : undefined)}>
          {weekdayShortLabel(day)}
        </span>
        <span className="text-[0.65rem] text-muted-foreground">{formatDate(day).slice(0, 5)}</span>
      </div>
    </TableHead>
  );
}

function FilterBar({
  range,
  isOwner,
  selectedPerson,
  people,
  taskOptions,
  exportHref,
}: {
  range: DateRange;
  isOwner: boolean;
  selectedPerson: string;
  people: { user_id: string; name: string }[];
  taskOptions: TaskOption[];
  exportHref: string;
}) {
  const router = useRouter();

  function goTo(patch: Record<string, string | undefined>) {
    const params = new URLSearchParams({ from: range.start, to: range.end, person: selectedPerson });
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) params.delete(key);
      else params.set(key, value);
    }
    router.push(`/horas?${params.toString()}`);
  }

  function navigate(direction: 1 | -1) {
    const shifted = shiftRange(range, direction);
    goTo({ from: shifted.start, to: shifted.end });
  }

  return (
    <div className="flex flex-wrap items-end gap-2">
      <div className="flex flex-col gap-1.5">
        <label className="text-xs font-medium text-muted-foreground">Período</label>
        <div className="flex items-center gap-1">
          <Button type="button" size="icon-sm" variant="outline" onClick={() => navigate(-1)}>
            <ChevronLeft />
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => goTo({ from: undefined, to: undefined })}>
            Semana atual
          </Button>
          <Button type="button" size="icon-sm" variant="outline" onClick={() => navigate(1)}>
            <ChevronRight />
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <label className="text-xs font-medium text-muted-foreground">De</label>
        <Input
          type="date"
          defaultValue={range.start}
          className="h-8 w-36 text-sm"
          onBlur={(e) => e.target.value && goTo({ from: e.target.value })}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <label className="text-xs font-medium text-muted-foreground">Até</label>
        <Input
          type="date"
          defaultValue={range.end}
          className="h-8 w-36 text-sm"
          onBlur={(e) => e.target.value && goTo({ to: e.target.value })}
        />
      </div>

      {isOwner ? (
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-medium text-muted-foreground">Pessoa</label>
          <Select
            items={[
              { value: ALL_PEOPLE, label: "Todas as pessoas" },
              ...people.map((p) => ({ value: p.user_id, label: p.name })),
            ]}
            value={selectedPerson}
            onValueChange={(v) => goTo({ person: String(v) })}
          >
            <SelectTrigger size="sm" className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_PEOPLE}>Todas as pessoas</SelectItem>
              {people.map((p) => (
                <SelectItem key={p.user_id} value={p.user_id}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ) : null}

      <TimeEntryForm
        taskOptions={taskOptions}
        trigger={
          <Button type="button" size="sm" variant="outline">
            <Plus data-icon="inline-start" />
            Nova entrada
          </Button>
        }
      />

      <Button size="sm" variant="outline" className="ml-auto" render={<a href={exportHref} />}>
        <Download data-icon="inline-start" />
        Exportar CSV
      </Button>
    </div>
  );
}

function PersonGrid({
  personRows,
  days,
  onSelect,
}: {
  personRows: PersonRow[];
  days: string[];
  onSelect: (userId: string) => void;
}) {
  const totalsByDay = Object.fromEntries(days.map((d) => [d, 0])) as Record<string, number>;
  let grandTotal = 0;
  for (const p of personRows) {
    for (const d of days) totalsByDay[d] += p.days[d] ?? 0;
    grandTotal += p.totalMs;
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Pessoa</TableHead>
            {days.map((d) => (
              <DayHeaderCell key={d} day={d} />
            ))}
            <TableHead className="text-right">Total</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {personRows.length === 0 ? (
            <TableRow>
              <TableCell colSpan={days.length + 2} className="py-8 text-center text-muted-foreground">
                Ninguém lançou horas neste período.
              </TableCell>
            </TableRow>
          ) : (
            personRows.map((p) => (
              <TableRow key={p.userId} className="cursor-pointer" onClick={() => onSelect(p.userId)}>
                <TableCell className="font-medium">{p.name}</TableCell>
                {days.map((d) => (
                  <TableCell key={d} className="text-right tabular-nums text-muted-foreground">
                    {p.days[d] > 0 ? formatHoursMinutes(p.days[d]) : "–"}
                  </TableCell>
                ))}
                <TableCell className="text-right font-semibold tabular-nums">
                  {formatHoursMinutes(p.totalMs)}
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
        {personRows.length > 0 ? (
          <TableFooter>
            <TableRow className="bg-muted/30 hover:bg-muted/30">
              <TableCell className="font-medium">Total</TableCell>
              {days.map((d) => (
                <TableCell key={d} className="text-right font-medium tabular-nums">
                  {totalsByDay[d] > 0 ? formatHoursMinutes(totalsByDay[d]) : "–"}
                </TableCell>
              ))}
              <TableCell className="text-right font-semibold tabular-nums">
                {formatHoursMinutes(grandTotal)}
              </TableCell>
            </TableRow>
          </TableFooter>
        ) : null}
      </Table>
    </div>
  );
}

function TaskGrid({ taskRows, days }: { taskRows: TaskRow[]; days: string[] }) {
  if (taskRows.length === 0) {
    return (
      <Card className="border-dashed">
        <CardContent className="py-8 text-center text-sm text-muted-foreground">
          Nenhuma entrada de horas neste período.
        </CardContent>
      </Card>
    );
  }
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Tarefa</TableHead>
            {days.map((d) => (
              <DayHeaderCell key={d} day={d} />
            ))}
            <TableHead className="text-right">Total</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {taskRows.map((t) => (
            <TableRow key={t.key}>
              <TableCell className="font-medium">{t.label}</TableCell>
              {days.map((d) => (
                <TableCell key={d} className="text-right tabular-nums text-muted-foreground">
                  {t.days[d] > 0 ? formatHoursMinutes(t.days[d]) : "–"}
                </TableCell>
              ))}
              <TableCell className="text-right font-semibold tabular-nums">
                {formatHoursMinutes(t.totalMs)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/** Lista de entradas do proprio usuario, por dia, com edicao/exclusao (so faz sentido pra quem esta olhando as proprias horas). */
function MyEntriesByDay({
  rows,
  days,
  taskOptions,
}: {
  rows: ReportRow[];
  days: string[];
  taskOptions: TaskOption[];
}) {
  return (
    <div className="flex flex-col gap-2">
      {days.map((dayKey) => {
        const dayEntries = rows
          .filter((r) => brDateKey(r.entry.started_at) === dayKey)
          .sort((a, b) => new Date(a.entry.started_at).getTime() - new Date(b.entry.started_at).getTime());
        if (dayEntries.length === 0) return null;
        const dayTotalMs = dayEntries.reduce((sum, r) => sum + (r.entry.duration_ms ?? 0), 0);
        return (
          <Card key={dayKey} size="sm">
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm">
                  {weekdayShortLabel(dayKey)} · {formatDate(dayKey)}
                </CardTitle>
                <span className="text-sm font-medium tabular-nums text-muted-foreground">
                  {formatHoursMinutes(dayTotalMs)}
                </span>
              </div>
            </CardHeader>
            <CardContent className="flex flex-col gap-0.5">
              {dayEntries.map((row) => (
                <MyTimeEntryRow
                  key={row.entry.id}
                  entry={row.entry}
                  taskLabel={
                    row.taskTitle
                      ? row.boardName
                        ? `${row.taskTitle} · ${row.boardName}`
                        : row.taskTitle
                      : null
                  }
                  taskOptions={taskOptions}
                  canManage
                />
              ))}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

export function TimesheetView({
  isOwner,
  range,
  days,
  rows,
  profiles,
  currentUserId,
  currentUserName,
  selectedPerson,
  taskOptions,
  exportHref,
}: {
  isOwner: boolean;
  range: DateRange;
  days: string[];
  rows: ReportRow[];
  profiles: TimesheetPerson[];
  currentUserId: string;
  currentUserName: string;
  selectedPerson: string;
  taskOptions: TaskOption[];
  exportHref: string;
}) {
  const [drillUserId, setDrillUserId] = useState<string | null>(null);

  const people = useMemo<{ user_id: string; name: string }[]>(
    () =>
      isOwner
        ? profiles.map((p) => ({ user_id: p.user_id, name: p.name }))
        : [{ user_id: currentUserId, name: currentUserName }],
    [isOwner, profiles, currentUserId, currentUserName]
  );

  const visiblePeople = useMemo(() => {
    if (selectedPerson === ALL_PEOPLE) return people;
    return people.filter((p) => p.user_id === selectedPerson);
  }, [people, selectedPerson]);

  const personRows = useMemo(() => buildPersonRows(visiblePeople, rows, days), [visiblePeople, rows, days]);

  const drillPerson = drillUserId ? people.find((p) => p.user_id === drillUserId) : null;
  const taskRows = useMemo(
    () => (drillUserId ? buildTaskRows(rows, drillUserId, days) : []),
    [drillUserId, rows, days]
  );

  const rangeLabel = `${formatDate(range.start)} – ${formatDate(range.end)}`;

  if (drillPerson) {
    const isSelf = drillPerson.user_id === currentUserId;
    return (
      <div className="flex flex-col gap-4">
        <button
          type="button"
          onClick={() => setDrillUserId(null)}
          className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          Voltar para todas as pessoas
        </button>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold tracking-tight">{drillPerson.name}</h2>
          <span className="text-sm text-muted-foreground">{rangeLabel}</span>
        </div>
        <TaskGrid taskRows={taskRows} days={days} />
        {isSelf ? (
          <>
            <span className="text-xs font-medium text-muted-foreground">Entradas do período</span>
            <MyEntriesByDay
              rows={rows.filter((r) => r.entry.user_id === currentUserId)}
              days={days}
              taskOptions={taskOptions}
            />
          </>
        ) : null}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <FilterBar
        range={range}
        isOwner={isOwner}
        selectedPerson={selectedPerson}
        people={people}
        taskOptions={taskOptions}
        exportHref={exportHref}
      />
      <PersonGrid personRows={personRows} days={days} onSelect={setDrillUserId} />
    </div>
  );
}
