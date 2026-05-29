/* eslint-disable no-restricted-globals */
self.addEventListener("push", (event) => {
  let title = "Ken Workspace";
  let body = "";
  let url = "/calendar";
  let tag = "ken-calendar";
  try {
    if (event.data) {
      const j = event.data.json();
      if (j && typeof j === "object") {
        if (typeof j.title === "string") title = j.title;
        if (typeof j.body === "string") body = j.body;
        if (typeof j.url === "string") url = j.url;
        if (typeof j.tag === "string") tag = j.tag;
      }
    }
  } catch {
    /* ignore */
  }
  const icon = "/pwa/icon-192.png";
  event.waitUntil(
    (async () => {
      await self.registration.showNotification(title, {
        body: body || "Calendar",
        icon,
        badge: icon,
        data: { url },
        tag,
        requireInteraction: true,
        silent: false,
      });
      const payload = {
        type: "push-received",
        title,
        body: body || "",
        url,
        at: Date.now(),
      };
      const clients = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      for (const client of clients) {
        client.postMessage(payload);
      }
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const raw = event.notification.data?.url || "/calendar";
  const origin = new URL(self.registration.scope).origin;
  const full = raw.startsWith("http") ? raw : `${origin}${raw.startsWith("/") ? raw : `/${raw}`}`;
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      const path = full.startsWith(origin) ? full.slice(origin.length) : full;
      for (const c of list) {
        if (!c.url.startsWith(origin) || !("focus" in c)) continue;
        return c.focus().then(async () => {
          if ("navigate" in c && typeof c.navigate === "function") {
            try {
              await c.navigate(path);
            } catch {
              /* fall through to postMessage */
            }
          }
          if (c.postMessage) {
            c.postMessage({ type: "push-navigate", url: path });
          }
        });
      }
      if (clients.openWindow) return clients.openWindow(full);
    }),
  );
});

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});
