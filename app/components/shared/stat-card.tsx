import { cn } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";

/**
 * Card de estatistica generico (label uppercase + numero grande), padrao
 * visual ja usado no Dashboard. Reusado pelos overviews de Clientes,
 * Entregas e Alertas (reformulacao v2) para nao duplicar o mesmo markup.
 */
export function StatCard({
  label,
  value,
  hint,
  tone,
  className,
}: {
  label: string;
  value: string | number;
  hint?: string;
  tone?: "danger" | "success";
  className?: string;
}) {
  return (
    <Card className={className}>
      <CardContent className="flex flex-col gap-1 p-4">
        <span className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
          {label}
        </span>
        <span
          className={cn(
            "text-2xl font-semibold tabular-nums",
            tone === "danger" ? "text-red-500" : tone === "success" ? "text-emerald-500" : ""
          )}
        >
          {value}
        </span>
        {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
      </CardContent>
    </Card>
  );
}
