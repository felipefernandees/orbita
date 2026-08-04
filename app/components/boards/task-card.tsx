"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { CheckSquare, ListChecks, MessageSquare } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDate } from "@/lib/format";
import { initials, isOverdue, priorityMeta, type TaskWithMeta } from "@/lib/boards-meta";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { TimerToggleButton } from "@/components/time/timer-toggle-button";

export function TaskCard({
  task,
  boardId,
  onOpen,
  isTimerRunning,
}: {
  task: TaskWithMeta;
  boardId: string;
  onOpen: (taskId: string) => void;
  isTimerRunning: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: task.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const overdue = isOverdue(task.due_date, task.closed_at);
  const priority = priorityMeta(task.priority);

  return (
    <Card
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      onClick={() => onOpen(task.id)}
      className={cn(
        "cursor-pointer touch-manipulation gap-2 p-3 transition-colors hover:border-ring/40",
        isDragging ? "opacity-50" : ""
      )}
    >
      <div className="flex flex-col gap-2">
        <div className="flex items-start justify-between gap-2">
          <span className="text-sm font-medium leading-tight">{task.title}</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="outline" className={cn("border-transparent", priority.className)}>
            {priority.label}
          </Badge>
          {task.due_date ? (
            <span
              className={cn(
                "text-xs",
                overdue ? "font-medium text-red-500" : "text-muted-foreground"
              )}
            >
              {formatDate(task.due_date)}
            </span>
          ) : null}
        </div>
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <div className="flex items-center gap-2.5 text-xs text-muted-foreground">
            {task.subtasks_total > 0 ? (
              <span className="flex items-center gap-1">
                <CheckSquare className="size-3" />
                {task.subtasks_done}/{task.subtasks_total}
              </span>
            ) : null}
            {task.checklist_total > 0 ? (
              <span className="flex items-center gap-1">
                <ListChecks className="size-3" />
                {task.checklist_done}/{task.checklist_total}
              </span>
            ) : null}
            {task.comments_count > 0 ? (
              <span className="flex items-center gap-1">
                <MessageSquare className="size-3" />
                {task.comments_count}
              </span>
            ) : null}
          </div>
          <div className="flex items-center gap-1">
            <TimerToggleButton taskId={task.id} boardId={boardId} isRunning={isTimerRunning} />
            {task.assignee_name ? (
              <Avatar size="sm" title={task.assignee_name}>
                <AvatarFallback>{initials(task.assignee_name)}</AvatarFallback>
              </Avatar>
            ) : null}
          </div>
        </div>
      </div>
    </Card>
  );
}
