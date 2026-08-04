"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { CheckCircle2, RotateCcw, Webhook, UserRound } from "lucide-react";
import { formatDateTime } from "@/lib/format";
import { alertSourceLabel, type Alert } from "@/lib/alerts-meta";
import { resolveAlertAction, reopenAlertAction } from "@/lib/actions/alertas";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

function AlertRow({ alert, clientSlug }: { alert: Alert; clientSlug: string }) {
  const [isPending, startTransition] = useTransition();

  function resolve() {
    startTransition(async () => {
      const result = await resolveAlertAction({ alertId: alert.id, clientSlug });
      if (result.error) toast.error(result.error);
    });
  }

  function reopen() {
    startTransition(async () => {
      const result = await reopenAlertAction({ alertId: alert.id, clientSlug });
      if (result.error) toast.error(result.error);
    });
  }

  const resolved = alert.status === "resolvido";

  return (
    <Card size="sm" className={resolved ? "opacity-70" : undefined}>
      <CardContent className="flex flex-col gap-2 p-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-col gap-0.5">
            <span className="text-sm font-medium leading-tight">{alert.title}</span>
            {alert.flow_name ? (
              <span className="text-xs text-muted-foreground">{alert.flow_name}</span>
            ) : null}
          </div>
          <Badge variant="outline" className="shrink-0 gap-1 text-xs">
            {alert.source === "webhook" ? (
              <Webhook className="size-3" />
            ) : (
              <UserRound className="size-3" />
            )}
            {alertSourceLabel(alert.source)}
          </Badge>
        </div>
        {alert.description ? (
          <p className="text-sm text-muted-foreground">{alert.description}</p>
        ) : null}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <span className="text-xs text-muted-foreground">
            Aberto em {formatDateTime(alert.created_at)}
            {resolved && alert.resolved_at ? ` · Resolvido em ${formatDateTime(alert.resolved_at)}` : ""}
          </span>
          {resolved ? (
            <Button type="button" size="xs" variant="outline" disabled={isPending} onClick={reopen}>
              <RotateCcw data-icon="inline-start" />
              Reabrir
            </Button>
          ) : (
            <Button type="button" size="xs" disabled={isPending} onClick={resolve}>
              <CheckCircle2 data-icon="inline-start" />
              Marcar como resolvido
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export function AlertList({
  alerts,
  clientSlug,
}: {
  alerts: Alert[];
  clientSlug: string;
}) {
  const open = alerts.filter((a) => a.status === "aberto");
  const resolved = alerts.filter((a) => a.status === "resolvido");

  if (alerts.length === 0) {
    return (
      <Card className="border-dashed">
        <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
          <CheckCircle2 className="size-8 text-emerald-500" />
          <p className="text-sm font-medium">Nenhum alerta registrado</p>
          <p className="max-w-sm text-sm text-muted-foreground">
            Fluxo saudável, ou ainda sem histórico. Cadastre manualmente ou aguarde a automação.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {open.length > 0 ? (
        <div className="flex flex-col gap-2">
          <span className="text-xs font-medium text-muted-foreground">
            Abertos ({open.length})
          </span>
          <div className="flex flex-col gap-2">
            {open.map((a) => (
              <AlertRow key={a.id} alert={a} clientSlug={clientSlug} />
            ))}
          </div>
        </div>
      ) : null}
      {resolved.length > 0 ? (
        <div className="flex flex-col gap-2">
          <span className="text-xs font-medium text-muted-foreground">
            Resolvidos ({resolved.length})
          </span>
          <div className="flex flex-col gap-2">
            {resolved.map((a) => (
              <AlertRow key={a.id} alert={a} clientSlug={clientSlug} />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
