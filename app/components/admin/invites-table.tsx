"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { useFormStatus } from "react-dom";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import {
  createInviteAction,
  deleteInviteAction,
  type ActionState,
} from "@/lib/actions/admin";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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

export type InviteRowData = {
  email: string;
  role: "owner" | "collaborator";
  hourly_rate: number | null;
};

const initialState: ActionState = {};

function AddInviteSubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" size="sm" disabled={pending}>
      {pending ? "Salvando..." : "Convidar"}
    </Button>
  );
}

function AddInviteForm() {
  const [role, setRole] = useState<"owner" | "collaborator">("collaborator");
  const [state, formAction] = useActionState(createInviteAction, initialState);

  useEffect(() => {
    if (state.error) toast.error(state.error);
    if (state.success) toast.success(state.success);
  }, [state]);

  return (
    <form action={formAction} className="flex flex-wrap items-end gap-2">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="invite-email" className="text-xs font-medium text-muted-foreground">
          E-mail
        </label>
        <Input
          id="invite-email"
          name="email"
          type="email"
          placeholder="pessoa@exemplo.com"
          required
          className="h-7 w-56 text-sm"
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <label className="text-xs font-medium text-muted-foreground">Papel</label>
        <input type="hidden" name="role" value={role} />
        <Select
          items={[
            { value: "collaborator", label: "Colaborador" },
            { value: "owner", label: "Owner" },
          ]}
          value={role}
          onValueChange={(v) => setRole(String(v) as "owner" | "collaborator")}
        >
          <SelectTrigger size="sm" className="w-36">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="collaborator">Colaborador</SelectItem>
            <SelectItem value="owner">Owner</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="invite-rate" className="text-xs font-medium text-muted-foreground">
          Valor/hora (R$)
        </label>
        <Input
          id="invite-rate"
          name="hourlyRate"
          placeholder="Opcional"
          className="h-7 w-28 text-sm"
        />
      </div>
      <AddInviteSubmitButton />
    </form>
  );
}

function DeleteInviteButton({ email }: { email: string }) {
  const [isPending, startTransition] = useTransition();

  function remove() {
    startTransition(async () => {
      const result = await deleteInviteAction(email);
      if (result.error) toast.error(result.error);
      else toast.success(result.success ?? "Convite removido.");
    });
  }

  return (
    <Button
      type="button"
      size="icon-sm"
      variant="destructive"
      title="Remover convite"
      aria-label="Remover convite"
      onClick={remove}
      disabled={isPending}
    >
      <Trash2 />
    </Button>
  );
}

export function InvitesTable({ invites }: { invites: InviteRowData[] }) {
  return (
    <div className="flex flex-col gap-3">
      <AddInviteForm />
      {invites.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhum convite pendente.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>E-mail</TableHead>
                <TableHead>Papel</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {invites.map((invite) => (
                <TableRow key={invite.email}>
                  <TableCell className="font-medium">{invite.email}</TableCell>
                  <TableCell>
                    <Badge variant="outline">
                      {invite.role === "owner" ? "Owner" : "Colaborador"}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <DeleteInviteButton email={invite.email} />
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
