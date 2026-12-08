// Notifications des minuteurs (ajouté au service worker de l'app). L'app à l'écran sonne déjà elle-même : pas de doublon.
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = {}; }
  e.waitUntil((async () => {
    const fenetres = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    if (fenetres.some((c) => c.visibilityState === "visible")) return;
    await self.registration.showNotification(d.titre || "Minuteur", {
      body: d.corps || "Prenez la température.", tag: d.tag || "minuteur", renotify: true, requireInteraction: true,
      vibrate: [500, 200, 500, 200, 900], icon: "icon-192.png", badge: "icon-192.png", data: { url: self.registration.scope },
    });
  })());
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const fenetres = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    if (fenetres.length) return fenetres[0].focus();
    return self.clients.openWindow((e.notification.data && e.notification.data.url) || "./");
  })());
});
