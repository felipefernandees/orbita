"use client";

import { useRef, useTransition } from "react";
import { toast } from "sonner";
import { Download, Eye, EyeOff, FileText, Trash2, Upload } from "lucide-react";
import type { Attachment, ContractFile } from "@/lib/clients-meta";
import { formatDate, formatFileSize } from "@/lib/format";
import {
  deleteAttachmentAction,
  deleteContractAction,
  getAttachmentUrlAction,
  getContractUrlAction,
  toggleAttachmentVisibleAction,
  uploadAttachmentAction,
  uploadContractAction,
} from "@/lib/actions/files";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

function UploadButton({
  clientId,
  slug,
  variant,
}: {
  clientId: string;
  slug: string;
  variant: "attachment" | "contract";
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isPending, startTransition] = useTransition();

  function handleFile(file: File | undefined) {
    if (!file) return;
    const formData = new FormData();
    formData.set("file", file);
    formData.set("clientId", clientId);
    formData.set("slug", slug);

    startTransition(async () => {
      const action =
        variant === "attachment" ? uploadAttachmentAction : uploadContractAction;
      const result = await action(formData);
      if (result.error) {
        toast.error(result.error);
      } else {
        toast.success(
          variant === "attachment" ? "Arquivo enviado." : "Contrato enviado."
        );
      }
      if (inputRef.current) inputRef.current.value = "";
    });
  }

  return (
    <>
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
        {isPending
          ? "Enviando..."
          : variant === "attachment"
            ? "Enviar arquivo"
            : "Enviar contrato"}
      </Button>
    </>
  );
}

function FileRow({
  name,
  size,
  createdAt,
  onDownload,
  onDelete,
  visibleToClient,
  onToggleVisible,
}: {
  name: string;
  size: number | null;
  createdAt: string | null;
  onDownload: () => Promise<{ error?: string; url?: string }>;
  onDelete: () => Promise<{ error?: string }>;
  visibleToClient?: boolean;
  onToggleVisible?: () => Promise<{ error?: string }>;
}) {
  const [isPending, startTransition] = useTransition();

  function toggleVisible() {
    if (!onToggleVisible) return;
    startTransition(async () => {
      const result = await onToggleVisible();
      if (result.error) toast.error(result.error);
    });
  }

  function download() {
    startTransition(async () => {
      const result = await onDownload();
      if (result.error || !result.url) {
        toast.error(result.error ?? "Erro ao gerar o link.");
        return;
      }
      window.open(result.url, "_blank", "noopener,noreferrer");
    });
  }

  function remove() {
    startTransition(async () => {
      const result = await onDelete();
      if (result.error) toast.error(result.error);
      else toast.success("Arquivo removido.");
    });
  }

  return (
    <div className="group flex items-center gap-3 rounded-md border border-border px-3 py-2">
      <FileText className="size-4 shrink-0 text-muted-foreground" />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium">{name}</span>
        <span className="text-xs text-muted-foreground">
          {formatFileSize(size)}
          {createdAt ? ` · ${formatDate(createdAt)}` : ""}
        </span>
      </div>
      <div className="flex items-center gap-1">
        {onToggleVisible ? (
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            title={
              visibleToClient
                ? "Visível para o cliente no portal (clique para ocultar)"
                : "Oculto no portal do cliente (clique para exibir)"
            }
            disabled={isPending}
            onClick={toggleVisible}
            className={visibleToClient ? "text-primary" : "text-muted-foreground"}
          >
            {visibleToClient ? <Eye /> : <EyeOff />}
          </Button>
        ) : null}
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

export function ClientFiles({
  clientId,
  slug,
  attachments,
  contracts,
  isOwner,
}: {
  clientId: string;
  slug: string;
  attachments: Attachment[];
  contracts: ContractFile[];
  isOwner: boolean;
}) {
  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-col gap-1">
              <CardTitle className="text-sm">Arquivos</CardTitle>
              <CardDescription>
                Anexos gerais do cliente (bucket privado, download por link
                assinado). O olho libera o arquivo no portal do cliente.
              </CardDescription>
            </div>
            <UploadButton clientId={clientId} slug={slug} variant="attachment" />
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {attachments.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">
              Nenhum arquivo enviado ainda.
            </p>
          ) : (
            attachments.map((attachment) => (
              <FileRow
                key={attachment.id}
                name={attachment.filename}
                size={attachment.size}
                createdAt={attachment.created_at}
                onDownload={() =>
                  getAttachmentUrlAction({ attachmentId: attachment.id })
                }
                onDelete={() =>
                  deleteAttachmentAction({ attachmentId: attachment.id, slug })
                }
                visibleToClient={attachment.visible_to_client}
                onToggleVisible={() =>
                  toggleAttachmentVisibleAction({
                    attachmentId: attachment.id,
                    slug,
                    visibleToClient: !attachment.visible_to_client,
                  })
                }
              />
            ))
          )}
        </CardContent>
      </Card>

      {isOwner ? (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-col gap-1">
                <CardTitle className="text-sm">Contratos</CardTitle>
                <CardDescription>
                  Bucket exclusivo de owners. Colaboradores não têm acesso.
                </CardDescription>
              </div>
              <UploadButton clientId={clientId} slug={slug} variant="contract" />
            </div>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {contracts.length === 0 ? (
              <p className="py-4 text-center text-sm text-muted-foreground">
                Nenhum contrato enviado ainda.
              </p>
            ) : (
              contracts.map((contract) => (
                <FileRow
                  key={contract.path}
                  name={contract.name}
                  size={contract.size}
                  createdAt={contract.created_at}
                  onDownload={() => getContractUrlAction({ path: contract.path })}
                  onDelete={() =>
                    deleteContractAction({ path: contract.path, slug })
                  }
                />
              ))
            )}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
