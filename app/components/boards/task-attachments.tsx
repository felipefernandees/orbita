"use client";

import { useRef, useTransition } from "react";
import { toast } from "sonner";
import { Download, FileText, Trash2, Upload } from "lucide-react";
import type { Attachment } from "@/lib/clients-meta";
import { formatDate, formatFileSize } from "@/lib/format";
import {
  deleteTaskAttachmentAction,
  getAttachmentUrlAction,
  uploadTaskAttachmentAction,
} from "@/lib/actions/files";
import { Button } from "@/components/ui/button";

function FileRow({
  attachment,
  boardId,
}: {
  attachment: Attachment;
  boardId: string;
}) {
  const [isPending, startTransition] = useTransition();

  function download() {
    startTransition(async () => {
      const result = await getAttachmentUrlAction({ attachmentId: attachment.id });
      if (result.error || !result.url) {
        toast.error(result.error ?? "Erro ao gerar o link.");
        return;
      }
      window.open(result.url, "_blank", "noopener,noreferrer");
    });
  }

  function remove() {
    startTransition(async () => {
      const result = await deleteTaskAttachmentAction({
        attachmentId: attachment.id,
        boardId,
      });
      if (result.error) toast.error(result.error);
      else toast.success("Arquivo removido.");
    });
  }

  return (
    <div className="group flex items-center gap-3 rounded-md border border-border px-3 py-2">
      <FileText className="size-4 shrink-0 text-muted-foreground" />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium">{attachment.filename}</span>
        <span className="text-xs text-muted-foreground">
          {formatFileSize(attachment.size)}
          {attachment.created_at ? ` · ${formatDate(attachment.created_at)}` : ""}
        </span>
      </div>
      <div className="flex items-center gap-1">
        <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          title="Baixar"
          disabled={isPending}
          onClick={download}
        >
          <Download />
        </Button>
        <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          title="Remover"
          disabled={isPending}
          onClick={remove}
        >
          <Trash2 />
        </Button>
      </div>
    </div>
  );
}

export function TaskAttachments({
  taskId,
  boardId,
  attachments,
}: {
  taskId: string;
  boardId: string;
  attachments: Attachment[];
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isPending, startTransition] = useTransition();

  function handleFile(file: File | undefined) {
    if (!file) return;
    const formData = new FormData();
    formData.set("file", file);
    formData.set("taskId", taskId);
    formData.set("boardId", boardId);

    startTransition(async () => {
      const result = await uploadTaskAttachmentAction(formData);
      if (result.error) toast.error(result.error);
      else toast.success("Arquivo enviado.");
      if (inputRef.current) inputRef.current.value = "";
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium">Anexos</span>
        <input
          ref={inputRef}
          type="file"
          className="hidden"
          onChange={(e) => handleFile(e.target.files?.[0])}
        />
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={isPending}
          onClick={() => inputRef.current?.click()}
        >
          <Upload data-icon="inline-start" />
          {isPending ? "Enviando..." : "Enviar arquivo"}
        </Button>
      </div>
      {attachments.length === 0 ? (
        <p className="py-2 text-sm text-muted-foreground">Nenhum anexo ainda.</p>
      ) : (
        <div className="flex flex-col gap-2">
          {attachments.map((attachment) => (
            <FileRow key={attachment.id} attachment={attachment} boardId={boardId} />
          ))}
        </div>
      )}
    </div>
  );
}
