"use client";

import { useMemo } from "react";
import { Bell, BellRing } from "lucide-react";
import {
  usePushSubscription,
  type PushHandlers,
} from "@/components/push/use-push-subscription";
import {
  salvarInscricaoPortalAction,
  removerInscricaoPortalAction,
} from "@/lib/actions/push";
import { salvarPrefPortalAction } from "@/lib/actions/notification-prefs";
import { NotificationSwitches } from "@/components/push/notification-switches";
import { CLIENTE_KINDS, type NotificationPrefs } from "@/lib/notification-kinds";

/**
 * Aviso de push no portal do cliente.
 *
 * Estilo escrito na mão (mesmas cores literais do resto do portal, sem os
 * tokens do app logado): esta página é a marca que o CLIENTE vê e não deve
 * herdar o tema escuro do time.
 *
 * O token vai junto em toda chamada, e é o BANCO que resolve de qual cliente é
 * a inscrição a partir dele. O navegador nunca manda client_id.
 */
export function PortalPushCard({
  token,
  vapidPublicKey,
  prefs,
}: {
  token: string;
  vapidPublicKey: string;
  prefs: NotificationPrefs;
}) {
  const handlers = useMemo<PushHandlers>(
    () => ({
      salvar: (sub) => salvarInscricaoPortalAction({ ...sub, token }),
      remover: (endpoint) => removerInscricaoPortalAction(token, endpoint),
    }),
    [token]
  );

  const { status, ocupado, erro, iOS, ativar, desativar } = usePushSubscription(
    vapidPublicKey,
    handlers
  );

  // Sem suporte nenhum (navegador antigo, desktop sem push): não polui a tela
  // do cliente com um aviso que ele não pode resolver.
  if (status === "carregando" || status === "sem_suporte") return null;

  return (
    <section className="rounded-2xl border border-[#E2E2DC] bg-white px-4 py-4">
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-[#F4F4F0] text-[#6B6B70]"
        >
          {status === "ativado" ? (
            <BellRing className="size-4" />
          ) : (
            <Bell className="size-4" />
          )}
        </span>

        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="flex flex-col gap-0.5">
            <h2 className="text-sm font-semibold text-[#141414]">
              Avisos no celular
            </h2>
            <p className="text-sm text-[#6B6B70]">
              {status === "ativado"
                ? "Você recebe um aviso neste aparelho quando um chamado seu andar."
                : "Receba um aviso quando um chamado seu for respondido ou resolvido."}
            </p>
          </div>

          {status === "precisa_instalar" && (
            <ol className="flex list-decimal flex-col gap-1 pl-4 text-sm text-[#6B6B70]">
              <li>Toque no botão de compartilhar do Safari.</li>
              <li>Escolha &quot;Adicionar à Tela de Início&quot;.</li>
              <li>Abra por esse ícone e volte aqui.</li>
            </ol>
          )}

          {status === "bloqueado" && (
            <p className="text-sm text-[#6B6B70]">
              {iOS
                ? "Os avisos estão bloqueados. Libere em Ajustes, Notificações."
                : "Os avisos estão bloqueados nas permissões deste site."}
            </p>
          )}

          {erro && <p className="text-sm text-[#B3261E]">{erro}</p>}

          {status === "desativado" && (
            <button
              type="button"
              onClick={ativar}
              disabled={ocupado}
              aria-label="Ativar avisos neste aparelho"
              className="inline-flex min-h-11 w-fit items-center justify-center rounded-full bg-[#141414] px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
            >
              {ocupado ? "Ativando..." : "Ativar avisos"}
            </button>
          )}

          {status === "ativado" && (
            <>
              {/* Escolher o que receber só faz sentido depois de ativado.
                  Igual ao lado da equipe, isto vale pra conta (o portal
                  inteiro), não pro aparelho: desligou aqui, vale no
                  computador também. */}
              <div className="flex flex-col gap-3 border-t border-[#E2E2DC] pt-3">
                <span className="text-sm font-medium text-[#141414]">O que avisar</span>
                <NotificationSwitches
                  kinds={CLIENTE_KINDS}
                  prefs={prefs}
                  tone="portal"
                  onSave={(kind, enabled) =>
                    salvarPrefPortalAction({ token, kind, enabled })
                  }
                />
              </div>

              <button
                type="button"
                onClick={desativar}
                disabled={ocupado}
                aria-label="Desativar avisos neste aparelho"
                className="inline-flex min-h-11 w-fit items-center justify-center rounded-full border border-[#E2E2DC] px-4 py-2 text-sm font-medium text-[#141414] disabled:opacity-60"
              >
                {ocupado ? "Desativando..." : "Desativar avisos"}
              </button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
