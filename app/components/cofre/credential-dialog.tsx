"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import {
  createCredentialAction,
  deleteCredentialAction,
  toggleCredentialGrantAction,
  togglePortalCredentialGrantAction,
  updateCredentialAction,
} from "@/lib/actions/credentials";
import {
  credentialDisplayLabel,
  type Credential,
  type CredentialClientLite,
  type CredentialProfileLite,
} from "@/lib/vault/vault-meta";
import { initials } from "@/lib/boards-meta";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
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
import { Textarea } from "@/components/ui/textarea";

const NO_CLIENT = "geral";

function Field({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-sm font-medium">
        {label}
      </label>
      {children}
    </div>
  );
}

function ClientSelect({
  clients,
  value,
  onChange,
}: {
  clients: CredentialClientLite[];
  value: string;
  onChange: (value: string) => void;
}) {
  const items = [
    { value: NO_CLIENT, label: "Gerais (sem cliente)" },
    ...clients.map((c) => ({ value: c.id, label: c.name })),
  ];
  return (
    <Select items={items} value={value} onValueChange={(v) => onChange(String(v))}>
      <SelectTrigger className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Lista de membros com switch liga/desliga: so aparece no editar (precisa do credentialId). */
function GrantsSection({
  credentialId,
  clientSlug,
  profiles,
  grantedUserIds,
}: {
  credentialId: string;
  clientSlug?: string;
  profiles: CredentialProfileLite[];
  grantedUserIds: string[];
}) {
  const grantedSet = new Set(grantedUserIds);
  // Owners sempre tem acesso (checagem no banco), entao so faz sentido listar
  // colaboradores aqui: marcar/desmarcar um owner nao muda nada de fato.
  const collaborators = profiles.filter((p) => p.role === "collaborator");

  if (collaborators.length === 0) {
    return (
      <p className="text-xs text-muted-foreground">
        Nenhum colaborador cadastrado ainda.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-0.5">
      {collaborators.map((profile) => (
        <GrantRow
          key={profile.user_id}
          profile={profile}
          credentialId={credentialId}
          clientSlug={clientSlug}
          granted={grantedSet.has(profile.user_id)}
        />
      ))}
    </div>
  );
}

function GrantRow({
  profile,
  credentialId,
  clientSlug,
  granted,
}: {
  profile: CredentialProfileLite;
  credentialId: string;
  clientSlug?: string;
  granted: boolean;
}) {
  const [checked, setChecked] = useState(granted);
  const [isPending, startTransition] = useTransition();

  function toggle(next: boolean) {
    setChecked(next);
    startTransition(async () => {
      const result = await toggleCredentialGrantAction({
        credentialId,
        userId: profile.user_id,
        granted: next,
        clientSlug,
      });
      if (result.error) {
        toast.error(result.error);
        setChecked(!next);
      }
    });
  }

  return (
    <label className="flex items-center gap-3 rounded-md px-2 py-1.5 hover:bg-accent/40">
      <Avatar size="sm">
        <AvatarFallback>{initials(profile.name)}</AvatarFallback>
      </Avatar>
      <div className="flex flex-1 flex-col">
        <span className="text-sm font-medium">{profile.name}</span>
        <span className="text-xs text-muted-foreground">{profile.email}</span>
      </div>
      <Switch checked={checked} disabled={isPending} onCheckedChange={toggle} />
    </label>
  );
}

/**
 * Switch "liberar no portal do cliente": só existe para credencial com
 * client_id (portal é por cliente). Opt-in explícito e isolado do resto do
 * dialog: alterar não depende de "Salvar", some junto o padrão de
 * GrantsSection acima (grava na hora, sem form).
 */
function PortalGrantSection({
  credentialId,
  clientId,
  clientSlug,
  granted: initialGranted,
}: {
  credentialId: string;
  clientId: string;
  clientSlug?: string;
  granted: boolean;
}) {
  const [checked, setChecked] = useState(initialGranted);
  const [isPending, startTransition] = useTransition();

  function toggle(next: boolean) {
    setChecked(next);
    startTransition(async () => {
      const result = await togglePortalCredentialGrantAction({
        credentialId,
        clientId,
        granted: next,
        clientSlug,
      });
      if (result.error) {
        toast.error(result.error);
        setChecked(!next);
      } else {
        toast.success(next ? "Liberada no portal." : "Revogada do portal.");
      }
    });
  }

  return (
    <div className="flex flex-col gap-2 border-t border-border pt-3">
      <span className="text-sm font-medium">Portal do cliente</span>
      <p className="text-xs text-muted-foreground">
        Padrão sempre fechado: ligue aqui só as credenciais que o cliente pode
        ver e revelar pelo link do portal. Toda revelação é logada e avisa
        você no WhatsApp.
      </p>
      <label className="flex items-center gap-3 rounded-md px-2 py-1.5 hover:bg-accent/40">
        <div className="flex flex-1 flex-col">
          <span className="text-sm font-medium">Liberar no portal</span>
        </div>
        <Switch checked={checked} disabled={isPending} onCheckedChange={toggle} />
      </label>
    </div>
  );
}

export function NewCredentialDialog({
  clients,
  defaultClientId,
}: {
  clients: CredentialClientLite[];
  defaultClientId?: string;
}) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [clientSel, setClientSel] = useState(defaultClientId ?? NO_CLIENT);
  const [toolName, setToolName] = useState("");
  const [label, setLabel] = useState("");
  const [username, setUsername] = useState("");
  const [secret, setSecret] = useState("");
  const [notes, setNotes] = useState("");

  function reset() {
    setClientSel(defaultClientId ?? NO_CLIENT);
    setToolName("");
    setLabel("");
    setUsername("");
    setSecret("");
    setNotes("");
  }

  function submit() {
    if (!toolName.trim() || !secret.trim()) {
      toast.error("Informe pelo menos a ferramenta e o segredo.");
      return;
    }
    const clientId = clientSel === NO_CLIENT ? null : clientSel;
    const clientSlug = clients.find((c) => c.id === clientId)?.slug;

    startTransition(async () => {
      const result = await createCredentialAction({
        toolName: toolName.trim(),
        label: label.trim() || undefined,
        clientId,
        clientSlug,
        username: username.trim() || undefined,
        secret,
        notes: notes.trim() || undefined,
      });
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Credencial criada.");
      reset();
      setOpen(false);
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) reset();
      }}
    >
      <DialogTrigger
        render={
          <Button size="sm">
            <Plus data-icon="inline-start" />
            Nova credencial
          </Button>
        }
      />
      <DialogContent className="max-w-md sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Nova credencial</DialogTitle>
          <DialogDescription>
            O segredo é criptografado (AES-256-GCM) antes de ir pro banco. Nunca
            fica em texto claro em lugar nenhum.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <Field label="Cliente">
            <ClientSelect clients={clients} value={clientSel} onChange={setClientSel} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Ferramenta" htmlFor="c-tool">
              <Input
                id="c-tool"
                value={toolName}
                onChange={(e) => setToolName(e.target.value)}
                placeholder="Ex.: Supabase"
                required
              />
            </Field>
            <Field label="Label (opcional)" htmlFor="c-label">
              <Input
                id="c-label"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Ex.: Projeto produção"
              />
            </Field>
          </div>
          <Field label="Usuário / e-mail (opcional)" htmlFor="c-username">
            <Input
              id="c-username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </Field>
          <Field label="Segredo" htmlFor="c-secret">
            <Textarea
              id="c-secret"
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              placeholder="Senha, token ou chave (aceita múltiplas linhas)"
              rows={3}
              required
            />
          </Field>
          <Field label="Notas (opcional)" htmlFor="c-notes">
            <Textarea
              id="c-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
            />
          </Field>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={isPending}>
            Cancelar
          </Button>
          <Button type="button" onClick={submit} disabled={isPending}>
            {isPending ? "Criando..." : "Criar credencial"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function EditCredentialDialog({
  credential,
  clients,
  profiles,
  grantedUserIds,
  portalGranted,
  trigger,
}: {
  credential: Credential;
  clients: CredentialClientLite[];
  profiles: CredentialProfileLite[];
  grantedUserIds: string[];
  portalGranted: boolean;
  trigger: React.ReactElement;
}) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [clientSel, setClientSel] = useState(credential.client_id ?? NO_CLIENT);
  const [toolName, setToolName] = useState(credential.tool_name);
  const [label, setLabel] = useState(credential.label ?? "");
  const [username, setUsername] = useState(credential.username ?? "");
  const [secret, setSecret] = useState("");
  const [notes, setNotes] = useState(credential.notes ?? "");

  // Ao abrir, sincroniza os campos com os dados atuais da credencial (que
  // podem ter mudado desde a ultima abertura, via revalidatePath).
  function syncFields() {
    setClientSel(credential.client_id ?? NO_CLIENT);
    setToolName(credential.tool_name);
    setLabel(credential.label ?? "");
    setUsername(credential.username ?? "");
    setSecret("");
    setNotes(credential.notes ?? "");
  }

  const prevClientSlug = clients.find((c) => c.id === credential.client_id)?.slug;

  function save() {
    if (!toolName.trim()) {
      toast.error("Informe a ferramenta.");
      return;
    }
    const clientId = clientSel === NO_CLIENT ? null : clientSel;
    const clientSlug = clients.find((c) => c.id === clientId)?.slug;

    startTransition(async () => {
      const result = await updateCredentialAction({
        credentialId: credential.id,
        toolName: toolName.trim(),
        label: label.trim() || undefined,
        clientId,
        clientSlug,
        prevClientSlug,
        username: username.trim() || undefined,
        secret: secret || undefined,
        notes: notes.trim() || undefined,
      });
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Credencial salva.");
      setSecret("");
    });
  }

  function remove() {
    if (!window.confirm(`Excluir a credencial "${credentialDisplayLabel(credential)}"? Essa ação não pode ser desfeita.`)) {
      return;
    }
    startTransition(async () => {
      const result = await deleteCredentialAction({
        credentialId: credential.id,
        clientSlug: prevClientSlug,
      });
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Credencial excluída.");
      setOpen(false);
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) syncFields();
        setOpen(next);
      }}
    >
      <DialogTrigger render={trigger} />
      <DialogContent className="max-w-md sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{credentialDisplayLabel(credential)}</DialogTitle>
          <DialogDescription>
            Editar dados, trocar o segredo e gerenciar quem tem acesso.
          </DialogDescription>
        </DialogHeader>
        <div className="flex max-h-[65vh] flex-col gap-4 overflow-y-auto pr-1">
          <Field label="Cliente">
            <ClientSelect clients={clients} value={clientSel} onChange={setClientSel} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Ferramenta" htmlFor="e-tool">
              <Input id="e-tool" value={toolName} onChange={(e) => setToolName(e.target.value)} required />
            </Field>
            <Field label="Label (opcional)" htmlFor="e-label">
              <Input id="e-label" value={label} onChange={(e) => setLabel(e.target.value)} />
            </Field>
          </div>
          <Field label="Usuário / e-mail (opcional)" htmlFor="e-username">
            <Input id="e-username" value={username} onChange={(e) => setUsername(e.target.value)} />
          </Field>
          <Field label="Segredo" htmlFor="e-secret">
            <Textarea
              id="e-secret"
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              placeholder="Deixe em branco para manter o segredo atual"
              rows={3}
            />
          </Field>
          <Field label="Notas (opcional)" htmlFor="e-notes">
            <Textarea id="e-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
          </Field>

          <div className="flex flex-col gap-2 border-t border-border pt-3">
            <span className="text-sm font-medium">Quem tem acesso</span>
            <p className="text-xs text-muted-foreground">
              Owners sempre têm acesso. Marque aqui os colaboradores que podem
              revelar e copiar esta credencial.
            </p>
            <GrantsSection
              credentialId={credential.id}
              clientSlug={prevClientSlug}
              profiles={profiles}
              grantedUserIds={grantedUserIds}
            />
          </div>

          {credential.client_id ? (
            <PortalGrantSection
              credentialId={credential.id}
              clientId={credential.client_id}
              clientSlug={prevClientSlug}
              granted={portalGranted}
            />
          ) : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="destructive" onClick={remove} disabled={isPending} className="sm:mr-auto">
            <Trash2 data-icon="inline-start" />
            Excluir
          </Button>
          <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={isPending}>
            Fechar
          </Button>
          <Button type="button" onClick={save} disabled={isPending}>
            {isPending ? "Salvando..." : "Salvar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
