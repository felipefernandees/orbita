import Link from "next/link";
import { KanbanSquare } from "lucide-react";
import { StatCard } from "@/components/shared/stat-card";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import type { ClientDeliveryCount } from "@/lib/entregas-meta";

/**
 * Overview operacional de Entregas: total aberto / no prazo / atrasado, e
 * lista por cliente com contagens. Owner ve todos os clientes; collaborator
 * so os que participa (ja escopado na query, ops_is_board_member via RLS).
 */
export function EntregasOverview({
  totals,
  perClient,
}: {
  totals: { open: number; overdue: number; onTime: number };
  perClient: ClientDeliveryCount[];
}) {
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Entregas abertas" value={totals.open} />
        <StatCard label="No prazo" value={totals.onTime} tone="success" />
        <StatCard label="Atrasadas" value={totals.overdue} tone={totals.overdue > 0 ? "danger" : undefined} />
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-xs font-medium text-muted-foreground">Por cliente</span>
        {perClient.length === 0 ? (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
              <KanbanSquare className="size-8 text-muted-foreground" />
              <p className="text-sm font-medium">Nenhuma entrega por aqui ainda</p>
              <p className="max-w-sm text-sm text-muted-foreground">
                Você verá os clientes em que for adicionado como membro.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {perClient.map((c) => (
              <Link key={c.boardId} href={`/entregas/${c.boardId}`} className="block">
                <Card className="transition-colors hover:border-ring/40">
                  <CardContent className="flex flex-col gap-1.5 p-3">
                    <span className="text-sm font-medium leading-tight">{c.clientName}</span>
                    <div className="flex items-center gap-1.5">
                      <Badge variant="outline">
                        {c.open === 0
                          ? "Nenhuma entrega aberta"
                          : c.open === 1
                            ? "1 entrega aberta"
                            : `${c.open} entregas abertas`}
                      </Badge>
                      {c.overdue > 0 ? (
                        <Badge variant="outline" className="border-transparent bg-red-500/15 text-red-500">
                          {c.overdue} atrasada{c.overdue > 1 ? "s" : ""}
                        </Badge>
                      ) : null}
                    </div>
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
