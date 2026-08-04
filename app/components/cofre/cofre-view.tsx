"use client";

import { useMemo, useState } from "react";
import { KeyRound, Pencil } from "lucide-react";
import { formatDate } from "@/lib/format";
import {
  credentialDisplayLabel,
  type Credential,
  type CredentialClientLite,
  type CredentialProfileLite,
} from "@/lib/vault/vault-meta";
import { initials } from "@/lib/boards-meta";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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
import { EditCredentialDialog, NewCredentialDialog } from "@/components/cofre/credential-dialog";
import { RevealSecret } from "@/components/cofre/reveal-secret";

const ALL_CLIENTS = "todos";
const GERAIS = "geral";

export function CofreView({
  credentials,
  clients,
  profiles,
  grantsByCredential,
  portalGrantedCredentialIds,
  profileNameById,
  isOwner,
  /** Quando definido, a view fica travada num unico cliente (aba Credenciais da ficha). */
  fixedClientId,
}: {
  credentials: Credential[];
  clients: CredentialClientLite[];
  profiles: CredentialProfileLite[];
  grantsByCredential: Map<string, string[]>;
  portalGrantedCredentialIds: Set<string>;
  profileNameById: Map<string, string>;
  isOwner: boolean;
  fixedClientId?: string;
}) {
  const [search, setSearch] = useState("");
  const [clientFilter, setClientFilter] = useState(fixedClientId ?? ALL_CLIENTS);

  const clientNameById = useMemo(
    () => new Map(clients.map((c) => [c.id, c.name])),
    [clients]
  );

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return credentials.filter((c) => {
      if (fixedClientId) {
        if ((c.client_id ?? "") !== fixedClientId) return false;
      } else if (clientFilter !== ALL_CLIENTS) {
        const matchesClient =
          clientFilter === GERAIS ? c.client_id === null : c.client_id === clientFilter;
        if (!matchesClient) return false;
      }
      if (!term) return true;
      const haystack = [
        c.tool_name,
        c.label ?? "",
        c.username ?? "",
        c.client_id ? clientNameById.get(c.client_id) ?? "" : "Gerais",
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(term);
    });
  }, [credentials, search, clientFilter, fixedClientId, clientNameById]);

  const grouped = useMemo(() => {
    const groups = new Map<string, Credential[]>();
    for (const c of filtered) {
      const key = c.client_id ?? GERAIS;
      const list = groups.get(key) ?? [];
      list.push(c);
      groups.set(key, list);
    }
    return groups;
  }, [filtered]);

  const groupOrder = useMemo(() => {
    const keys = [...grouped.keys()];
    keys.sort((a, b) => {
      if (a === GERAIS) return 1;
      if (b === GERAIS) return -1;
      return (clientNameById.get(a) ?? "").localeCompare(clientNameById.get(b) ?? "");
    });
    return keys;
  }, [grouped, clientNameById]);

  const clientSelectItems = [
    { value: ALL_CLIENTS, label: "Todos os clientes" },
    { value: GERAIS, label: "Gerais (sem cliente)" },
    ...clients.map((c) => ({ value: c.id, label: c.name })),
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-1 flex-wrap items-center gap-2 sm:max-w-md">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por ferramenta, label, usuário..."
            className="min-w-40 flex-1"
          />
          {!fixedClientId ? (
            <Select
              items={clientSelectItems}
              value={clientFilter}
              onValueChange={(v) => setClientFilter(String(v))}
            >
              <SelectTrigger className="w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {clientSelectItems.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}
        </div>
        {isOwner ? (
          <NewCredentialDialog
            clients={fixedClientId ? clients.filter((c) => c.id === fixedClientId) : clients}
            defaultClientId={fixedClientId}
          />
        ) : null}
      </div>

      {filtered.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
            <KeyRound className="size-8 text-muted-foreground" />
            <p className="text-sm font-medium">Nenhuma credencial por aqui ainda</p>
            <p className="max-w-sm text-sm text-muted-foreground">
              {isOwner
                ? "Crie a primeira credencial pelo botão acima."
                : "Você verá aqui as credenciais que tiverem acesso liberado pra você."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-col gap-5">
          {groupOrder.map((key) => {
            const rows = grouped.get(key) ?? [];
            const title = key === GERAIS ? "Gerais" : clientNameById.get(key) ?? "Cliente";
            return (
              <div key={key} className="flex flex-col gap-2">
                {!fixedClientId ? (
                  <span className="text-xs font-medium text-muted-foreground">
                    {title} · {rows.length}
                  </span>
                ) : null}
                <div className="overflow-x-auto rounded-lg border border-border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Ferramenta</TableHead>
                        <TableHead>Usuário</TableHead>
                        {isOwner ? <TableHead>Acesso</TableHead> : null}
                        <TableHead>Criada por</TableHead>
                        <TableHead>Segredo</TableHead>
                        {isOwner ? <TableHead className="w-10" /> : null}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {rows.map((credential) => {
                        const grantedIds = grantsByCredential.get(credential.id) ?? [];
                        const createdByName = credential.created_by
                          ? profileNameById.get(credential.created_by) ?? "Equipe"
                          : "Equipe";
                        return (
                          <TableRow key={credential.id}>
                            <TableCell>
                              <div className="flex flex-col">
                                <span className="font-medium">
                                  {credentialDisplayLabel(credential)}
                                </span>
                                {credential.label ? (
                                  <span className="text-xs text-muted-foreground">
                                    {credential.tool_name}
                                  </span>
                                ) : null}
                              </div>
                            </TableCell>
                            <TableCell className="text-muted-foreground">
                              {credential.username || "-"}
                            </TableCell>
                            {isOwner ? (
                              <TableCell>
                                {grantedIds.length === 0 ? (
                                  <Badge variant="outline" className="text-xs">
                                    Só owners
                                  </Badge>
                                ) : (
                                  <div className="flex -space-x-1.5">
                                    {grantedIds.map((uid) => (
                                      <Avatar
                                        key={uid}
                                        size="sm"
                                        className="ring-2 ring-background"
                                        title={profileNameById.get(uid) ?? uid}
                                      >
                                        <AvatarFallback>
                                          {initials(profileNameById.get(uid) ?? "?")}
                                        </AvatarFallback>
                                      </Avatar>
                                    ))}
                                  </div>
                                )}
                              </TableCell>
                            ) : null}
                            <TableCell className="text-muted-foreground">
                              <span title={formatDate(credential.created_at)}>{createdByName}</span>
                            </TableCell>
                            <TableCell>
                              <RevealSecret credentialId={credential.id} />
                            </TableCell>
                            {isOwner ? (
                              <TableCell>
                                <EditCredentialDialog
                                  credential={credential}
                                  clients={clients}
                                  profiles={profiles}
                                  grantedUserIds={grantedIds}
                                  portalGranted={portalGrantedCredentialIds.has(credential.id)}
                                  trigger={
                                    <Button type="button" size="icon-xs" variant="ghost" title="Editar">
                                      <Pencil />
                                    </Button>
                                  }
                                />
                              </TableCell>
                            ) : null}
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
