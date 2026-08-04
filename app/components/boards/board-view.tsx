"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCenter,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { ArrowLeft, KanbanSquare, Plus, Search, TableProperties } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDate } from "@/lib/format";
import {
  isOverdue,
  priorityMeta,
  TASK_PRIORITIES,
  type BoardMember,
  type BoardStatus,
  type Comment,
  type ProfileLite,
  type Task,
  type TaskWithMeta,
} from "@/lib/boards-meta";
import type { Attachment, Checklist } from "@/lib/clients-meta";
import type { TimeEntry } from "@/lib/time-meta";
import { createTaskAction, moveTaskAction } from "@/lib/actions/tasks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { TaskCard } from "@/components/boards/task-card";
import { TaskModal } from "@/components/boards/task-modal";
import { ManageStatusesDialog } from "@/components/boards/manage-statuses-dialog";
import { ManageMembersDialog } from "@/components/boards/manage-members-dialog";
import { TimerToggleButton } from "@/components/time/timer-toggle-button";

const ALL = "todos";
const MINE = "mine";

function QuickAddTask({
  boardId,
  statusId,
}: {
  boardId: string;
  statusId: string;
}) {
  const [title, setTitle] = useState("");
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  function submit() {
    const trimmed = title.trim();
    if (!trimmed) return;
    startTransition(async () => {
      const result = await createTaskAction({ boardId, statusId, title: trimmed });
      if (result.error) toast.error(result.error);
      else {
        setTitle("");
        setOpen(false);
      }
    });
  }

  if (!open) {
    return (
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="justify-start text-muted-foreground"
        onClick={() => setOpen(true)}
      >
        <Plus data-icon="inline-start" />
        Nova entrega
      </Button>
    );
  }

  return (
    <form
      className="flex flex-col gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <Input
        autoFocus
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Título da entrega..."
        className="h-7 text-sm"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            setOpen(false);
            setTitle("");
          }
        }}
        onBlur={() => {
          if (!title.trim()) setOpen(false);
        }}
        disabled={isPending}
      />
      <div className="flex gap-1.5">
        <Button type="submit" size="xs" disabled={isPending}>
          Adicionar
        </Button>
        <Button
          type="button"
          size="xs"
          variant="ghost"
          onClick={() => {
            setOpen(false);
            setTitle("");
          }}
        >
          Cancelar
        </Button>
      </div>
    </form>
  );
}

function DroppableColumn({
  id,
  children,
}: {
  id: string;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div
      ref={setNodeRef}
      className={cn(
        "flex min-h-16 flex-col gap-2 rounded-md p-1 transition-colors",
        isOver ? "bg-accent/40" : ""
      )}
    >
      {children}
    </div>
  );
}

function findContainer(
  id: string,
  columns: Record<string, TaskWithMeta[]>
): string | undefined {
  if (columns[id]) return id;
  return Object.keys(columns).find((key) => columns[key].some((t) => t.id === id));
}

