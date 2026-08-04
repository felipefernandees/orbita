"use client";

import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  getClientDeactivationImpactAction,
  setClientActiveAction,
  type ClientDeactivationImpact,
} from "@/lib/actions/clients";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";

/**
 * Ativo/inativo do cliente, no cabeçalho da ficha - mesmo lugar pra
 * desativar e reativar, como pedido. Desativar mostra o impacto (chamado
 * aberto, timer rodando) antes de confirmar, mesmo padrão da remoção de
 * membro. Reativar é direto, sem confirmação: não há risco em devolver.
 */
export function ClientActiveToggle({
  clientId,
  clientName,
  active,
}: {
  clientId: string;
  clientName: string;
  active: boolean;
}) {
  const [checked, setChecked] = useState(active);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [impact, setImpact] = useState<ClientDeactivationImpact | null>(null);
  const [loadingImpact, setLoadingImpact] = useState(false);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (!confirmOpen) {
      setImpact(null);
      return;
    }
    setLoadingImpact(true);
    getClientDeactivationImpactAction(clientId).then((result) => {
      if (result.error) toast.error(result.error);
      else setImpact(result.impact ?? null);
      setLoadingImpact(false);
    });
  }, [confirmOpen, clientId]);

  function onToggle(next: boolean) {
    if (!next) {
      setConfirmOpen(true);
      return;
    }
    setChecked(true);
    startTransition(async () => {
      const result = await setClientActiveAction(clientId, true);
      if (result.error) {
        toast.error(result.error);
        setChecked(false);
      } else {
        toast.success(result.success ?? "Cliente reativado.");
      }
    });
  }

  function confirmarDesativacao() {
    startTransition(async () => {
      const result = await setClientActiveAction(clientId, false);
      if (result.error) {
        toast.error(result.error);
      } else {
        setChecked(false);
        toast.success(result.success ?? "Cliente desativado.");
        setConfirmOpen(false);
      }
    });
  }

  const temImpacto = Boolean(impact && (impact.openTicketsCount > 0 || impact.hasRunningTimer));

  return (
    <>
      <div className="flex items-center gap-2">
        <Switch
          checked={checked}
          disabled={isPending}
          onCheckedChange={(v) => onToggle(v === true)}
        />
        <Badge variant="outline" className={checked ? undefined : "text-muted-foreground"}>
          {checked ? "Ativo" : "Inativo"}
        </Badge>
      </div>
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent className="max-w-sm sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Desativar {clientName}?</DialogTitle>
            <DialogDescription>
              Some do seletor de clientes na sidebar e o portal dele desliga junto. Nada é
              apagado: tarefas, horas, chamados e financeiro continuam intactos. Dá pra reativar
              quando quiser, no mesmo interruptor.
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-md border border-border bg-muted/30 p-3 text-sm">
            {loadingImpact ? (
              <span className="text-muted-foreground">Calculando impacto...</span>
            ) : impact ? (
              temImpacto ? (
                <span className="text-destructive">
                  {impact.openTicketsCount > 0 ? (
                    <>
                      Tem <strong>{impact.openTicketsCount}</strong> chamado(s) em aberto.{" "}
                    </>
                  ) : null}
                  {impact.hasRunningTimer ? "Tem um timer rodando neste cliente agora." : null}
                </span>
              ) : (
                <span className="text-muted-foreground">
                  Sem chamado aberto nem timer rodando.
                </span>
              )
            ) : null}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmOpen(false)}
              disabled={isPending}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={confirmarDesativacao}
              disabled={isPending || loadingImpact}
            >
              {isPending ? "Desativando..." : "Desativar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
