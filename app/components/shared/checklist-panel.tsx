"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { CornerDownRight, Eye, EyeOff, Pencil, Plus, Trash2, X } from "lucide-react";
import type { Checklist, ChecklistItem } from "@/lib/clients-meta";
import {
  createChecklistAction,
  createChecklistItemAction,
  deleteChecklistAction,
  deleteChecklistItemAction,
  renameChecklistAction,
  renameChecklistItemAction,
  setChecklistItemResponsibleAction,
  toggleChecklistItemAction,
  toggleChecklistItemVisibleAction,
} from "@/lib/actions/checklists";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";

/**
 * Componente generico de checklists: usado na ficha do cliente (Entregas,
 * clientId+slug) e no modal de tarefa (checklist da tarefa, taskId+boardId).
 * Extraido do Sprint 1 (era ClientChecklists) para reuso no Sprint 2.
 */
type Target = { clientId: string; slug: string } | { taskId: string; boardId: string };

function targetRevalidate(target: Target) {
  return "clientId" in target ? { slug: target.slug } : { boardId: target.boardId };
}

function ProgressBar({ value }: { value: number }) {
  return (
    <div className="flex items-center gap-3">
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-brand transition-all"
          style={{ width: `${value}%` }}
        />
      </div>
      <span className="w-10 text-right text-xs font-medium text-muted-foreground">
        {value}%
      </span>
    </div>
  );
}

