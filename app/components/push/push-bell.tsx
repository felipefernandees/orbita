"use client";

import { useMemo, useState } from "react";
import { Bell, BellOff, BellRing } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  usePushSubscription,
  type PushStatus,
} from "@/components/push/use-push-subscription";
import {
  salvarInscricaoEquipeAction,
  removerInscricaoEquipeAction,
} from "@/lib/actions/push";
import { salvarPrefEquipeAction } from "@/lib/actions/notification-prefs";
import { NotificationSwitches } from "@/components/push/notification-switches";
import { EQUIPE_KINDS, type NotificationPrefs } from "@/lib/notification-kinds";

/**
 * Sino do cabeçalho (lado equipe). Abre um diálogo em vez de ativar direto:
 * o iOS exige que a permissão seja pedida dentro de um gesto de clique, e um
 * diálogo com o botão explícito deixa claro o que vai acontecer antes de o
 * navegador mostrar o alerta nativo, que só aparece UMA vez por instalação.
 *
 * Só é montado para owner: os quatro avisos de equipe (chamado novo, cliente
 * respondeu, alerta novo) vêm de telas owner-only.
 */

const RESUMO_ESTADO: Record<PushStatus, string> = {
  carregando: "Verificando...",
  precisa_instalar: "Instale o app para receber notificações",
  sem_suporte: "Este navegador não aceita notificações",
  bloqueado: "Notificações bloqueadas nas configurações do navegador",
  desativado: "Desativadas neste aparelho",
  ativado: "Ativas neste aparelho",
};

export function PushBell({
  vapidPublicKey,
  prefs,
}: {
  vapidPublicKey: string;
  prefs: NotificationPrefs;
}) {
  const [aberto, setAberto] = useState(false);

  const handlers = useMemo(
    () => ({
      salvar: salvarInscricaoEquipeAction,
      remover: removerInscricaoEquipeAction,
    }),
    []
  );

  const { status, ocupado, erro, iOS, ativar, desativar } = usePushSubscription(
    vapidPublicKey,
    handlers
  );

  const Icone = status === "ativado" ? BellRing : status === "bloqueado" ? BellOff : Bell;

  async function onAtivar() {
    await ativar();
    toast.success("Se o navegador pediu permissão e você aceitou, já está valendo.");
  }

  async function onDesativar() {
    await desativar();
    toast.success("Notificações desativadas neste aparelho.");
  }

  return (
    <Dialog open={aberto} onOpenChange={setAberto}>
      <DialogTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={
              status === "ativado"
                ? "Notificações ativas neste aparelho. Abrir configurações de notificação"
                : "Ativar notificações neste aparelho"
            }
            title="Notificações"
          >
            <Icone className="size-4" />
          </Button>
        }
      />
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Notificações</DialogTitle>
          <DialogDescription>
            Avisos de chamado novo, resposta de cliente e alerta de automação, direto
            neste aparelho.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3 text-sm">
          <p className="text-muted-foreground">{RESUMO_ESTADO[status]}</p>

          {status === "precisa_instalar" && (
            <ol className="flex list-decimal flex-col gap-1 pl-4 text-muted-foreground">
              <li>Toque no botão de compartilhar do Safari.</li>
              <li>Escolha &quot;Adicionar à Tela de Início&quot;.</li>
              <li>Abra a Órbita por esse ícone e volte aqui.</li>
            </ol>
          )}

          {status === "bloqueado" && (
            <p className="text-muted-foreground">
              {iOS
                ? "Libere em Ajustes, Notificações, Órbita."
                : "Libere nas permissões do site, no cadeado da barra de endereço."}
            </p>
          )}

          {erro && <p className="text-destructive">{erro}</p>}

          <div className="flex flex-wrap gap-2">
            {status === "desativado" && (
              <Button onClick={onAtivar} disabled={ocupado}>
                {ocupado ? "Ativando..." : "Ativar notificações"}
              </Button>
            )}
            {status === "ativado" && (
              <Button variant="outline" onClick={onDesativar} disabled={ocupado}>
                {ocupado ? "Desativando..." : "Desativar neste aparelho"}
              </Button>
            )}
          </div>

          <p className="text-xs text-muted-foreground">
            A inscrição vale só para este aparelho e navegador. Em outro celular ou
            computador, ative de novo por lá.
          </p>

          {/* Quais avisos chegam. Fica aqui dentro de propósito: o sino já é
              onde se pensa em notificação, então uma página nova só criaria
              mais um lugar pra procurar. Diferente da inscrição acima, isto
              vale na CONTA: desligou aqui, desligou em todo aparelho. */}
          <div className="flex flex-col gap-3 border-t border-border pt-3">
            <div className="flex flex-col gap-0.5">
              <span className="text-sm font-medium">O que avisar</span>
              <span className="text-xs text-muted-foreground">
                Vale em todos os seus aparelhos.
              </span>
            </div>
            <NotificationSwitches
              kinds={EQUIPE_KINDS}
              prefs={prefs}
              onSave={(kind, enabled) => salvarPrefEquipeAction({ kind, enabled })}
            />
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
