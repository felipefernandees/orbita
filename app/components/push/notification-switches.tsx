"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { estaLigado, type NotificationPrefs } from "@/lib/notification-kinds";

/**
 * Lista de interruptores, um por tipo de notificação.
 *
 * Compartilhada pelos dois lados (sino da equipe e cartão do portal), que só
 * mudam a lista de tipos e a função que salva. O estado é otimista: o
 * interruptor vira na hora e volta sozinho se o servidor recusar, porque
 * esperar ida e volta pra mexer numa chavinha parece travamento.
 *
 * Cada interruptor tem rótulo acessível próprio, senão um leitor de tela anuncia
 * só "ligado" sem dizer ligado o quê.
 */
export function NotificationSwitches({
  kinds,
  prefs,
  onSave,
  tone = "app",
}: {
  kinds: readonly { kind: string; label: string; description: string }[];
  prefs: NotificationPrefs;
  onSave: (kind: string, enabled: boolean) => Promise<{ error?: string }>;
  /** "portal" usa as cores literais da tela do cliente, "app" usa os tokens. */
  tone?: "app" | "portal";
}) {
  const [local, setLocal] = useState<NotificationPrefs>(prefs);
  const [, startTransition] = useTransition();

  function alternar(kind: string, proximo: boolean) {
    const anterior = estaLigado(local, kind);
    setLocal((p) => ({ ...p, [kind]: proximo }));

    startTransition(async () => {
      const r = await onSave(kind, proximo);
      if (r.error) {
        setLocal((p) => ({ ...p, [kind]: anterior }));
        toast.error(r.error);
      }
    });
  }

  const corTitulo = tone === "portal" ? "text-[#141414]" : "";
  const corTexto = tone === "portal" ? "text-[#6B6B70]" : "text-muted-foreground";

  return (
    <ul className="flex flex-col gap-4">
      {kinds.map((k) => {
        const ligado = estaLigado(local, k.kind);
        return (
          <li key={k.kind} className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 flex-col">
              <span className={`text-sm font-medium ${corTitulo}`}>{k.label}</span>
              <span className={`text-xs ${corTexto}`}>{k.description}</span>
            </div>
            <Switch
              checked={ligado}
              onCheckedChange={(v) => alternar(k.kind, v === true)}
              aria-label={
                ligado
                  ? `Desligar notificações de ${k.label.toLowerCase()}`
                  : `Ligar notificações de ${k.label.toLowerCase()}`
              }
            />
          </li>
        );
      })}
    </ul>
  );
}
