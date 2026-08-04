"use client";

import { useEffect } from "react";

/**
 * Registra o service worker (public/sw.js) uma vez, no carregamento do
 * app inteiro (montado no RootLayout, fora de qualquer condicional de
 * autenticação - o registro em si não depende de sessão). Silencioso em
 * navegadores sem suporte, não quebra nada.
 */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Falha de registro não é crítica pro app funcionar, só pro PWA/push.
    });
  }, []);

  return null;
}
