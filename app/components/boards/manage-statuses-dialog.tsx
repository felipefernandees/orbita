"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Plus, Settings2, Trash2 } from "lucide-react";
import type { BoardStatus, StatusGroup } from "@/lib/boards-meta";
import { STATUS_GROUP_VALUES } from "@/lib/boards-meta";
import {
  createBoardStatusAction,
  deleteBoardStatusAction,
  reorderBoardStatusesAction,
  updateBoardStatusAction,
} from "@/lib/actions/boards";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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

const GROUP_LABELS: Record<StatusGroup, string> = {
  open: "A fazer",
  active: "Em andamento",
  done: "Concluído",
  closed: "Cancelado/fechado",
};

function StatusRow({
  status,
  boardId,
  isFirst,
  isLast,
  onMove,
}: {
  status: BoardStatus;
  boardId: string;
  isFirst: boolean;
  isLast: boolean;
  onMove: (statusId: string, direction: "up" | "down") => void;
}) {
  const [name, setName] = useState(status.name);
  const [isPending, startTransition] = useTransition();

  function saveName() {
    const trimmed = name.trim();
    if (!trimmed || trimmed === status.name) {
      setName(status.name);
      return;
    }
    startTransition(async () => {
      const result = await updateBoardStatusAction({
        statusId: status.id,
        boardId,
        name: trimmed,
      });
      if (result.error) toast.error(result.error);
    });
  }

  function saveColor(color: string) {
    startTransition(async () => {
      const result = await updateBoardStatusAction({ statusId: status.id, boardId, color });
      if (result.error) toast.error(result.error);
    });
  }

  function saveGroup(groupKind: string) {
    startTransition(async () => {
      const result = await updateBoardStatusAction({
        statusId: status.id,
        boardId,
        groupKind,
      });
      if (result.error) toast.error(result.error);
    });
  }

  function remove() {
    startTransition(async () => {
      const result = await deleteBoardStatusAction({ statusId: status.id, boardId });
      if (result.error) toast.error(result.error);
    });
  }

  return (
    <div className="flex items-center gap-2 rounded-md border border-border px-2 py-1.5">
      <input
        type="color"
        value={status.color ?? "#94a3b8"}
        onChange={(e) => saveColor(e.target.value)}
        className="size-6 shrink-0 cursor-pointer rounded border border-input bg-transparent p-0.5"
        title="Cor do status"
      />
      <Input
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={saveName}
        className="h-7 flex-1 text-sm"
        disabled={isPending}
      />
      <Select
        items={STATUS_GROUP_VALUES.map((g) => ({ value: g, label: GROUP_LABELS[g] }))}
        value={status.group_kind}
        onValueChange={(v) => saveGroup(String(v))}
      >
        <SelectTrigger size="sm" className="w-36 shrink-0">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {STATUS_GROUP_VALUES.map((g) => (
            <SelectItem key={g} value={g}>
              {GROUP_LABELS[g]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <div className="flex items-center gap-0.5">
        <Button
          type="button"
          size="icon-xs"
          variant="ghost"
          disabled={isFirst}
          onClick={() => onMove(status.id, "up")}
          title="Mover para cima"
        >
          <ArrowUp />
        </Button>
        <Button
          type="button"
          size="icon-xs"
          variant="ghost"
          disabled={isLast}
          onClick={() => onMove(status.id, "down")}
          title="Mover para baixo"
        >
          <ArrowDown />
        </Button>
        <Button
          type="button"
          size="icon-xs"
          variant="ghost"
          onClick={remove}
          disabled={isPending}
          title="Remover status (só se estiver vazio)"
        >
          <Trash2 />
        </Button>
      </div>
    </div>
  );
}

function NewStatusForm({ boardId }: { boardId: string }) {
  const [name, setName] = useState("");
  const [color, setColor] = useState("#94a3b8");
  const [isPending, startTransition] = useTransition();

  function submit() {
    const trimmed = name.trim();
    if (!trimmed) return;
    startTransition(async () => {
      const result = await createBoardStatusAction({ boardId, name: trimmed, color });
      if (result.error) {
        toast.error(result.error);
      } else {
        setName("");
      }
    });
  }

  return (
    <form
      className="flex items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <input
        type="color"
        value={color}
        onChange={(e) => setColor(e.target.value)}
        className="size-6 shrink-0 cursor-pointer rounded border border-input bg-transparent p-0.5"
      />
      <Input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Novo status..."
        className="h-7 flex-1 text-sm"
      />
      <Button type="submit" size="sm" variant="outline" disabled={isPending}>
        <Plus data-icon="inline-start" />
        Adicionar
      </Button>
    </form>
  );
}

export function ManageStatusesDialog({
  boardId,
  statuses,
}: {
  boardId: string;
  statuses: BoardStatus[];
}) {
  const [open, setOpen] = useState(false);
  const ordered = [...statuses].sort((a, b) => a.sort - b.sort);

  async function handleMove(statusId: string, direction: "up" | "down") {
    const index = ordered.findIndex((s) => s.id === statusId);
    if (index < 0) return;
    const target = direction === "up" ? index - 1 : index + 1;
    if (target < 0 || target >= ordered.length) return;
    const next = [...ordered];
    [next[index], next[target]] = [next[target], next[index]];
    const result = await reorderBoardStatusesAction({
      boardId,
      order: next.map((s) => s.id),
    });
    if (result.error) toast.error(result.error);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button size="sm" variant="outline">
            <Settings2 data-icon="inline-start" />
            Statuses
          </Button>
        }
      />
      <DialogContent className="max-w-lg sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Gerenciar statuses</DialogTitle>
          <DialogDescription>
            Adicione, renomeie, recolora e reordene as colunas do board. Só é
            possível remover statuses vazios.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          {ordered.map((status, index) => (
            <StatusRow
              key={status.id}
              status={status}
              boardId={boardId}
              isFirst={index === 0}
              isLast={index === ordered.length - 1}
              onMove={handleMove}
            />
          ))}
          <div className="pt-2">
            <NewStatusForm boardId={boardId} />
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