function Kanban({
  boardId,
  statuses,
  tasks,
  onOpen,
  runningTaskId,
}: {
  boardId: string;
  statuses: BoardStatus[];
  tasks: TaskWithMeta[];
  onOpen: (id: string) => void;
  runningTaskId: string | null;
}) {
  const initialColumns = useMemo(() => {
    const map: Record<string, TaskWithMeta[]> = {};
    for (const status of statuses) {
      map[status.id] = tasks
        .filter((t) => t.status_id === status.id)
        .sort((a, b) => a.sort - b.sort);
    }
    return map;
  }, [statuses, tasks]);

  const [columns, setColumns] = useState(initialColumns);
  const [prevInitialColumns, setPrevInitialColumns] = useState(initialColumns);
  const [activeTask, setActiveTask] = useState<TaskWithMeta | null>(null);

  // Ressincroniza o estado local (usado para drag otimista) sempre que os
  // dados vindos do servidor mudam de verdade, sem recorrer a useEffect
  // (padrao "adjust state during render" recomendado pelo React).
  if (initialColumns !== prevInitialColumns) {
    setPrevInitialColumns(initialColumns);
    setColumns(initialColumns);
  }

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } })
  );

  function handleDragStart(event: DragStartEvent) {
    const id = String(event.active.id);
    const container = findContainer(id, columns);
    if (container) {
      setActiveTask(columns[container].find((t) => t.id === id) ?? null);
    }
  }

  function handleDragOver(event: DragOverEvent) {
    const { active, over } = event;
    if (!over) return;
    const activeId = String(active.id);
    const overId = String(over.id);
    const activeContainer = findContainer(activeId, columns);
    const overContainer = findContainer(overId, columns);
    if (!activeContainer || !overContainer || activeContainer === overContainer) return;

    setColumns((prev) => {
      const activeItems = prev[activeContainer];
      const overItems = prev[overContainer];
      const activeIndex = activeItems.findIndex((t) => t.id === activeId);
      if (activeIndex < 0) return prev;
      const overIndex = overItems.findIndex((t) => t.id === overId);
      const newIndex = overIndex >= 0 ? overIndex : overItems.length;

      return {
        ...prev,
        [activeContainer]: activeItems.filter((t) => t.id !== activeId),
        [overContainer]: [
          ...overItems.slice(0, newIndex),
          activeItems[activeIndex],
          ...overItems.slice(newIndex),
        ],
      };
    });
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    setActiveTask(null);
    if (!over) return;
    const activeId = String(active.id);
    const overId = String(over.id);
    const container = findContainer(overId, columns) ?? findContainer(activeId, columns);
    if (!container) return;

    setColumns((prev) => {
      const items = prev[container];
      const oldIndex = items.findIndex((t) => t.id === activeId);
      const newIndex = items.findIndex((t) => t.id === overId);
      const reordered =
        oldIndex >= 0 && newIndex >= 0 && oldIndex !== newIndex
          ? arrayMove(items, oldIndex, newIndex)
          : items;

      void moveTaskAction({
        boardId,
        taskId: activeId,
        statusId: container,
        orderedTaskIds: reordered.map((t) => t.id),
      }).then((result) => {
        if (result.error) toast.error(result.error);
      });

      return { ...prev, [container]: reordered };
    });
  }

  return (
    <DndContext
      id={`board-kanban-${boardId}`}
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
    >
      <div className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 sm:snap-none">
        {statuses.map((status) => {
          const columnTasks = columns[status.id] ?? [];
          return (
            <div
              key={status.id}
              className="flex w-64 shrink-0 snap-start flex-col gap-2 rounded-2xl bg-muted/60 p-2"
            >
              <div className="flex items-center gap-2 px-1">
                <span
                  className="size-2 rounded-full"
                  style={{ backgroundColor: status.color ?? "#94a3b8" }}
                />
                <span className="text-xs font-medium text-muted-foreground">
                  {status.name}
                </span>
                <span className="ml-auto text-xs text-muted-foreground">
                  {columnTasks.length}
                </span>
              </div>
              <SortableContext
                items={columnTasks.map((t) => t.id)}
                strategy={verticalListSortingStrategy}
              >
                <DroppableColumn id={status.id}>
                  {columnTasks.map((task) => (
                    <TaskCard
                      key={task.id}
                      task={task}
                      boardId={boardId}
                      onOpen={onOpen}
                      isTimerRunning={runningTaskId === task.id}
                    />
                  ))}
                </DroppableColumn>
              </SortableContext>
              <QuickAddTask boardId={boardId} statusId={status.id} />
            </div>
          );
        })}
      </div>
      <DragOverlay>
        {activeTask ? (
          <TaskCard task={activeTask} boardId={boardId} onOpen={() => {}} isTimerRunning={false} />
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

function TaskListView({
  tasks,
  statuses,
  onOpen,
  boardId,
  runningTaskId,
}: {
  tasks: TaskWithMeta[];
  statuses: BoardStatus[];
  onOpen: (id: string) => void;
  boardId: string;
  runningTaskId: string | null;
}) {
  const [sortKey, setSortKey] = useState<"title" | "status" | "priority" | "due_date">(
    "due_date"
  );
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");

  function toggleSort(key: typeof sortKey) {
    if (key === sortKey) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
  }

  const statusById = new Map(statuses.map((s) => [s.id, s]));
  const priorityOrder = TASK_PRIORITIES.map((p) => p.value);

  const sorted = [...tasks].sort((a, b) => {
    let result = 0;
    if (sortKey === "title") result = a.title.localeCompare(b.title, "pt-BR");
    else if (sortKey === "status") {
      result = (statusById.get(a.status_id ?? "")?.sort ?? 0) -
        (statusById.get(b.status_id ?? "")?.sort ?? 0);
    } else if (sortKey === "priority") {
      result = priorityOrder.indexOf(a.priority) - priorityOrder.indexOf(b.priority);
    } else if (sortKey === "due_date") {
      result = (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999");
    }
    return sortDir === "asc" ? result : -result;
  });

  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>
              <button
                type="button"
                className="hover:text-foreground"
                onClick={() => toggleSort("title")}
              >
                Título
              </button>
            </TableHead>
            <TableHead>
              <button
                type="button"
                className="hover:text-foreground"
                onClick={() => toggleSort("status")}
              >
                Status
              </button>
            </TableHead>
            <TableHead>
              <button
                type="button"
                className="hover:text-foreground"
                onClick={() => toggleSort("priority")}
              >
                Prioridade
              </button>
            </TableHead>
            <TableHead>Responsável</TableHead>
            <TableHead>
              <button
                type="button"
                className="hover:text-foreground"
                onClick={() => toggleSort("due_date")}
              >
                Prazo
              </button>
            </TableHead>
            <TableHead className="w-10" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {sorted.map((task) => {
            const status = statusById.get(task.status_id ?? "");
            const overdue = isOverdue(task.due_date, task.closed_at);
            const priority = priorityMeta(task.priority);
            return (
              <TableRow key={task.id} className="cursor-pointer" onClick={() => onOpen(task.id)}>
                <TableCell className="font-medium">{task.title}</TableCell>
                <TableCell>
                  <Badge variant="outline">{status?.name ?? "-"}</Badge>
                </TableCell>
                <TableCell>
                  <Badge variant="outline" className={cn("border-transparent", priority.className)}>
                    {priority.label}
                  </Badge>
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {task.assignee_name ?? ""}
                </TableCell>
                <TableCell className={overdue ? "font-medium text-red-500" : "text-muted-foreground"}>
                  {formatDate(task.due_date)}
                </TableCell>
                <TableCell onClick={(e) => e.stopPropagation()}>
                  <TimerToggleButton
                    taskId={task.id}
                    boardId={boardId}
                    isRunning={runningTaskId === task.id}
                  />
                </TableCell>
              </TableRow>
            );
          })}
          {sorted.length === 0 ? (
            <TableRow>
              <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                Nenhuma entrega encontrada.
              </TableCell>
            </TableRow>
          ) : null}
        </TableBody>
      </Table>
    </div>
  );
}

export function BoardView({
  board,
  statuses,
  tasks,
  allProfiles,
  assignableProfiles,
  memberIds,
  isOwner,
  currentUserId,
  clientSlug,
  subtasksByParent,
  checklistsByTask,
  commentsByTask,
  attachmentsByTask,
  timeEntriesByTask,
  timeTotalsByTask,
  runningTaskId,
  profilesById,
  initialTaskId,
}: {
  board: { id: string; name: string; type: string };
  statuses: BoardStatus[];
  tasks: TaskWithMeta[];
  allProfiles: ProfileLite[];
  assignableProfiles: ProfileLite[];
  memberIds: string[];
  isOwner: boolean;
  currentUserId: string;
  clientSlug: string | null;
  subtasksByParent: Record<string, Task[]>;
  checklistsByTask: Record<string, Checklist[]>;
  commentsByTask: Record<string, (Comment & { author_name: string })[]>;
  attachmentsByTask: Record<string, Attachment[]>;
  timeEntriesByTask: Record<string, TimeEntry[]>;
  timeTotalsByTask: Record<string, number>;
  runningTaskId: string | null;
  profilesById: Record<string, string>;
  initialTaskId: string | null;
}) {
  const router = useRouter();
  const pathname = usePathname();

  const [view, setView] = useState<"kanban" | "lista">("kanban");
  const [assigneeFilter, setAssigneeFilter] = useState<string>(ALL);
  const [priorityFilter, setPriorityFilter] = useState<string>(ALL);
  const [search, setSearch] = useState("");
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(initialTaskId);
  const [prevInitialTaskId, setPrevInitialTaskId] = useState(initialTaskId);

  // Segue o deep link ?task= quando ele muda por navegacao externa (ex.: link
  // vindo da ficha do cliente), sem recorrer a useEffect.
  if (initialTaskId !== prevInitialTaskId) {
    setPrevInitialTaskId(initialTaskId);
    setSelectedTaskId(initialTaskId);
  }

  function openTask(id: string) {
    setSelectedTaskId(id);
    router.replace(`${pathname}?task=${id}`, { scroll: false });
  }

  function closeTask() {
    setSelectedTaskId(null);
    router.replace(pathname, { scroll: false });
  }

  const allTasks = useMemo(
    () => [...tasks, ...Object.values(subtasksByParent).flat()],
    [tasks, subtasksByParent]
  );

  const selectedTask = selectedTaskId
    ? (allTasks.find((t) => t.id === selectedTaskId) as (Task | TaskWithMeta) | undefined)
    : undefined;

  const filteredTasks = tasks.filter((t) => {
    if (assigneeFilter === MINE && t.assignee_id !== currentUserId) return false;
    if (assigneeFilter !== ALL && assigneeFilter !== MINE && t.assignee_id !== assigneeFilter) {
      return false;
    }
    if (priorityFilter !== ALL && t.priority !== priorityFilter) return false;
    if (search.trim() && !t.title.toLowerCase().includes(search.trim().toLowerCase())) {
      return false;
    }
    return true;
  });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Link
          href="/entregas"
          className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          Voltar para Entregas
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-lg font-semibold tracking-tight">{board.name}</h1>
          <div className="flex flex-wrap items-center gap-2">
            {clientSlug ? (
              <Button size="sm" variant="outline" render={<Link href={`/clientes/${clientSlug}`} />}>
                Ver cliente
              </Button>
            ) : null}
            {isOwner ? (
              <>
                <ManageStatusesDialog boardId={board.id} statuses={statuses} />
                <ManageMembersDialog
                  boardId={board.id}
                  allProfiles={allProfiles}
                  memberIds={memberIds}
                />
              </>
            ) : null}
            <div className="flex rounded-full border border-border bg-card p-1">
              <button
                type="button"
                onClick={() => setView("kanban")}
                className={cn(
                  "flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors",
                  view === "kanban"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <KanbanSquare className="size-3.5" />
                Kanban
              </button>
              <button
                type="button"
                onClick={() => setView("lista")}
                className={cn(
                  "flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors",
                  view === "lista"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <TableProperties className="size-3.5" />
                Lista
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-56">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar entrega..."
            className="pl-8"
          />
        </div>
        <Select
          items={[
            { value: ALL, label: "Todos os responsáveis" },
            { value: MINE, label: "Só minhas" },
            ...assignableProfiles.map((p) => ({ value: p.user_id, label: p.name })),
          ]}
          value={assigneeFilter}
          onValueChange={(v) => setAssigneeFilter(String(v))}
        >
          <SelectTrigger size="sm" className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Todos os responsáveis</SelectItem>
            <SelectItem value={MINE}>Só minhas</SelectItem>
            {assignableProfiles.map((p) => (
              <SelectItem key={p.user_id} value={p.user_id}>
                {p.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          items={[
            { value: ALL, label: "Todas prioridades" },
            ...TASK_PRIORITIES.map((p) => ({ value: p.value, label: p.label })),
          ]}
          value={priorityFilter}
          onValueChange={(v) => setPriorityFilter(String(v))}
        >
          <SelectTrigger size="sm" className="w-36">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Todas prioridades</SelectItem>
            {TASK_PRIORITIES.map((p) => (
              <SelectItem key={p.value} value={p.value}>
                {p.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {view === "kanban" ? (
        <Kanban
          boardId={board.id}
          statuses={statuses}
          tasks={filteredTasks}
          onOpen={openTask}
          runningTaskId={runningTaskId}
        />
      ) : (
        <TaskListView
          tasks={filteredTasks}
          statuses={statuses}
          onOpen={openTask}
          boardId={board.id}
          runningTaskId={runningTaskId}
        />
      )}

      <Dialog open={Boolean(selectedTask)} onOpenChange={(open) => !open && closeTask()}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto sm:max-w-2xl">
          <DialogHeader className="sr-only">
            <DialogTitle>{selectedTask?.title ?? "Tarefa"}</DialogTitle>
          </DialogHeader>
          {selectedTask ? (
            <TaskModal
              key={selectedTask.id}
              task={selectedTask}
              boardId={board.id}
              statuses={statuses}
              assignableProfiles={assignableProfiles}
              isOwner={isOwner}
              currentUserId={currentUserId}
              subtasks={subtasksByParent[selectedTask.id] ?? []}
              checklists={checklistsByTask[selectedTask.id] ?? []}
              comments={commentsByTask[selectedTask.id] ?? []}
              attachments={attachmentsByTask[selectedTask.id] ?? []}
              timeEntries={timeEntriesByTask[selectedTask.id] ?? []}
              timeEntriesTotalMs={timeTotalsByTask[selectedTask.id] ?? 0}
              runningTaskId={runningTaskId}
              profilesById={profilesById}
              onClose={closeTask}
              onOpenTask={openTask}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

// Reexport para uso em outros arquivos que só precisam do tipo de membro.
export type { BoardMember };
