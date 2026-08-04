"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Copy, Eye, EyeOff } from "lucide-react";
import { revealCredentialAction } from "@/lib/actions/credentials";
import { REVEAL_VISIBLE_MS } from "@/lib/vault/vault-meta";
import { Button } from "@/components/ui/button";

const REVEAL_SECONDS = Math.round(REVEAL_VISIBLE_MS / 1000);

/**
 * Botao "olho" (revela por 30s com contagem regressiva + esconder manual) e
 * botao "copiar" (copia direto pro clipboard sem exibir). Os dois chamam
 * revealCredentialAction, que passa pela RPC ops_reveal_ciphertext no banco -
 * ou seja, toda revelacao (view) e toda copia (copy) fica logada por
 * construcao, mesmo que o usuario nunca veja o texto na tela (caso copiar).
 */
export function RevealSecret({ credentialId }: { credentialId: string }) {
  const [secret, setSecret] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [isPending, startTransition] = useTransition();
  const hideTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tickInterval = useRef<ReturnType<typeof setInterval> | null>(null);

  function clearTimers() {
    if (hideTimeout.current) clearTimeout(hideTimeout.current);
    if (tickInterval.current) clearInterval(tickInterval.current);
    hideTimeout.current = null;
    tickInterval.current = null;
  }

  // Limpa os timers se o componente desmontar (ex.: filtro escondeu a linha).
  useEffect(() => clearTimers, []);

  function hide() {
    clearTimers();
    setSecret(null);
    setSecondsLeft(0);
  }

  function reveal() {
    startTransition(async () => {
      const result = await revealCredentialAction({ credentialId, kind: "view" });
      if (result.error || !result.secret) {
        toast.error(result.error ?? "Erro ao revelar a credencial.");
        return;
      }
      clearTimers();
      setSecret(result.secret);
      setSecondsLeft(REVEAL_SECONDS);
      tickInterval.current = setInterval(() => {
        setSecondsLeft((s) => (s <= 1 ? 0 : s - 1));
      }, 1000);
      hideTimeout.current = setTimeout(hide, REVEAL_VISIBLE_MS);
    });
  }

  function copy() {
    startTransition(async () => {
      const result = await revealCredentialAction({ credentialId, kind: "copy" });
      if (result.error || !result.secret) {
        toast.error(result.error ?? "Erro ao copiar a credencial.");
        return;
      }
      try {
        await navigator.clipboard.writeText(result.secret);
        toast.success("Copiado para a área de transferência.");
      } catch {
        toast.error("Não foi possível copiar automaticamente.");
      }
    });
  }

  if (secret !== null) {
    return (
      <div className="flex items-center gap-1.5">
        <code
          className="max-w-40 truncate rounded bg-muted px-1.5 py-0.5 text-xs"
          title={secret}
        >
          {secret}
        </code>
        <span className="w-6 shrink-0 text-right text-xs tabular-nums text-muted-foreground">
          {secondsLeft}s
        </span>
        <Button
          type="button"
          size="icon-xs"
          variant="ghost"
          title="Esconder agora"
          onClick={hide}
        >
          <EyeOff />
        </Button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1">
      <Button
        type="button"
        size="icon-xs"
        variant="ghost"
        title="Revelar por 30s"
        disabled={isPending}
        onClick={reveal}
      >
        <Eye />
      </Button>
      <Button
        type="button"
        size="icon-xs"
        variant="ghost"
        title="Copiar"
        disabled={isPending}
        onClick={copy}
      >
        <Copy />
      </Button>
    </div>
  );
}
