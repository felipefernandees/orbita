"use client";

import { useMemo, useState } from "react";
import { formatDateTime } from "@/lib/format";
import { CREDENTIAL_ACCESS_LABELS, type CredentialAccessLogRow } from "@/lib/vault/vault-meta";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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

export type AccessLogRowView = CredentialAccessLogRow & {
  credentialLabel: string;
  personName: string;
};

/** Log de acessos (owner-only): quem revelou/copiou o que e quando. Filtro por credencial e por pessoa. */
export function AccessLogTable({ rows }: { rows: AccessLogRowView[] }) {
  const [credentialFilter, setCredentialFilter] = useState(ALL);
  const [personFilter, setPersonFilter] = useState(ALL);

  const credentialOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const r of rows) seen.set(r.credential_id, r.credentialLabel);
    return [...seen.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [rows]);

  const personOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const r of rows) seen.set(r.user_id, r.personName);
    return [...seen.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [rows]);

  const filtered = rows.filter((r) => {
    if (credentialFilter !== ALL && r.credential_id !== credentialFilter) return false;
    if (personFilter !== ALL && r.user_id !== personFilter) return false;
    return true;
  });

  const credentialItems = [{ value: ALL, label: "Todas as credenciais" }, ...credentialOptions.map(([value, label]) => ({ value, label }))];
  const personItems = [{ value: ALL, label: "Todas as pessoas" }, ...personOptions.map(([value, label]) => ({ value, label }))];

  return (
    <Card>
      <CardHeader className="border-b">
        <CardTitle variant="eyebrow">Log de acessos</CardTitle>
        <CardDescription>
          Toda revelação e cópia de segredo fica registrada aqui, por construção
          (a função do banco que devolve o ciphertext sempre grava a linha).
        </CardDescription>
        <div className="flex flex-wrap gap-2 pt-2">
          <Select
            items={credentialItems}
            value={credentialFilter}
            onValueChange={(v) => setCredentialFilter(String(v))}
          >
            <SelectTrigger className="w-52">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {credentialItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select items={personItems} value={personFilter} onValueChange={(v) => setPersonFilter(String(v))}>
            <SelectTrigger className="w-44">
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
        </div>
      </CardHeader>
      <CardContent>
        {filtered.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Nenhum acesso registrado ainda.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Quem</TableHead>
                  <TableHead>Credencial</TableHead>
                  <TableHead>Ação</TableHead>
                  <TableHead>Quando</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="font-medium">{row.personName}</TableCell>
                    <TableCell className="text-muted-foreground">{row.credentialLabel}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className="text-xs">
                        {CREDENTIAL_ACCESS_LABELS[row.action]}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{formatDateTime(row.at)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
