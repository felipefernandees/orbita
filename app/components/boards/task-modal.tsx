"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Check, Eye, Pencil, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDate } from "@/lib/format";
import {
  priorityMeta,
  TASK_PRIORITIES,
  type BoardStatus,
  type Comment,
  type ProfileLite,
  type Task,
} from "@/lib/boards-meta";
import type { Attachment, Checklist } from "@/lib/clients-meta";
import type { TimeEntry } from "@/lib/time-meta";
import {
  completeTaskAction,
  createTaskAction,
  deleteTaskAction,
  updateTaskAction,
} from "@/lib/actions/tasks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ChecklistPanel } from "@/components/shared/checklist-panel";
import { TaskAttachments } from "@/components/boards/task-attachments";
import { TaskComments } from "@/components/boards/task-comments";
import { TaskTimeSection } from "@/components/boards/task-time-section";

const NONE = "none";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}

function SubtaskRow({
  subtask,
  boardId,
  statuses,
  onOpenTask,
}: {
  subtask: Task;
  boardId: string;
  statuses: BoardStatus[];
  onOpenTask: (taskId: string) => void;
}) {
  const [isPending, startTransition] = useTransition();

  function changeStatus(statusId: string) {
    startTransition(async () => {
      const result = await updateTaskAction({ taskId: subtask.id, boardId, statusId });
      if (result.error) toast.error(result.error);
    });
  }

  const status = statuses.find((s) => s.id === subtask.status_id);
  const done = status?.group_kind === "done" || status?.group_kind === "closed";

  return (
    <div className="flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-accent/40">
      <Checkbox
        checked={done}
        disabled={isPending}
        onCheckedChange={(checked) => {
          const target = checked
            ? statuses.find((s) => s.group_kind === "done" || s.group_kind === "closed")
            : statuses.find((s) => s.group_kind === "open");
          if (target) changeStatus(target.id);
        }}
      />
      <button
        type="button"
        onClick={() => onOpenTask(subtask.id)}
        className={cn(
          "flex-1 text-left text-sm hover:underline",
          done ? "text-muted-foreground line-through" : ""
        )}
      >
        {subtask.title}
      </button>
      <Select
        items={statuses.map((s) => ({ value: s.id, label: s.name }))}
        value={subtask.status_id ?? ""}
        onValueChange={(v) => changeStatus(String(v))}
      >
        <SelectTrigger size="sm" className="w-32">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {statuses.map((s) => (
            <SelectItem key={s.id} value={s.id}>
              {s.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function TaskModal({
  task,
  boardId,
  statuses,
  assignableProfiles,
  isOwner,
  currentUserId,
  subtasks,
  checklists,
  comments,
  attachments,
  timeEntries,
  timeEntriesTotalMs,
  runningTaskId,
  profilesById,
  onClose,
  onOpenTask,
}: {
  task: Task;
  boardId: string;
  statuses: BoardStatus[];
  assignableProfiles: ProfileLite[];
  isOwner: boolean;
  currentUserId: string;
  subtasks: Task[];
  checklists: Checklist[];
  comments: (Comment & { author_name: string })[];
  attachments: Attachment[];
  timeEntries: TimeEntry[];
  timeEntriesTotalMs: number;
  runningTaskId: string | null;
  profilesById: Record<string, string>;
  onClose: () => void;
  onOpenTask: (taskId: string) => void;
}) {
  // Sem sincronizacao via efeito: o board-view monta este componente com
  // key={task.id}, entao trocar de tarefa remonta o componente e reinicia
  // este estado local automaticamente (padrao recomendado pelo React).
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description ?? "");
  const [previewMode, setPreviewMode] = useState(false);
  const [newSubtask, setNewSubtask] = useState("");
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [isPending, startTransition] = useTransition();

  function saveField(patch: Parameters<typeof updateTaskAction>[0]) {
    startTransition(async () => {
      const result = await updateTaskAction(patch);
      if (result.error) toast.error(result.error);
    });
  }

  function saveTitle() {
    const trimmed = title.trim();
    if (!trimmed || trimmed === task.title) {
      setTitle(task.title);
      return;
    }
    saveField({ taskId: task.id, boardId, title: trimmed });
  }

  function saveDescription() {
    if (description === (task.description ?? "")) return;
    saveField({ taskId: task.id, boardId, description: description || null });
  }

  function addSubtask() {
    const trimmed = newSubtask.trim();
    if (!trimmed) return;
    startTransition(async () => {
      const result = await createTaskAction({
        boardId,
        parentTaskId: task.id,
        title: trimmed,
      });
      if (result.error) toast.error(result.error);
      else setNewSubtask("");
    });
  }

  function complete() {
    startTransition(async () => {
      const result = await completeTaskAction({ taskId: task.id, boardId });
      if (result.error) toast.error(result.error);
    });
  }

  function remove() {
    startTransition(async () => {
      const result = await deleteTaskAction({ taskId: task.id, boardId });
      if (result.error) {
        toast.error(result.error);
      } else {
        toast.success("Tarefa excluída.");
        onClose();
      }
    });
  }

  const subtasksDone = subtasks.filter((s) => {
    const status = statuses.find((st) => st.id === s.status_id);
    return status?.group_kind === "done" || status?.group_kind === "closed";
  }).length;

  return (
    <div className="flex flex-col gap-5">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          saveTitle();
        }}
      >
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={saveTitle}
          className="h-auto border-none px-0 text-lg font-semibold shadow-none focus-visible:ring-0"
          disabled={isPending}
        />
      </form>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Status">
          <Select
            items={statuses.map((s) => ({ value: s.id, label: s.name }))}
            value={task.status_id ?? ""}
            onValueChange={(v) =>
              saveField({ taskId: task.id, boardId, statusId: String(v) })
            }
          >
            <SelectTrigger size="sm" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {statuses.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Prioridade">
          <Select
            items={TASK_PRIORITIES.map((p) => ({ value: p.value, label: p.label }))}
            value={task.priority}
            onValueChange={(v) =>
              saveField({ taskId: task.id, boardId, priority: String(v) })
            }
          >
            <SelectTrigger size="sm" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TASK_PRIORITIES.map((p) => (
                <SelectItem key={p.value} value={p.value}>
                  {p.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Responsável">
          <Select
            items={[
              { value: NONE, label: "Sem responsável" },
              ...assignableProfiles.map((p) => ({ value: p.user_id, label: p.name })),
            ]}
            value={task.assignee_id ?? NONE}
            onValueChange={(v) =>
              saveField({
                taskId: task.id,
                boardId,
                assigneeId: v === NONE ? null : String(v),
              })
            }
          >
            <SelectTrigger size="sm" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>Sem responsável</SelectItem>
              {assignableProfiles.map((p) => (
                <SelectItem key={p.user_id} value={p.user_id}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Início">
          <Input
            type="date"
            defaultValue={task.start_date ?? ""}
            onBlur={(e) =>
              saveField({ taskId: task.id, boardId, startDate: e.target.value || null })
            }
          />
        </Field>
        <Field label="Prazo">
          <Input
            type="date"
            defaultValue={task.due_date ?? ""}
            onBlur={(e) =>
              saveField({ taskId: task.id, boardId, dueDate: e.target.value || null })
            }
          />
        </Field>
        <Field label="Visível para o cliente">
          <label className="flex h-8 items-center gap-2">
            <Checkbox
              checked={task.visible_to_client}
              onCheckedChange={(checked) =>
                saveField({
                  taskId: task.id,
                  boardId,
                  visibleToClient: checked === true,
                })
              }
            />
            <span className="text-sm text-muted-foreground">
              {task.visible_to_client ? "Sim" : "Não"}
            </span>
          </label>
        </Field>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium">Descrição</span>
          <Button
            type="button"
            size="xs"
            variant="ghost"
            onClick={() => setPreviewMode((v) => !v)}
          >
            {previewMode ? (
              <>
                <Pencil data-icon="inline-start" />
                Editar
              </>
            ) : (
              <>
                <Eye data-icon="inline-start" />
                Preview
              </>
            )}
          </Button>
        </div>
        {previewMode ? (
          <div className="min-h-16 rounded-lg border border-input px-2.5 py-2 text-sm [&_a]:underline [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_h1]:text-base [&_h1]:font-semibold [&_h2]:text-sm [&_h2]:font-semibold [&_li]:ml-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:mb-2 [&_p:last-child]:mb-0 [&_ul]:list-disc [&_ul]:pl-5">
            {description ? (
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{description}</ReactMarkdown>
            ) : (
              <span className="text-muted-foreground">Sem descrição.</span>
            )}
          </div>
        ) : (
          <Textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            onBlur={saveDescription}
            rows={5}
            placeholder="Escreva em markdown..."
          />
        )}
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">
          Subtarefas {subtasks.length > 0 ? `(${subtasksDone}/${subtasks.length})` : ""}
        </span>
        <div className="flex flex-col gap-0.5">
          {subtasks.map((sub) => (
            <SubtaskRow
              key={sub.id}
              subtask={sub}
              boardId={boardId}
              statuses={statuses}
              onOpenTask={onOpenTask}
            />
          ))}
        </div>
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            addSubtask();
          }}
        >
          <Input
            value={newSubtask}
            onChange={(e) => setNewSubtask(e.target.value)}
            placeholder="Nova subtarefa..."
            className="h-7 text-sm"
          />
          <Button type="submit" size="sm" variant="outline" disabled={isPending}>
            Adicionar
          </Button>
        </form>
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">Checklist</span>
        <ChecklistPanel
          taskId={task.id}
          boardId={boardId}
          checklists={checklists}
          showProgress={false}
          newChecklistPlaceholder="Nova checklist..."
        />
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">Anexos</span>
        <TaskAttachments taskId={task.id} boardId={boardId} attachments={attachments} />
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">Comentários</span>
        <TaskComments
          taskId={task.id}
          boardId={boardId}
          comments={comments}
          currentUserId={currentUserId}
        />
      </div>

      <TaskTimeSection
        taskId={task.id}
        boardId={boardId}
        currentUserId={currentUserId}
        isOwner={isOwner}
        totalMs={timeEntriesTotalMs}
        entries={timeEntries}
        isRunningForThisTask={runningTaskId === task.id}
        profilesById={profilesById}
      />

      <div className="flex items-center justify-between gap-2 border-t border-border pt-4">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Badge variant="outline" className={cn("border-transparent", priorityMeta(task.priority).className)}>
            {priorityMeta(task.priority).label}
          </Badge>
          {task.due_date ? <span>Prazo {formatDate(task.due_date)}</span> : null}
          {task.closed_at ? (
            <span className="text-emerald-500">Concluída em {formatDate(task.closed_at)}</span>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          {!task.closed_at ? (
            <Button type="button" size="sm" variant="outline" onClick={complete} disabled={isPending}>
              <Check data-icon="inline-start" />
              Concluir tarefa
            </Button>
          ) : null}
          {isOwner || task.created_by === currentUserId ? (
            confirmingDelete ? (
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-muted-foreground">Excluir de vez?</span>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setConfirmingDelete(false)}
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  disabled={isPending}
                  onClick={remove}
                >
                  Confirmar exclusão
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="destructive"
                onClick={() => setConfirmingDelete(true)}
              >
                <Trash2 data-icon="inline-start" />
                Excluir
              </Button>
            )
          ) : null}
        </div>
      </div>
    </div>
  );
}
