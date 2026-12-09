const root = new URL(self.registration.scope);
const prefix = 'patsy-shell:' + root.pathname + ':';
const cacheName = prefix + '1';
const shell = new URL('index.html', root).href;
const assets = ['manifest.webmanifest', 'icon-192.png', 'icon-512.png'].map(path => new URL(path, root).href);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll([shell, ...assets].map(url => new Request(url, {cache: 'reload'})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(prefix) && key !== cacheName) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const home = url.origin === root.origin && (url.pathname === root.pathname || url.pathname === new URL(shell).pathname);
  if (request.mode === 'navigate' && home) {
    event.respondWith((async () => {
      const cache = await caches.open(cacheName);
      try {
        const response = await fetch(request);
        if (response.ok && !response.redirected && response.headers.get('content-type')?.includes('text/html')) {
          await cache.put(shell, response.clone());
          return response;
        }
        return await cache.match(shell) || response;
      } catch (error) {
        const offline = await cache.match(shell);
        if (offline) return offline;
        throw error;
      }
    })());
  } else if (assets.includes(url.href)) {
    event.respondWith(caches.open(cacheName).then(async cache => await cache.match(request) || fetch(request)));
  }
});
