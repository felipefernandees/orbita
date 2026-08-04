"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Copy, KeyRound, RefreshCw } from "lucide-react";
import { formatDateTime } from "@/lib/format";
import type { PortalToken } from "@/lib/portal-meta";
import {
  createPortalTokenAction,
  regeneratePortalTokenAction,
  togglePortalTokenAction,
} from "@/lib/actions/portal";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";

/**
 * Aba "Portal" da ficha do cliente (owner-only, Sprint 5): gera/mostra o link
 * publico e somente leitura, ativa/desativa e regenera (invalida o antigo).
 * O caminho e sempre relativo (sem depender de env var de URL do site); o
 * dominio completo so e montado dentro do clique de "Copiar link"
 * (window.location.origin), nunca no render, pra nao arriscar mismatch de
 * hidratacao entre servidor e navegador.
 */
export function PortalTab({
  clientId,
  slug,
  portalToken,
}: {
  clientId: string;
  slug: string;
  portalToken: PortalToken | null;
}) {
  const [token, setToken] = useState<string | null>(portalToken?.token ?? null);
  const [enabled, setEnabled] = useState(portalToken?.enabled ?? true);
  const [lastSeenAt, setLastSeenAt] = useState<string | null>(
    portalToken?.last_seen_at ?? null
  );
  const [isPending, startTransition] = useTransition();

  const path = token ? `/portal/${token}` : "";

  function generate() {
    startTransition(async () => {
      const result = await createPortalTokenAction({ clientId, slug });
      if (result.error || !result.token) {
        toast.error(result.error ?? "Erro ao gerar o link do portal.");
        return;
      }
      setToken(result.token);
      setEnabled(result.enabled ?? true);
      toast.success("Link do portal gerado.");
    });
  }

  function copyLink() {
    if (!path) return;
    const fullUrl = `${window.location.origin}${path}`;
    navigator.clipboard
      .writeText(fullUrl)
      .then(() => toast.success("Link copiado."))
      .catch(() => toast.error("Não foi possível copiar o link."));
  }

  function toggleEnabled(next: boolean) {
    const previous = enabled;
    setEnabled(next);
    startTransition(async () => {
      const result = await togglePortalTokenAction({ clientId, slug, enabled: next });
      if (result.error) {
        toast.error(result.error);
        setEnabled(previous);
        return;
      }
      toast.success(next ? "Portal ativado." : "Portal desativado.");
    });
  }

  function regenerate() {
    if (
      !window.confirm(
        "Regenerar o link invalida o link atual imediatamente. O cliente vai precisar do novo link. Continuar?"
      )
    ) {
      return;
    }
    startTransition(async () => {
      const result = await regeneratePortalTokenAction({ clientId, slug });
      if (result.error || !result.token) {
        toast.error(result.error ?? "Erro ao regenerar o link do portal.");
        return;
      }
      setToken(result.token);
      setLastSeenAt(null);
      toast.success("Link regenerado. O link antigo não funciona mais.");
    });
  }

  return (
    <Card>
      <CardHeader className="border-b">
        <CardTitle variant="eyebrow">Portal do cliente</CardTitle>
        <CardDescription>
          Link público e somente leitura para o cliente acompanhar o progresso, sem
          precisar de login. Só aparecem no portal tarefas e itens de entrega marcados
          como visíveis para o cliente (nas abas Entregas e Tarefas).
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {!token ? (
          <Button type="button" onClick={generate} disabled={isPending}>
            <KeyRound data-icon="inline-start" />
            Gerar link do portal
          </Button>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                readOnly
                value={path}
                onFocus={(e) => e.currentTarget.select()}
                className="min-w-64 flex-1 font-mono text-xs"
              />
              <Button type="button" variant="outline" size="sm" onClick={copyLink}>
                <Copy data-icon="inline-start" />
                Copiar link completo
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={regenerate}
                disabled={isPending}
              >
                <RefreshCw data-icon="inline-start" />
                Regenerar
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              O campo acima mostra o caminho; o botão &quot;Copiar link completo&quot; copia
              a URL com o domínio.
            </p>
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-sm">
                <Switch
                  checked={enabled}
                  onCheckedChange={toggleEnabled}
                  disabled={isPending}
                />
                {enabled ? "Ativo" : "Desativado"}
              </label>
              <span className="text-xs text-muted-foreground">
                {lastSeenAt
                  ? `Último acesso em ${formatDateTime(lastSeenAt)}`
                  : "Nunca acessado"}
              </span>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
