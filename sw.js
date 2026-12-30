/* Retire the legacy offline cache. Live organization data requires the server. */
self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('tfsp-')).map(key => caches.delete(key)));
    await self.registration.unregister();
    await self.clients.claim();
    for (const client of await self.clients.matchAll({ type: 'window' })) {
      if (new URL(client.url).origin === self.location.origin) client.navigate(client.url);
    }
  })());
});
