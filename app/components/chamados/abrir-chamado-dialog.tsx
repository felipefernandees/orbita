"use client";

import { useActionState, useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { criarChamadoInternoAction, type TicketActionState } from "@/lib/actions/tickets";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const initialState: TicketActionState = {};

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending}>
      {pending ? "Abrindo..." : "Abrir chamado"}
    </Button>
  );
}

/**
 * Chamado aberto pelo lado da equipe, não pelo cliente pelo portal. Reusado
 * na visão geral de /chamados (clientOptions com todos os clientes, owner
 * escolhe qual) e na visão escopada /clientes/[slug]/chamados (clientOptions
 * com 1 item só, o cliente do contexto, sem seletor pra escolher).
 */
export function AbrirChamadoDialog({
  clientOptions,
}: {
  clientOptions: { id: string; name: string }[];
}) {
  const [open, setOpen] = useState(false);
  const [clientId, setClientId] = useState(clientOptions[0]?.id ?? "");
  const [state, formAction] = useActionState(criarChamadoInternoAction, initialState);

  useEffect(() => {
    if (state.error) toast.error(state.error);
    if (state.success) {
      toast.success(state.success);
      setOpen(false);
    }
  }, [state]);

  const fixedClient = clientOptions.length === 1 ? clientOptions[0] : null;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button size="sm" variant="outline">
            <Plus data-icon="inline-start" />
            Abrir chamado
          </Button>
        }
      />
      <DialogContent className="max-w-sm sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Abrir chamado interno</DialogTitle>
          <DialogDescription>
            Fica marcado como aberto pela equipe, com seu nome, pra nunca parecer que foi o
            cliente que escreveu.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="flex flex-col gap-3">
          {fixedClient ? (
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">Cliente</span>
              <span className="text-sm text-muted-foreground">{fixedClient.name}</span>
              <input type="hidden" name="clientId" value={fixedClient.id} />
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium">Cliente</label>
              <input type="hidden" name="clientId" value={clientId} />
              <Select
                items={clientOptions.map((c) => ({ value: c.id, label: c.name }))}
                value={clientId}
                onValueChange={(v) => setClientId(String(v))}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Selecione o cliente" />
                </SelectTrigger>
                <SelectContent>
                  {clientOptions.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="chamado-title" className="text-sm font-medium">
              Título
            </label>
            <input
              id="chamado-title"
              name="title"
              required
              maxLength={200}
              placeholder="Ex.: revisar automação de cobrança"
              className="w-full rounded-xl border border-input bg-card px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
            {/* Este aviso NÃO é enfeite. Chamado interno foi escrito por meses
                presumindo que ninguém de fora leria; agora o cliente lê o
                título. Sem dizer isso na cara, alguém escreve com a franqueza
                de quem acha que fala só com a equipe. */}
            <p className="text-xs font-medium text-amber-600 dark:text-amber-400">
              O cliente lê este título no portal dele.
            </p>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="chamado-description" className="text-sm font-medium">
              Descrição (opcional)
            </label>
            <p className="text-xs text-muted-foreground">
              Só a equipe vê. A descrição e a conversa deste chamado não vão pro
              portal, então aqui dá pra escrever à vontade.
            </p>
            <textarea
              id="chamado-description"
              name="description"
              rows={3}
              maxLength={4000}
              className="w-full resize-y rounded-xl border border-input bg-card px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
          </div>
          <div className="flex flex-col gap-1.5 rounded-xl border border-border bg-muted/30 p-3">
            <label className="flex items-start gap-2.5 text-sm">
              <input
                type="checkbox"
                name="naoDescontar"
                value="1"
                className="mt-0.5 size-4 shrink-0 accent-[var(--brand)]"
              />
              <span className="flex flex-col gap-0.5">
                <span className="font-medium">Não descontar do pacote (cortesia)</span>
                <span className="text-xs text-muted-foreground">
                  Por padrão o tempo deste chamado desconta das horas do cliente.
                  Marque para registrar o trabalho sem consumir o pacote dele.
                </span>
              </span>
            </label>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <SubmitButton />
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
