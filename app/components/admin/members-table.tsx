"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Pencil, UserX } from "lucide-react";
import { formatHoursMinutes } from "@/lib/time-meta";
import { initials } from "@/lib/boards-meta";
import {
  getMemberRemovalImpactAction,
  removeMemberAction,
  updateMemberAction,
  type MemberRemovalImpact,
} from "@/lib/actions/admin";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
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
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export type MemberRowData = {
  user_id: string;
  name: string;
  email: string;
  role: "owner" | "collaborator";
  hourly_rate: number | null;
  active: boolean;
};

function hourlyRateToInput(value: number | null): string {
  if (value === null) return "";
  return value.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/**
 * Corpo da remoção (impacto + confirmação), reusado dentro do diálogo de
 * Editar e dentro do ícone separado de Remover: uma única lógica, dois
 * pontos de entrada: quem abre o lápis de Editar também consegue remover
 * dali mesmo. `onRemoved` fecha quem estiver chamando.
 */
function MemberRemovalPanel({
  member,
  onRemoved,
}: {
  member: MemberRowData;
  onRemoved: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [impact, setImpact] = useState<MemberRemovalImpact | null>(null);
  const [loadingImpact, setLoadingImpact] = useState(false);
  const [isPending, startTransition] = useTransition();

  function startFlow() {
    setConfirming(true);
    setLoadingImpact(true);
    getMemberRemovalImpactAction(member.user_id).then((result) => {
      if (result.error) toast.error(result.error);
      else setImpact(result.impact ?? null);
      setLoadingImpact(false);
    });
  }

  function confirm() {
    startTransition(async () => {
      const result = await removeMemberAction(member.user_id);
      if (result.error) toast.error(result.error);
      else {
        toast.success(result.success ?? "Membro removido.");
        onRemoved();
      }
    });
  }

  if (!confirming) {
    return (
      <Button
        type="button"
        variant="destructive"
        size="sm"
        className="self-start"
        onClick={startFlow}
      >
        <UserX data-icon="inline-start" />
        Remover da equipe
      </Button>
    );
  }

  return (
    <div className="flex flex-col gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm">
      <p className="font-medium">Remover {member.name} da equipe?</p>
      {loadingImpact ? (
        <span className="text-muted-foreground">Calculando impacto...</span>
      ) : impact ? (
        impact.timeEntriesCount === 0 && impact.openTasksCount === 0 ? (
          <span className="text-muted-foreground">
            Sem horas apontadas nem entregas em aberto atribuídas a ele.
          </span>
        ) : (
          <span>
            {impact.timeEntriesCount > 0 ? (
              <>
                Tem <strong>{formatHoursMinutes(impact.totalDurationMs)}</strong> apontados em{" "}
                {impact.timeEntriesCount} registro(s) de horas.{" "}
              </>
            ) : null}
            {impact.openTasksCount > 0 ? (
              <>
                Está atribuído em <strong>{impact.openTasksCount}</strong> entrega(s) ainda
                aberta(s), que ficam sem responsável ativo.
              </>
            ) : null}
          </span>
        )
      ) : null}
      <p className="text-xs text-muted-foreground">
        Revoga o acesso, tira de todos os boards e credenciais. Horas e tarefas já registradas
        continuam no histórico, com o nome dele.
      </p>
      <div className="flex justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setConfirming(false)}
          disabled={isPending}
        >
          Cancelar
        </Button>
        <Button
          type="button"
          variant="destructive"
          size="sm"
          onClick={confirm}
          disabled={isPending || loadingImpact}
        >
          {isPending ? "Removendo..." : "Confirmar remoção"}
        </Button>
      </div>
    </div>
  );
}

function EditMemberDialog({
  member,
  currentUserId,
}: {
  member: MemberRowData;
  currentUserId: string;
}) {
  const [open, setOpen] = useState(false);
  const [role, setRole] = useState<"owner" | "collaborator">(member.role);
  const [hourlyRate, setHourlyRate] = useState(hourlyRateToInput(member.hourly_rate));
  const [isPending, startTransition] = useTransition();
  const isSelf = member.user_id === currentUserId;

  function save() {
    startTransition(async () => {
      const result = await updateMemberAction({
        userId: member.user_id,
        role,
        hourlyRate,
        active: member.active,
      });
      if (result.error) toast.error(result.error);
      else {
        toast.success(result.success ?? "Membro atualizado.");
        setOpen(false);
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button size="icon-sm" variant="ghost" title="Editar membro" aria-label="Editar membro">
            <Pencil />
          </Button>
        }
      />
      <DialogContent className="max-w-sm sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Editar {member.name}</DialogTitle>
          <DialogDescription>
            Papel e valor/hora. Ativar ou desativar fica no interruptor da tabela.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium">Papel</label>
            <Select
              items={[
                { value: "owner", label: "Owner" },
                { value: "collaborator", label: "Colaborador" },
              ]}
              value={role}
              onValueChange={(v) => setRole(String(v) as "owner" | "collaborator")}
              disabled={isSelf}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="owner">Owner</SelectItem>
                <SelectItem value="collaborator">Colaborador</SelectItem>
              </SelectContent>
            </Select>
            {isSelf ? (
              <p className="text-xs text-muted-foreground">
                Você não pode mudar o próprio papel por aqui.
              </p>
            ) : null}
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="hourly-rate" className="text-sm font-medium">
              Valor/hora (R$)
            </label>
            <Input
              id="hourly-rate"
              value={hourlyRate}
              onChange={(e) => setHourlyRate(e.target.value)}
              placeholder="Ex.: 25,00"
            />
          </div>
        </div>
        {!isSelf ? (
          <div className="flex flex-col gap-2 border-t border-border pt-3">
            <MemberRemovalPanel member={member} onRemoved={() => setOpen(false)} />
          </div>
        ) : null}
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => setOpen(false)}
            disabled={isPending}
          >
            Cancelar
          </Button>
          <Button type="button" onClick={save} disabled={isPending}>
            {isPending ? "Salvando..." : "Salvar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ActiveSwitch({
  member,
  currentUserId,
}: {
  member: MemberRowData;
  currentUserId: string;
}) {
  const [checked, setChecked] = useState(member.active);
  const [isPending, startTransition] = useTransition();
  const isSelf = member.user_id === currentUserId;

  function toggle(next: boolean) {
    setChecked(next);
    startTransition(async () => {
      const result = await updateMemberAction({
        userId: member.user_id,
        role: member.role,
        hourlyRate: member.hourly_rate !== null ? String(member.hourly_rate) : "",
        active: next,
      });
      if (result.error) {
        toast.error(result.error);
        setChecked(!next);
      } else {
        toast.success(result.success ?? "Membro atualizado.");
      }
    });
  }

  return (
    <Switch
      checked={checked}
      disabled={isPending || isSelf}
      onCheckedChange={(v) => toggle(v === true)}
    />
  );
}

function RemoveMemberDialog({
  member,
  currentUserId,
}: {
  member: MemberRowData;
  currentUserId: string;
}) {
  const [open, setOpen] = useState(false);
  const isSelf = member.user_id === currentUserId;

  if (isSelf) return null;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button
            size="icon-sm"
            variant="destructive"
            title="Remover membro"
            aria-label="Remover membro"
          >
            <UserX />
          </Button>
        }
      />
      <DialogContent className="max-w-sm sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Remover {member.name}?</DialogTitle>
          <DialogDescription>
            Revoga o acesso ao sistema e tira de todos os boards e credenciais. Horas e tarefas
            já registradas continuam no histórico, com o nome dele.
          </DialogDescription>
        </DialogHeader>
        <MemberRemovalPanel member={member} onRemoved={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

export function MembersTable({
  members,
  currentUserId,
}: {
  members: MemberRowData[];
  currentUserId: string;
}) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Nome</TableHead>
            <TableHead>Papel</TableHead>
            <TableHead>Ativo</TableHead>
            <TableHead className="w-10" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {members.map((member) => (
            <TableRow key={member.user_id}>
              <TableCell>
                <div className="flex items-center gap-2">
                  <Avatar size="sm">
                    <AvatarFallback>{initials(member.name)}</AvatarFallback>
                  </Avatar>
                  <div className="flex flex-col">
                    <span className="font-medium">{member.name}</span>
                    <span className="text-xs text-muted-foreground">{member.email}</span>
                  </div>
                </div>
              </TableCell>
              <TableCell>
                <Badge variant="outline">
                  {member.role === "owner" ? "Owner" : "Colaborador"}
                </Badge>
              </TableCell>
              <TableCell>
                <ActiveSwitch member={member} currentUserId={currentUserId} />
              </TableCell>
              <TableCell>
                <div className="flex items-center justify-end gap-1">
                  <EditMemberDialog member={member} currentUserId={currentUserId} />
                  <RemoveMemberDialog member={member} currentUserId={currentUserId} />
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
