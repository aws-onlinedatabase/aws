// Receives alerts while the app is closed. Pages are never stored here, so the app is always the newest version.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('push', (e) => {
  let m = {};
  try { m = e.data.json(); } catch { /* shown as a general message */ }
  e.waitUntil(self.registration.showNotification(m.title || 'Weather Station', { body: m.body || 'Open the app to see the alerts.', tag: m.tag || 'alert', renotify: true, requireInteraction: !!m.critical, icon: '/icon-192.png', badge: '/badge-96.png', data: { url: m.url || '/#/alerts' } }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data.url, self.location.origin);
  if (url.origin !== self.location.origin) return;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (all) => {
    const open = all.find((c) => new URL(c.url).origin === url.origin);
    if (open) try { await open.navigate(url.href); return await open.focus(); } catch { /* open a new window */ }
    return self.clients.openWindow(url.href);
  }));
});