function ItemRow({
  item,
  target,
  isChild,
  onAddChild,
  showVisibilityToggle,
}: {
  item: ChecklistItem;
  target: Target;
  isChild: boolean;
  onAddChild?: () => void;
  showVisibilityToggle?: boolean;
}) {
  const [isPending, startTransition] = useTransition();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(item.name);

  function toggle(done: boolean) {
    startTransition(async () => {
      const result = await toggleChecklistItemAction({
        itemId: item.id,
        done,
        ...targetRevalidate(target),
      });
      if (result.error) toast.error(result.error);
    });
  }

  function toggleVisible() {
    startTransition(async () => {
      const result = await toggleChecklistItemVisibleAction({
        itemId: item.id,
        visibleToClient: !item.visible_to_client,
        ...targetRevalidate(target),
      });
      if (result.error) toast.error(result.error);
    });
  }

  function toggleResponsible() {
    startTransition(async () => {
      const result = await setChecklistItemResponsibleAction({
        itemId: item.id,
        responsible: item.responsible === "cliente" ? "equipe" : "cliente",
        ...targetRevalidate(target),
      });
      if (result.error) toast.error(result.error);
    });
  }

  function rename() {
    const trimmed = name.trim();
    if (!trimmed || trimmed === item.name) {
      setEditing(false);
      setName(item.name);
      return;
    }
    startTransition(async () => {
      const result = await renameChecklistItemAction({
        itemId: item.id,
        name: trimmed,
        ...targetRevalidate(target),
      });
      if (result.error) toast.error(result.error);
      setEditing(false);
    });
  }

  function remove() {
    startTransition(async () => {
      const result = await deleteChecklistItemAction({
        itemId: item.id,
        ...targetRevalidate(target),
      });
      if (result.error) toast.error(result.error);
    });
  }

  return (
    <div
      className={
        "group flex items-center gap-2 rounded-md px-2 py-1 hover:bg-accent/40 " +
        (isChild ? "ml-7" : "")
      }
    >
      {isChild ? (
        <CornerDownRight className="size-3 shrink-0 text-muted-foreground" />
      ) : null}
      <Checkbox
        checked={item.done}
        disabled={isPending}
        onCheckedChange={(checked) => toggle(checked === true)}
      />
      {editing ? (
        <form
          className="flex flex-1 items-center gap-1"
          onSubmit={(e) => {
            e.preventDefault();
            rename();
          }}
        >
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
            className="h-6 text-sm"
          />
          <Button type="submit" size="xs" disabled={isPending}>
            Salvar
          </Button>
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            onClick={() => {
              setEditing(false);
              setName(item.name);
            }}
          >
            <X />
          </Button>
        </form>
      ) : (
        <>
          <span
            className={
              "flex-1 text-sm " +
              (item.done ? "text-muted-foreground line-through" : "")
            }
          >
            {item.name}
          </span>
          {showVisibilityToggle && item.visible_to_client ? (
            <Button
              type="button"
              size="xs"
              variant="ghost"
              title={
                item.responsible === "cliente"
                  ? "Ação do cliente: aparece em 'o que você precisa fazer' no portal (clique para passar pra equipe)"
                  : "Entrega da equipe: aparece em 'entregas em andamento' no portal (clique para passar pro cliente)"
              }
              disabled={isPending}
              onClick={toggleResponsible}
              className={
                "h-6 px-1.5 text-[11px] " +
                (item.responsible === "cliente"
                  ? "text-amber-600"
                  : "text-muted-foreground")
              }
            >
              {item.responsible === "cliente" ? "Cliente" : "Equipe"}
            </Button>
          ) : null}
          {showVisibilityToggle ? (
            <Button
              type="button"
              size="icon-xs"
              variant="ghost"
              title={
                item.visible_to_client
                  ? "Visível para o cliente no portal (clique para ocultar)"
                  : "Oculto no portal do cliente (clique para exibir)"
              }
              disabled={isPending}
              onClick={toggleVisible}
              className={item.visible_to_client ? "text-primary" : "text-muted-foreground"}
            >
              {item.visible_to_client ? <Eye /> : <EyeOff />}
            </Button>
          ) : null}
          <div className="flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
            {!isChild && onAddChild ? (
              <Button
                type="button"
                size="icon-xs"
                variant="ghost"
                title="Adicionar subitem"
                onClick={onAddChild}
              >
                <Plus />
              </Button>
            ) : null}
            <Button
              type="button"
              size="icon-xs"
              variant="ghost"
              title="Renomear"
              onClick={() => setEditing(true)}
            >
              <Pencil />
            </Button>
            <Button
              type="button"
              size="icon-xs"
              variant="ghost"
              title="Remover"
              disabled={isPending}
              onClick={remove}
            >
              <Trash2 />
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

function AddItemForm({
  checklistId,
  target,
  parentItemId,
  placeholder,
  onDone,
  autoFocus,
}: {
  checklistId: string;
  target: Target;
  parentItemId?: string | null;
  placeholder: string;
  onDone?: () => void;
  autoFocus?: boolean;
}) {
  const [name, setName] = useState("");
  const [isPending, startTransition] = useTransition();

  function submit() {
    const trimmed = name.trim();
    if (!trimmed) return;
    startTransition(async () => {
      const result = await createChecklistItemAction({
        checklistId,
        name: trimmed,
        parentItemId: parentItemId ?? null,
        ...targetRevalidate(target),
      });
      if (result.error) {
        toast.error(result.error);
      } else {
        setName("");
        onDone?.();
      }
    });
  }

  return (
    <form
      className={
        "flex items-center gap-2 " + (parentItemId ? "ml-9" : "px-2")
      }
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <Input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder={placeholder}
        className="h-7 text-sm"
        autoFocus={autoFocus}
      />
      <Button type="submit" size="sm" variant="outline" disabled={isPending}>
        Adicionar
      </Button>
      {onDone ? (
        <Button type="button" size="icon-sm" variant="ghost" onClick={onDone}>
          <X />
        </Button>
      ) : null}
    </form>
  );
}

function ChecklistCard({
  checklist,
  target,
  showVisibilityToggle,
}: {
  checklist: Checklist;
  target: Target;
  showVisibilityToggle?: boolean;
}) {
  const [isPending, startTransition] = useTransition();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(checklist.name);
  const [addingChildOf, setAddingChildOf] = useState<string | null>(null);

  const parents = checklist.items.filter((i) => !i.parent_item_id);
  const childrenByParent = new Map<string, ChecklistItem[]>();
  for (const item of checklist.items) {
    if (!item.parent_item_id) continue;
    const list = childrenByParent.get(item.parent_item_id) ?? [];
    list.push(item);
    childrenByParent.set(item.parent_item_id, list);
  }

  const total = checklist.items.length;
  const done = checklist.items.filter((i) => i.done).length;

  function rename() {
    const trimmed = name.trim();
    if (!trimmed || trimmed === checklist.name) {
      setEditing(false);
      setName(checklist.name);
      return;
    }
    startTransition(async () => {
      const result = await renameChecklistAction({
        checklistId: checklist.id,
        name: trimmed,
        ...targetRevalidate(target),
      });
      if (result.error) toast.error(result.error);
      setEditing(false);
    });
  }

  function remove() {
    startTransition(async () => {
      const result = await deleteChecklistAction({
        checklistId: checklist.id,
        ...targetRevalidate(target),
      });
      if (result.error) toast.error(result.error);
    });
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          {editing ? (
            <form
              className="flex flex-1 items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                rename();
              }}
            >
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoFocus
                className="h-7 text-sm"
              />
              <Button type="submit" size="sm" disabled={isPending}>
                Salvar
              </Button>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                onClick={() => {
                  setEditing(false);
                  setName(checklist.name);
                }}
              >
                <X />
              </Button>
            </form>
          ) : (
            <>
              <CardTitle className="text-sm">{checklist.name}</CardTitle>
              <div className="flex items-center gap-1">
                <span className="mr-1 text-xs text-muted-foreground">
                  {done}/{total}
                </span>
                <Button
                  type="button"
                  size="icon-xs"
                  variant="ghost"
                  title="Renomear checklist"
                  onClick={() => setEditing(true)}
                >
                  <Pencil />
                </Button>
                <Button
                  type="button"
                  size="icon-xs"
                  variant="ghost"
                  title="Remover checklist"
                  disabled={isPending}
                  onClick={remove}
                >
                  <Trash2 />
                </Button>
              </div>
            </>
          )}
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-1">
        {parents.map((item) => (
          <div key={item.id} className="flex flex-col gap-1">
            <ItemRow
              item={item}
              target={target}
              isChild={false}
              onAddChild={() => setAddingChildOf(item.id)}
              showVisibilityToggle={showVisibilityToggle}
            />
            {(childrenByParent.get(item.id) ?? []).map((child) => (
              <ItemRow
                key={child.id}
                item={child}
                target={target}
                isChild
                showVisibilityToggle={showVisibilityToggle}
              />
            ))}
            {addingChildOf === item.id ? (
              <AddItemForm
                checklistId={checklist.id}
                target={target}
                parentItemId={item.id}
                placeholder="Novo subitem..."
                autoFocus
                onDone={() => setAddingChildOf(null)}
              />
            ) : null}
          </div>
        ))}
        <div className="pt-1">
          <AddItemForm
            checklistId={checklist.id}
            target={target}
            placeholder="Novo item..."
          />
        </div>
      </CardContent>
    </Card>
  );
}

export function ChecklistPanel({
  checklists,
  showProgress = true,
  newChecklistPlaceholder = "Nome da nova checklist...",
  ...target
}: {
  checklists: Checklist[];
  showProgress?: boolean;
  newChecklistPlaceholder?: string;
} & Target) {
  const [newName, setNewName] = useState("");
  const [isPending, startTransition] = useTransition();
  const target2 = target as Target;
  // Toggle "visivel no portal" so faz sentido em checklists de cliente
  // (Entregas): checklists de tarefa nunca aparecem no portal (ops_portal_data
  // so le checklists com client_id preenchido).
  const showVisibilityToggle = "clientId" in target2;

  const allItems = checklists.flatMap((c) => c.items);
  const percent =
    allItems.length === 0
      ? 0
      : Math.round(
          (allItems.filter((i) => i.done).length / allItems.length) * 100
        );

  function createChecklist() {
    const trimmed = newName.trim();
    if (!trimmed) return;
    startTransition(async () => {
      const result = await createChecklistAction({
        name: trimmed,
        ...("clientId" in target2
          ? { clientId: target2.clientId, slug: target2.slug }
          : { taskId: target2.taskId, boardId: target2.boardId }),
      });
      if (result.error) {
        toast.error(result.error);
      } else {
        setNewName("");
      }
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {showProgress ? (
        <Card>
          <CardHeader className="border-b">
            <CardTitle variant="eyebrow">Progresso geral</CardTitle>
            <CardDescription>
              Percentual de itens concluídos em todas as checklists.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ProgressBar value={percent} />
          </CardContent>
        </Card>
      ) : null}

      {checklists.map((checklist) => (
        <ChecklistCard
          key={checklist.id}
          checklist={checklist}
          target={target2}
          showVisibilityToggle={showVisibilityToggle}
        />
      ))}

      <form
        className="flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          createChecklist();
        }}
      >
        <Input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder={newChecklistPlaceholder}
        />
        <Button type="submit" variant="outline" disabled={isPending}>
          <Plus data-icon="inline-start" />
          Nova checklist
        </Button>
      </form>
    </div>
  );
}
