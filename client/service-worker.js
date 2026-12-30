// Limpieza de la caché antigua del modo sin conexión.
self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", event => {
  event.waitUntil(Promise.all([
    self.registration.unregister(),
    caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith("mantenimax-shell-")).map(key => caches.delete(key))))
  ]).then(() => self.clients.matchAll({type:"window"})).then(clients => clients.forEach(client => client.navigate(client.url))));
});