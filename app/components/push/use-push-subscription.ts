"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * Estado e ações de inscrição em push, compartilhado pelo lado equipe (sino no
 * cabeçalho) e pelo lado cliente (portal).
 *
 * Duas armadilhas do iPhone que moldaram este arquivo:
 *
 * 1. No iOS, push SÓ existe com o app instalado na Tela de Início. Em aba
 *    normal do Safari o próprio `window.PushManager` não existe. Por isso
 *    "não suportado" no iPhone não é um beco sem saída: é o gancho pra
 *    explicar como instalar (estado "precisa_instalar").
 * 2. `Notification.requestPermission()` no iOS só funciona dentro de um gesto
 *    de clique. Chamar no carregamento da página falha em silêncio, sem erro
 *    nenhum. Por isso a permissão só é pedida dentro de `ativar()`, que sempre
 *    nasce de um clique de verdade.
 */

export type PushStatus =
  | "carregando"
  | "precisa_instalar"
  | "sem_suporte"
  | "bloqueado"
  | "desativado"
  | "ativado";

function base64UrlParaUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const normal = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(normal);
  const saida = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) saida[i] = raw.charCodeAt(i);
  return saida;
}

function ehIOS() {
  if (typeof navigator === "undefined") return false;
  return (
    /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    // iPad moderno se identifica como Mac; o toque é o que o denuncia.
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

function ehStandalone() {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export type PushHandlers = {
  salvar: (sub: {
    endpoint: string;
    p256dh: string;
    auth: string;
    userAgent?: string;
  }) => Promise<{ error?: string; success?: string }>;
  remover: (endpoint: string) => Promise<{ error?: string; success?: string }>;
};

export function usePushSubscription(vapidPublicKey: string, handlers: PushHandlers) {
  const [status, setStatus] = useState<PushStatus>("carregando");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [iOS, setIOS] = useState(false);

  useEffect(() => {
    let vivo = true;

    async function detecta() {
      const naTelaDeInicio = ehStandalone();
      setIOS(ehIOS());

      const suportado =
        typeof window !== "undefined" &&
        "serviceWorker" in navigator &&
        "PushManager" in window &&
        "Notification" in window;

      if (!suportado) {
        if (!vivo) return;
        // iPhone fora da Tela de Início: não é falta de suporte, é falta de
        // instalação. Instalado, o mesmo Safari passa a ter PushManager.
        setStatus(ehIOS() && !naTelaDeInicio ? "precisa_instalar" : "sem_suporte");
        return;
      }

      if (Notification.permission === "denied") {
        if (!vivo) return;
        setStatus("bloqueado");
        return;
      }

      try {
        const registro = await navigator.serviceWorker.ready;
        const atual = await registro.pushManager.getSubscription();
        if (!vivo) return;
        setStatus(atual ? "ativado" : "desativado");
      } catch {
        if (!vivo) return;
        setStatus("desativado");
      }
    }

    detecta();
    return () => {
      vivo = false;
    };
  }, []);

  const ativar = useCallback(async () => {
    setErro(null);
    setOcupado(true);
    try {
      const permissao = await Notification.requestPermission();
      if (permissao !== "granted") {
        setStatus(permissao === "denied" ? "bloqueado" : "desativado");
        return;
      }

      const registro = await navigator.serviceWorker.ready;
      const existente = await registro.pushManager.getSubscription();
      const sub =
        existente ??
        (await registro.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: base64UrlParaUint8Array(vapidPublicKey),
        }));

      const json = sub.toJSON() as {
        endpoint?: string;
        keys?: { p256dh?: string; auth?: string };
      };

      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
        setErro("O navegador devolveu uma inscrição incompleta.");
        return;
      }

      const resposta = await handlers.salvar({
        endpoint: json.endpoint,
        p256dh: json.keys.p256dh,
        auth: json.keys.auth,
        userAgent: navigator.userAgent.slice(0, 400),
      });

      if (resposta.error) {
        // Não deixa inscrição órfã no navegador se o servidor recusou.
        await sub.unsubscribe().catch(() => {});
        setErro(resposta.error);
        setStatus("desativado");
        return;
      }

      setStatus("ativado");
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não consegui ativar as notificações.");
    } finally {
      setOcupado(false);
    }
  }, [handlers, vapidPublicKey]);

  const desativar = useCallback(async () => {
    setErro(null);
    setOcupado(true);
    try {
      const registro = await navigator.serviceWorker.ready;
      const sub = await registro.pushManager.getSubscription();
      if (sub) {
        await handlers.remover(sub.endpoint);
        await sub.unsubscribe().catch(() => {});
      }
      setStatus("desativado");
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não consegui desativar.");
    } finally {
      setOcupado(false);
    }
  }, [handlers]);

  return { status, ocupado, erro, iOS, ativar, desativar };
}
