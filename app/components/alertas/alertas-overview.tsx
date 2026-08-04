import Link from "next/link";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { StatCard } from "@/components/shared/stat-card";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import type { ClientAlertCount } from "@/lib/alerts-meta";

/** Overview de saude dos fluxos (owner-only): cards + lista por cliente. */
export function AlertasOverview({
  totalAbertos,
  totalResolvidos,
  perClient,
}: {
  totalAbertos: number;
  totalResolvidos: number;
  perClient: ClientAlertCount[];
}) {
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Erros abertos" value={totalAbertos} tone={totalAbertos > 0 ? "danger" : undefined} />
        <StatCard label="Resolvidos" value={totalResolvidos} />
        <StatCard label="Clientes monitorados" value={perClient.length} />
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-xs font-medium text-muted-foreground">Saúde por cliente</span>
        {perClient.length === 0 ? (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
              <AlertTriangle className="size-8 text-muted-foreground" />
              <p className="text-sm font-medium">Nenhum cliente cadastrado ainda</p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {perClient.map((c) => (
              <Link key={c.clientId} href={`/alertas/${c.clientSlug}`} className="block">
                <Card className="transition-colors hover:border-ring/40">
                  <CardContent className="flex items-center justify-between gap-2 p-3">
                    <span className="text-sm font-medium leading-tight">{c.clientName}</span>
                    {c.open > 0 ? (
                      <Badge variant="outline" className="gap-1 border-transparent bg-red-500/15 text-red-500">
                        <AlertTriangle className="size-3" />
                        {c.open}
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="gap-1 border-transparent bg-emerald-500/15 text-emerald-500">
                        <CheckCircle2 className="size-3" />
                        OK
                      </Badge>
                    )}
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
