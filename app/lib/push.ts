import "server-only";
import webpush from "web-push";
import { createClient } from "@supabase/supabase-js";

/**
 * Envio de notificação push (Web Push / VAPID), etapa 3 do PWA.
 *
 * Mesma filosofia de lib/whatsapp.ts: aviso é CONSEQUÊNCIA, nunca parte da
 * transação. Se faltar env, se o serviço de push estiver fora ou se uma
 * inscrição estiver morta, quem chamou (abrir chamado, mudar status, ingerir
 * alerta) NÃO pode falhar por causa disso. Tudo aqui engole erro e loga.
 *
 * Quem pode ler as inscrições é o banco, não este arquivo: a leitura passa
 * pela RPC ops_push_targets (SECURITY DEFINER), que exige o segredo
 * PUSH_DISPATCH_SECRET, no mesmo padrão do webhook de alertas
 * (ops_ingest_alert). Nenhuma service role key no app, como sempre.
 */

import type { NotificationKind } from "@/lib/notification-kinds";

export type PushPayload = {
  title: string;
  body: string;
  /** Caminho interno pra onde o clique na notificação leva. */
  url: string;
  /** Agrupa notificações do mesmo assunto (a nova substitui a anterior). */
  tag?: string;
};

type PushTarget = { endpoint: string; p256dh: string; auth: string };

function serverClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );
}

function vapidPronto() {
  const publica = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privada = process.env.VAPID_PRIVATE_KEY;
  // Contato que o servico de push usa se precisar falar com quem envia.
  // Configure VAPID_SUBJECT com o seu email; o valor abaixo e fallback neutro.
  const subject = process.env.VAPID_SUBJECT || "mailto:admin@localhost";
  const segredo = process.env.PUSH_DISPATCH_SECRET;

  if (!publica || !privada || !segredo) {
    console.warn(
      "[push] disparo pulado: faltam NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY ou PUSH_DISPATCH_SECRET."
    );
    return null;
  }

  webpush.setVapidDetails(subject, publica, privada);
  return { segredo };
}

/**
 * Manda o payload pra uma lista de inscrições, em paralelo.
 * 404/410 = inscrição morta (app desinstalado, permissão revogada, endpoint
 * rotacionado): apaga na hora, dentro do mesmo fluxo, senão a tabela vira
 * cemitério e o disparo em lote fica lento.
 */
async function despacha(targets: PushTarget[], payload: PushPayload, segredo: string) {
  if (targets.length === 0) return;

  const corpo = JSON.stringify(payload);
  const supabase = serverClient();

  await Promise.all(
    targets.map(async (t) => {
      try {
        await webpush.sendNotification(
          { endpoint: t.endpoint, keys: { p256dh: t.p256dh, auth: t.auth } },
          corpo
        );
      } catch (err) {
        const status = (err as { statusCode?: number })?.statusCode;
        if (status === 404 || status === 410) {
          await supabase.rpc("ops_push_drop", {
            p_secret: segredo,
            p_endpoint: t.endpoint,
          });
          console.warn("[push] inscrição morta removida (status " + status + ").");
          return;
        }
        console.error("[push] falha ao enviar:", status ?? err);
      }
    })
  );
}

async function buscaAlvos(
  segredo: string,
  audience: "equipe" | "cliente",
  opts: { clientId?: string; excludeUserId?: string; kind?: NotificationKind } = {}
): Promise<PushTarget[]> {
  const supabase = serverClient();
  // p_kind faz o banco DESCARTAR quem desligou este tipo, antes de qualquer
  // envio. Filtrar depois seria inútil: o aparelho já teria vibrado.
  const { data, error } = await supabase.rpc("ops_push_targets", {
    p_secret: segredo,
    p_audience: audience,
    p_client_id: opts.clientId ?? null,
    p_exclude_user_id: opts.excludeUserId ?? null,
    p_kind: opts.kind ?? null,
  });

  if (error) {
    console.error("[push] não consegui listar destinatários:", error.message);
    return [];
  }
  return (data ?? []) as PushTarget[];
}

/**
 * Push pra equipe (owners ativos e inscritos).
 * `excludeUserId` existe pra nunca notificar alguém da ação que ele mesmo
 * acabou de fazer: abrir um chamado interno não pode virar push no
 * celular de quem abriu.
 */
export async function enviaPushEquipe(
  payload: PushPayload,
  opts: { excludeUserId?: string; kind: NotificationKind }
) {
  const pronto = vapidPronto();
  if (!pronto) return;
  const alvos = await buscaAlvos(pronto.segredo, "equipe", {
    excludeUserId: opts.excludeUserId,
    kind: opts.kind,
  });
  await despacha(alvos, payload, pronto.segredo);
}

/**
 * Push pro cliente (dispositivos inscritos pelo portal daquele cliente).
 * A RPC ainda revalida, no momento do disparo, que o cliente está ativo e com
 * portal habilitado: a inscrição pode ter sido criada antes de alguém
 * desativar o cliente.
 */
export async function enviaPushCliente(
  clientId: string,
  payload: PushPayload,
  kind: NotificationKind
) {
  const pronto = vapidPronto();
  if (!pronto) return;
  const alvos = await buscaAlvos(pronto.segredo, "cliente", { clientId, kind });
  await despacha(alvos, payload, pronto.segredo);
}
