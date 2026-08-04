"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Clock, Square } from "lucide-react";
import { stopTimerAction } from "@/lib/actions/time-entries";
import { formatHoursMinutes } from "@/lib/time-meta";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

/**
 * Timer do cabeçalho. Um por pessoa, e agora ele pode ter começado em dois
 * lugares: numa TAREFA (tela de Entregas) ou num CHAMADO (tela de Chamados,
 * apontando suporte). Por isso o tipo virou genérico (rótulo + link) em vez de
 * carregar taskId/boardId: o widget não precisa saber de onde veio, só mostrar
 * e parar.
 */
export type RunningTimer = {
  id: string;
  startedAt: string;
  label: string;
  href: string;
};

/** Acima disto o timer provavelmente foi esquecido ligado. */
const LIMITE_SUSPEITO_MS = 8 * 60 * 60 * 1000;

function elapsedLabel(startedAtMs: number, nowMs: number): string {
  const totalSeconds = Math.max(0, Math.floor((nowMs - startedAtMs) / 1000));
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

export function TimerWidget({ running }: { running: RunningTimer | null }) {
  const [now, setNow] = useState(() => Date.now());
  const [stopDialogOpen, setStopDialogOpen] = useState(false);
  const [description, setDescription] = useState("");
  const [minutos, setMinutos] = useState("");
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (!running) return;
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [running]);

  if (!running) {
    return (
      <Button
        variant="outline"
        size="sm"
        disabled
        className="gap-2 text-muted-foreground"
      >
        <Clock className="size-4" />
        <span className="hidden sm:inline">Sem timer ativo</span>
      </Button>
    );
  }

  const inicioMs = new Date(running.startedAt).getTime();
  const decorridoMs = now - inicioMs;
  const suspeito = decorridoMs > LIMITE_SUSPEITO_MS;

  function abrirParada() {
    setMinutos(String(Math.max(1, Math.round((Date.now() - inicioMs) / 60000))));
    setStopDialogOpen(true);
  }

  function stop(corrigido: boolean) {
    startTransition(async () => {
      const result = await stopTimerAction({
        description: description.trim() || undefined,
        durationMinutes: corrigido ? Number(minutos) : undefined,
      });
      if (result.error) toast.error(result.error);
      else {
        toast.success("Timer parado.");
        setStopDialogOpen(false);
        setDescription("");
      }
    });
  }

  return (
    <>
      <div
        className={cn(
          "flex items-center gap-2 rounded-full border px-2.5 py-1",
          suspeito
            ? "border-amber-500/50 bg-amber-500/10"
            : "border-brand/30 bg-brand/10"
        )}
      >
        <span
          className={cn(
            "flex size-1.5 shrink-0 animate-pulse rounded-full",
            suspeito ? "bg-amber-500" : "bg-brand"
          )}
          aria-hidden="true"
        />
        <Link
          href={running.href}
          className="max-w-40 truncate text-xs font-medium hover:underline sm:max-w-56"
          title={running.label}
        >
          {running.label}
        </Link>
        <span className="font-mono text-xs tabular-nums text-muted-foreground">
          {elapsedLabel(inicioMs, now)}
        </span>
        <Button
          type="button"
          size="icon-xs"
          variant="ghost"
          aria-label={
            suspeito
              ? "Parar timer, que já passa de 8 horas"
              : "Parar timer e registrar o tempo"
          }
          title="Parar timer"
          onClick={abrirParada}
        >
          <Square className="fill-current" />
        </Button>
      </div>

      <Dialog open={stopDialogOpen} onOpenChange={setStopDialogOpen}>
        <DialogContent className="max-w-sm sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Parar timer</DialogTitle>
            <DialogDescription>
              {running.label} · o timer marcou {formatHoursMinutes(decorridoMs)}.
            </DialogDescription>
          </DialogHeader>

          {suspeito ? (
            <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-400">
              Passou de 8 horas rodando. Se ficou ligado sem querer, corrija o
              tempo aqui antes de registrar.
            </p>
          ) : null}

          <div className="flex flex-col gap-1.5">
            <label htmlFor="timer-minutos" className="text-sm font-medium">
              Tempo em minutos
            </label>
            <Input
              id="timer-minutos"
              inputMode="numeric"
              value={minutos}
              onChange={(e) => setMinutos(e.target.value)}
              autoFocus={suspeito}
            />
          </div>

          <Textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Descrição (opcional)..."
            rows={3}
            aria-label="Descrição do que foi feito"
          />

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => stop(false)}
              disabled={isPending}
              aria-label="Registrar exatamente o tempo que o timer marcou"
            >
              Usar o tempo do timer
            </Button>
            <Button
              type="button"
              onClick={() => stop(true)}
              disabled={isPending || !minutos.trim()}
              aria-label="Registrar o tempo corrigido"
            >
              {isPending ? "Parando..." : "Registrar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
