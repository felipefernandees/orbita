"use client";

import { useMemo, useState } from "react";
import { formatDateTime } from "@/lib/format";
import { brDateKey, PERIOD_PRESETS, resolvePeriod, type PeriodPreset } from "@/lib/time-meta";
import { activityEntityLabel, activityVerb, type ActivityEntryView } from "@/lib/dashboard-meta";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

const ALL = "todos";

/** Log de atividades (owner-only): filtros de pessoa, entidade e periodo aplicados no cliente
 * sobre as linhas ja carregadas do servidor (mesmo padrao do log de acessos do Cofre). */
export function ActivityLogTable({ rows }: { rows: ActivityEntryView[] }) {
  const [personFilter, setPersonFilter] = useState(ALL);
  const [entityFilter, setEntityFilter] = useState(ALL);
  const [period, setPeriod] = useState<PeriodPreset | typeof ALL>(ALL);

  const personOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const r of rows) if (r.actor_id) seen.set(r.actor_id, r.actorName);
    return [...seen.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [rows]);

  const entityOptions = useMemo(() => {
    const seen = new Set<string>();
    for (const r of rows) seen.add(r.entity_type);
    return [...seen].sort();
  }, [rows]);

  const filtered = rows.filter((r) => {
    if (personFilter !== ALL && r.actor_id !== personFilter) return false;
    if (entityFilter !== ALL && r.entity_type !== entityFilter) return false;
    if (period !== ALL) {
      const range = resolvePeriod(period as PeriodPreset);
      const dayKey = brDateKey(r.at);
      if (dayKey < range.start || dayKey > range.end) return false;
    }
    return true;
  });

  const personItems = [
    { value: ALL, label: "Todas as pessoas" },
    ...personOptions.map(([value, label]) => ({ value, label })),
  ];
  const entityItems = [
    { value: ALL, label: "Todas as entidades" },
    ...entityOptions.map((value) => ({ value, label: activityEntityLabel(value) })),
  ];
  const periodItems = [
    { value: ALL, label: "Todo o período" },
    ...PERIOD_PRESETS.filter((p) => p.value !== "custom").map((p) => ({
      value: p.value,
      label: p.label,
    })),
  ];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <Select
          items={personItems}
          value={personFilter}
          onValueChange={(v) => setPersonFilter(String(v))}
        >
          <SelectTrigger size="sm" className="w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {personItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          items={entityItems}
          value={entityFilter}
          onValueChange={(v) => setEntityFilter(String(v))}
        >
          <SelectTrigger size="sm" className="w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {entityItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          items={periodItems}
          value={period}
          onValueChange={(v) => setPeriod(String(v) as PeriodPreset | typeof ALL)}
        >
          <SelectTrigger size="sm" className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {periodItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {filtered.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          Nenhuma atividade encontrada com esses filtros.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Quem</TableHead>
                <TableHead>O que</TableHead>
                <TableHead>Entidade</TableHead>
                <TableHead>Quando</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((entry) => (
                <TableRow key={entry.id}>
                  <TableCell className="font-medium">{entry.actorName}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {activityVerb(entry.entity_type, entry.action)}
                    {entry.entityName ? ` "${entry.entityName}"` : ""}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className="text-xs">
                      {activityEntityLabel(entry.entity_type)}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {formatDateTime(entry.at)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
