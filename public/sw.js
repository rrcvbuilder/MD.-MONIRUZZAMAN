const CACHE = 'mmk-inspect-v4';

self.addEventListener('install', (e) => {
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      if (clients.length > 0) {
        return clients[0].focus();
      }
      return self.clients.openWindow('/');
    })
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SHOW_REMINDER') {
    const { title, body, tag } = event.data;
    self.registration.showNotification(title || 'MM Knitwear Reminder', {
      body: body || 'Order status reminder',
      icon: '/icon.svg',
      badge: '/icon.svg',
      tag: tag || 'mmk-daily-reminder',
      vibrate: [200, 100, 200],
      requireInteraction: false,
    });
  }
});
