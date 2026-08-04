"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Play, Square } from "lucide-react";
import { startTimerAction, stopTimerAction } from "@/lib/actions/time-entries";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Botao de play/stop rapido usado no card do kanban e nas linhas da visao
 * lista do board. Sem prompt de descricao (acao rapida): para adicionar uma
 * descricao ao parar, use o timer do header ou a secao Horas do modal.
 */
export function TimerToggleButton({
  taskId,
  boardId,
  isRunning,
  size = "icon-xs",
}: {
  taskId: string;
  boardId: string;
  isRunning: boolean;
  size?: "icon-xs" | "icon-sm";
}) {
  const [isPending, startTransition] = useTransition();

  function toggle(e: React.MouseEvent) {
    e.stopPropagation();
    startTransition(async () => {
      const result = isRunning
        ? await stopTimerAction({ boardId })
        : await startTimerAction({ taskId, boardId });
      if (result.error) toast.error(result.error);
      else if (!isRunning) toast.success("Timer iniciado.");
    });
  }

  return (
    <Button
      type="button"
      size={size}
      variant="ghost"
      title={isRunning ? "Parar timer" : "Iniciar timer"}
      disabled={isPending}
      onClick={toggle}
      onPointerDown={(e) => e.stopPropagation()}
      className={cn(isRunning ? "text-brand-foreground hover:text-brand-foreground dark:text-brand dark:hover:text-brand" : "")}
    >
      {isRunning ? <Square className="fill-current" /> : <Play />}
    </Button>
  );
}
