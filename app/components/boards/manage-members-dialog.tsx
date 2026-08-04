"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Trash2, Users } from "lucide-react";
import { initials, type ProfileLite } from "@/lib/boards-meta";
import { toggleBoardMemberAction } from "@/lib/actions/boards";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

function MemberRow({
  profile,
  boardId,
  isMember,
}: {
  profile: ProfileLite;
  boardId: string;
  isMember: boolean;
}) {
  const [checked, setChecked] = useState(isMember);
  const [isPending, startTransition] = useTransition();

  function toggle(next: boolean) {
    setChecked(next);
    startTransition(async () => {
      const result = await toggleBoardMemberAction({
        boardId,
        userId: profile.user_id,
        member: next,
      });
      if (result.error) {
        toast.error(result.error);
        setChecked(!next);
      }
    });
  }

  return (
    <div className="flex items-center gap-1 rounded-md px-1 hover:bg-accent/40">
      <label className="flex flex-1 items-center gap-3 px-1 py-2">
        <Checkbox
          checked={checked}
          disabled={isPending}
          onCheckedChange={(v) => toggle(v === true)}
        />
        <Avatar size="sm">
          <AvatarFallback>{initials(profile.name)}</AvatarFallback>
        </Avatar>
        <div className="flex flex-1 flex-col">
          <span className="text-sm font-medium">{profile.name}</span>
          <span className="text-xs text-muted-foreground">{profile.email}</span>
        </div>
        <span className="text-xs text-muted-foreground">
          {profile.role === "owner" ? "Owner" : "Colaborador"}
        </span>
      </label>
      {checked ? (
        <Button
          type="button"
          size="icon-xs"
          variant="ghost"
          className="text-destructive hover:bg-destructive/10 hover:text-destructive"
          title="Remover do projeto"
          aria-label={`Remover ${profile.name} do projeto`}
          disabled={isPending}
          onClick={() => toggle(false)}
        >
          <Trash2 />
        </Button>
      ) : null}
    </div>
  );
}

export function ManageMembersDialog({
  boardId,
  allProfiles,
  memberIds,
}: {
  boardId: string;
  allProfiles: ProfileLite[];
  memberIds: string[];
}) {
  const [open, setOpen] = useState(false);
  const memberSet = new Set(memberIds);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button size="sm" variant="outline">
            <Users data-icon="inline-start" />
            Membros
          </Button>
        }
      />
      <DialogContent className="max-w-md sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Membros da entrega</DialogTitle>
          <DialogDescription>
            Só quem está marcado aqui enxerga esta entrega e as tarefas dela.
            Owners sempre têm acesso, independente da marcação.
          </DialogDescription>
        </DialogHeader>
        <div className="flex max-h-96 flex-col gap-0.5 overflow-y-auto">
          {allProfiles.map((profile) => (
            <MemberRow
              key={profile.user_id}
              profile={profile}
              boardId={boardId}
              isMember={memberSet.has(profile.user_id)}
            />
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
