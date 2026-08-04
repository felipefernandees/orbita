/**
 * Metadados compartilhados do modulo Boards + Tarefas: tipos de board,
 * prioridades de tarefa e os tipos usados em paginas e componentes.
 */

// Import de tipo apenas (apagado na compilacao): Checklist/Attachment sao
// genericos (client_id ou task_id) e vivem em clients-meta.ts desde o Sprint 1.
import type { Checklist, Attachment } from "@/lib/clients-meta";

export const BOARD_TYPES = [
  { value: "cliente", label: "Clientes" },
  { value: "interno", label: "Interno" },
  { value: "conteudo", label: "Conteúdo" },
  { value: "crm", label: "CRM" },
  { value: "outro", label: "Outros" },
] as const;

export type BoardType = (typeof BOARD_TYPES)[number]["value"];

export const BOARD_TYPE_VALUES = BOARD_TYPES.map((t) => t.value) as [
  BoardType,
  ...BoardType[],
];

/** Tipos disponiveis na criacao manual de board: boards de cliente nascem so pelo fluxo de Clientes. */
export const CREATABLE_BOARD_TYPES = BOARD_TYPES.filter(
  (t) => t.value !== "cliente"
);
export const CREATABLE_BOARD_TYPE_VALUES = CREATABLE_BOARD_TYPES.map(
  (t) => t.value
) as [BoardType, ...BoardType[]];

export function boardTypeLabel(type: string): string {
  return BOARD_TYPES.find((t) => t.value === type)?.label ?? type;
}

export const TASK_PRIORITIES = [
  { value: "urgente", label: "Urgente", className: "bg-red-500/15 text-red-500" },
  { value: "alta", label: "Alta", className: "bg-orange-500/15 text-orange-500" },
  { value: "media", label: "Normal", className: "bg-sky-500/15 text-sky-500" },
  { value: "baixa", label: "Baixa", className: "bg-slate-500/15 text-slate-400" },
] as const;

export type TaskPriority = (typeof TASK_PRIORITIES)[number]["value"];

export const TASK_PRIORITY_VALUES = TASK_PRIORITIES.map((p) => p.value) as [
  TaskPriority,
  ...TaskPriority[],
];

export function priorityMeta(priority: string) {
  return (
    TASK_PRIORITIES.find((p) => p.value === priority) ?? {
      value: priority,
      label: priority,
      className: "bg-muted text-muted-foreground",
    }
  );
}

export const STATUS_GROUP_VALUES = ["open", "active", "done", "closed"] as const;
export type StatusGroup = (typeof STATUS_GROUP_VALUES)[number];

/** Statuses padrao criados junto com todo board novo (cliente ou generico). */
export const DEFAULT_BOARD_STATUSES = [
  { name: "A fazer", color: "#94a3b8", sort: 0, group_kind: "open" },
  { name: "Em progresso", color: "#3b82f6", sort: 1, group_kind: "active" },
  { name: "Em revisão", color: "#f59e0b", sort: 2, group_kind: "active" },
  { name: "Finalizado", color: "#22c55e", sort: 3, group_kind: "done" },
  { name: "Cancelado", color: "#71717a", sort: 4, group_kind: "closed" },
] as const;

/** Linhas prontas para insert em ops_board_statuses de um board novo (cliente ou generico). */
export function defaultBoardStatusRows(boardId: string) {
  return DEFAULT_BOARD_STATUSES.map((s) => ({
    board_id: boardId,
    name: s.name,
    color: s.color,
    sort: s.sort,
    group_kind: s.group_kind,
  }));
}

export type Board = {
  id: string;
  name: string;
  type: BoardType;
  client_id: string | null;
  archived: boolean;
  created_at: string;
  updated_at: string;
};

export type BoardStatus = {
  id: string;
  board_id: string;
  name: string;
  color: string | null;
  sort: number;
  group_kind: StatusGroup;
};

export type BoardMember = {
  board_id: string;
  user_id: string;
  added_at: string;
};

export type ProfileLite = {
  user_id: string;
  name: string;
  email: string;
  role: "owner" | "collaborator";
};

export type Task = {
  id: string;
  board_id: string;
  title: string;
  description: string | null;
  status_id: string | null;
  priority: TaskPriority;
  due_date: string | null;
  start_date: string | null;
  assignee_id: string | null;
  parent_task_id: string | null;
  sort: number;
  visible_to_client: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  closed_at: string | null;
};

export type Comment = {
  id: string;
  task_id: string;
  author_id: string;
  body: string;
  created_at: string;
};

/** Tarefa com metadados calculados no servidor para renderizar o card do kanban/lista. */
export type TaskWithMeta = Task & {
  assignee_name: string | null;
  subtasks_total: number;
  subtasks_done: number;
  checklist_total: number;
  checklist_done: number;
  comments_count: number;
};

export type TaskDetail = Task & {
  subtasks: Task[];
  comments: (Comment & { author_name: string })[];
  checklists: Checklist[];
  attachments: Attachment[];
};

export function initials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

export function isOverdue(dueDate: string | null, closedAt: string | null): boolean {
  if (!dueDate || closedAt) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const due = new Date(`${dueDate}T00:00:00`);
  return due < today;
}

export type DueFilter = "atrasadas" | "hoje" | "semana";

/** Compara devido a data local (sem hora) contra hoje, usado nos filtros de vencimento. */
export function matchesDueFilter(
  dueDate: string | null,
  closedAt: string | null,
  filter: DueFilter
): boolean {
  if (!dueDate) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const due = new Date(`${dueDate}T00:00:00`);

  if (filter === "atrasadas") return due < today && !closedAt;
  if (filter === "hoje") return due.getTime() === today.getTime();

  const weekEnd = new Date(today);
  weekEnd.setDate(weekEnd.getDate() + 7);
  return due >= today && due <= weekEnd;
}
