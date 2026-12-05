/* Service worker do Betão Music: guarda o app para abrir rápido e offline.
   O áudio e as buscas sempre vêm da rede (nunca são guardados). */
const VERSION = 'betao-music-v6';
const SHELL = [
  './', './index.html', './manifest.webmanifest', './css/app.css',
  './js/main.js', './js/spotify.js', './js/dom.js', './js/api.js', './js/genres.js', './js/library.js', './js/player.js', './js/queue.js',
  './img/capa.jpg', './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/favicon-32.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('betao-music-') && k !== VERSION).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith(new URL('./', self.location).pathname)) return;
  // Rede primeiro (pega atualizações); sem rede, usa a cópia guardada.
  event.respondWith((async () => {
    try {
      // "no-cache": confere com o servidor sempre, para não ficar preso numa versão antiga
      const fresh = await fetch(request.url, { cache: 'no-cache', credentials: 'same-origin' });
      if (fresh.ok && fresh.type === 'basic') {
        const copy = fresh.clone();
        caches.open(VERSION).then((c) => c.put(request, copy)).catch(() => {});
      }
      return fresh;
    } catch {
      const cached = await caches.match(request, { ignoreSearch: true });
      if (cached) return cached;
      if (request.mode === 'navigate') return (await caches.match('./index.html')) || Response.error();
      return Response.error();
    }
  })());
});
