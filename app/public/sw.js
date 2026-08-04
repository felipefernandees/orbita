// Service worker da Órbita. Servido da raiz de public/ de propósito: um
// service worker só controla o que está no seu escopo pra baixo (mesmo
// diretório e subdiretórios), então precisa estar em / pra valer pro app
// inteiro, não só numa rota.
//
// Duas responsabilidades: (1) existir com um handler de fetch, que é
// critério de instalabilidade do Chrome/Android (o iOS não exige isso pra
// "Adicionar à Tela de Início", mas não atrapalha); (2) receber e mostrar
// push (etapa 3), incluindo clique na notificação.

const ICON = "/icons/icon-192.png";
const BADGE = "/icons/icon-192-maskable.png";

self.addEventListener("install", (event) => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

// Passthrough puro: este app não tem modo offline (é operação em tempo
// real contra o Supabase), então não faz sentido cachear respostas. O
// handler existe só pra satisfazer o critério de instalabilidade.
self.addEventListener("fetch", (event) => {});

self.addEventListener("push", (event) => {
  if (!event.data) return;

  let payload;
  try {
    payload = event.data.json();
  } catch {
    payload = { title: "Órbita", body: event.data.text() };
  }

  const title = payload.title || "Órbita";
  const options = {
    body: payload.body || "",
    icon: ICON,
    badge: BADGE,
    data: { url: payload.url || "/" },
    tag: payload.tag,
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

// Foca uma aba já aberta na URL de destino, se existir; senão abre uma nova.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || "/";

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientsList) => {
      for (const client of clientsList) {
        const clientUrl = new URL(client.url);
        if (clientUrl.pathname === targetUrl && "focus" in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
