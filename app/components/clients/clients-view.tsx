"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useFormStatus } from "react-dom";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { formatBRL, formatDate } from "@/lib/format";
import {
  CLIENT_STATUSES,
  clientStatusLabel,
  type Client,
  type ClientFinancials,
} from "@/lib/clients-meta";
import { createClientAction, type ActionState } from "@/lib/actions/clients";
import { StatCard } from "@/components/shared/stat-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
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

const initialState: ActionState = {};
const FINALIZADO = "finalizado";

function CreateSubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending}>
      {pending ? "Criando..." : "Criar cliente"}
    </Button>
  );
}

function NewClientDialog() {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<string>("aguardando_assinatura");
  const [state, formAction] = useActionState(createClientAction, initialState);

  useEffect(() => {
    if (state.error) toast.error(state.error);
  }, [state]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button size="sm">
            <Plus data-icon="inline-start" />
            Novo cliente
          </Button>
        }
      />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Novo cliente</DialogTitle>
          <DialogDescription>
            O slug, o board de entregas e o registro financeiro são criados automaticamente.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <label htmlFor="client-name" className="text-sm font-medium">
              Nome
            </label>
            <Input
              id="client-name"
              name="name"
              placeholder="Ex.: Acme Ltda"
              required
              minLength={2}
            />
          </div>
          <div className="flex flex-col gap-2">
            <label className="text-sm font-medium">Status</label>
            <input type="hidden" name="status" value={status} />
            <Select
              items={CLIENT_STATUSES.map((s) => ({ value: s.value, label: s.label }))}
              value={status}
              onValueChange={(v) => setStatus(String(v))}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CLIENT_STATUSES.map((s) => (
                  <SelectItem key={s.value} value={s.value}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex justify-end">
            <CreateSubmitButton />
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ClientsView({
  clients,
  financials,
  deliveryTotals,
}: {
  clients: Client[];
  financials: ClientFinancials[];
  deliveryTotals: { open: number; overdue: number; onTime: number };
}) {
  const router = useRouter();
  const financialsByClient = new Map(financials.map((f) => [f.client_id, f]));

  // Dois filtros que não se misturam: `active` é visibilidade ("ainda no meu
  // dia a dia"), `status` é etapa do pipeline. Cliente inativo não entra nas
  // estatísticas de operação corrente nem na tabela principal, mas continua
  // 100% acessível na seção dedicada logo abaixo (nunca some de vez).
  const clientesVisiveis = clients.filter((c) => c.active);
  const clientesInativos = clients.filter((c) => !c.active);

  const activeClients = clientesVisiveis.filter((c) => c.status !== FINALIZADO);
  const finishedCount = clientesVisiveis.filter((c) => c.status === FINALIZADO).length;

  const mrr = activeClients.reduce(
    (sum, c) => sum + Number(financialsByClient.get(c.id)?.recorrencia_mensal ?? 0),
    0
  );
  const totalContratos = activeClients.reduce(
    (sum, c) => sum + Number(financialsByClient.get(c.id)?.valor_contrato ?? 0),
    0
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg font-semibold tracking-tight">Clientes</h1>
        <NewClientDialog />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard label="MRR" value={formatBRL(mrr)} hint="Recorrência dos clientes ativos" />
        <StatCard label="Total em contratos" value={formatBRL(totalContratos)} hint="Clientes ativos" />
        <StatCard label="Clientes ativos" value={activeClients.length} />
        <StatCard label="Projetos entregues" value={finishedCount} />
        <StatCard label="Entregas no prazo" value={deliveryTotals.onTime} tone="success" />
        <StatCard
          label="Entregas atrasadas"
          value={deliveryTotals.overdue}
          tone={deliveryTotals.overdue > 0 ? "danger" : undefined}
        />
      </div>

      {clients.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-[1.25rem] border border-dashed border-border py-12 text-center">
          <p className="text-sm font-medium">Nenhum cliente por aqui ainda</p>
          <p className="max-w-sm text-sm text-muted-foreground">
            Crie o primeiro cliente pelo botão acima.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nome</TableHead>
                <TableHead>Produto</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Recorrência</TableHead>
                <TableHead>Contrato</TableHead>
                <TableHead>Início</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {clientesVisiveis.map((client) => {
                const fin = financialsByClient.get(client.id);
                return (
                  <TableRow
                    key={client.id}
                    className="cursor-pointer"
                    onClick={() => router.push(`/clientes/${client.slug}`)}
                  >
                    <TableCell className="font-medium">{client.name}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {client.produto ?? ""}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{clientStatusLabel(client.status)}</Badge>
                    </TableCell>
                    <TableCell>{formatBRL(fin?.recorrencia_mensal)}</TableCell>
                    <TableCell>{formatBRL(fin?.valor_contrato)}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {formatDate(client.start_date)}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      {clientesInativos.length > 0 ? (
        <div className="flex flex-col gap-2">
          <h2 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
            Inativos · {clientesInativos.length}
          </h2>
          <div className="overflow-x-auto rounded-lg border border-dashed border-border opacity-70">
            <Table>
              <TableBody>
                {clientesInativos.map((client) => (
                  <TableRow
                    key={client.id}
                    className="cursor-pointer"
                    onClick={() => router.push(`/clientes/${client.slug}`)}
                  >
                    <TableCell className="font-medium">{client.name}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {client.produto ?? ""}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{clientStatusLabel(client.status)}</Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      Abra a ficha pra reativar
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      ) : null}
    </div>
  );
}
