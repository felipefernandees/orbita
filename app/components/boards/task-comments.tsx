"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Pencil, Send, Trash2, X } from "lucide-react";
import type { Comment } from "@/lib/boards-meta";
import { initials } from "@/lib/boards-meta";
import { formatDateTime } from "@/lib/format";
import {
  createCommentAction,
  deleteCommentAction,
  updateCommentAction,
} from "@/lib/actions/comments";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

type CommentWithAuthor = Comment & { author_name: string };

function CommentRow({
  comment,
  boardId,
  isOwnComment,
}: {
  comment: CommentWithAuthor;
  boardId: string;
  isOwnComment: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [body, setBody] = useState(comment.body);
  const [isPending, startTransition] = useTransition();

  function save() {
    const trimmed = body.trim();
    if (!trimmed || trimmed === comment.body) {
      setEditing(false);
      setBody(comment.body);
      return;
    }
    startTransition(async () => {
      const result = await updateCommentAction({
        commentId: comment.id,
        boardId,
        body: trimmed,
      });
      if (result.error) toast.error(result.error);
      setEditing(false);
    });
  }

  function remove() {
    startTransition(async () => {
      const result = await deleteCommentAction({ commentId: comment.id, boardId });
      if (result.error) toast.error(result.error);
    });
  }

  return (
    <div className="group flex items-start gap-2.5">
      <Avatar size="sm">
        <AvatarFallback>{initials(comment.author_name)}</AvatarFallback>
      </Avatar>
      <div className="flex flex-1 flex-col gap-1">
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium">{comment.author_name}</span>
          <span className="text-xs text-muted-foreground">
            {formatDateTime(comment.created_at)}
          </span>
          {isOwnComment ? (
            <div className="ml-auto flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
              <Button
                type="button"
                size="icon-xs"
                variant="ghost"
                title="Editar"
                onClick={() => setEditing((v) => !v)}
              >
                <Pencil />
              </Button>
              <Button
                type="button"
                size="icon-xs"
                variant="ghost"
                title="Apagar"
                disabled={isPending}
                onClick={remove}
              >
                <Trash2 />
              </Button>
            </div>
          ) : null}
        </div>
        {editing ? (
          <form
            className="flex flex-col gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <Textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={2}
              autoFocus
              className="text-sm"
            />
            <div className="flex justify-end gap-1.5">
              <Button
                type="button"
                size="xs"
                variant="ghost"
                onClick={() => {
                  setEditing(false);
                  setBody(comment.body);
                }}
              >
                <X data-icon="inline-start" />
                Cancelar
              </Button>
              <Button type="submit" size="xs" disabled={isPending}>
                Salvar
              </Button>
            </div>
          </form>
        ) : (
          <p className="whitespace-pre-wrap text-sm">{comment.body}</p>
        )}
      </div>
    </div>
  );
}

export function TaskComments({
  taskId,
  boardId,
  comments,
  currentUserId,
}: {
  taskId: string;
  boardId: string;
  comments: CommentWithAuthor[];
  currentUserId: string;
}) {
  const [body, setBody] = useState("");
  const [isPending, startTransition] = useTransition();

  function submit() {
    const trimmed = body.trim();
    if (!trimmed) return;
    startTransition(async () => {
      const result = await createCommentAction({ taskId, boardId, body: trimmed });
      if (result.error) {
        toast.error(result.error);
      } else {
        setBody("");
      }
    });
  }

  const sorted = [...comments].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  );

  return (
    <div className="flex flex-col gap-4">
      {sorted.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhum comentário ainda.</p>
      ) : (
        <div className="flex flex-col gap-4">
          {sorted.map((comment) => (
            <CommentRow
              key={comment.id}
              comment={comment}
              boardId={boardId}
              isOwnComment={comment.author_id === currentUserId}
            />
          ))}
        </div>
      )}
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Escreva um comentário..."
          rows={2}
        />
        <div className="flex justify-end">
          <Button type="submit" size="sm" disabled={isPending}>
            <Send data-icon="inline-start" />
            Comentar
          </Button>
        </div>
      </form>
    </div>
  );
}
