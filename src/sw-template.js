/* Service worker do Faísca — gerado no build a partir de src/sw-template.js. */
const VERSION = '__VERSION__';
const SHELL_CACHE = `faisca-shell-${VERSION}`;
const SHARE_CACHE = 'faisca-share';
const PRECACHE = self.__PRECACHE__;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(PRECACHE)),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys.filter((k) => k.startsWith('faisca-shell-') && k !== SHELL_CACHE).map((k) => caches.delete(k)),
    );
    await self.clients.claim();
  })());
});

/** Recebe arquivos compartilhados por outros apps do Android (Web Share Target). */
async function handleShareTarget(request) {
  try {
    const form = await request.formData();
    const cache = await caches.open(SHARE_CACHE);
    const keys = await cache.keys();
    await Promise.all(keys.map((k) => cache.delete(k)));
    const files = form.getAll('media').filter((f) => f && typeof f === 'object' && f.size);
    let i = 0;
    for (const file of files.slice(0, 10)) {
      await cache.put(
        new Request(`./__shared/${i++}`),
        new Response(file, {
          headers: {
            'content-type': file.type || 'application/octet-stream',
            'x-file-name': encodeURIComponent(file.name || `arquivo-${i}`),
          },
        }),
      );
    }
    const text = [form.get('title'), form.get('text')].filter(Boolean).join('\n').slice(0, 4000);
    if (text) await cache.put(new Request('./__shared/text'), new Response(text));
  } catch (err) {
    // Sem arquivos válidos: apenas abre o app.
  }
  return Response.redirect('./#/compartilhado', 303);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (request.method === 'POST' && url.origin === self.location.origin && url.pathname.endsWith('/share-target')) {
    event.respondWith(handleShareTarget(request));
    return;
  }
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    // Rede primeiro (para receber atualizações), com fallback offline.
    event.respondWith((async () => {
      const cache = await caches.open(SHELL_CACHE);
      try {
        const fresh = await fetch(request);
        // Páginas extras (ex.: o jogo em ./jogo/) também ficam disponíveis offline.
        if (fresh.ok && fresh.type === 'basic') cache.put(request.url.split('#')[0].split('?')[0], fresh.clone()).catch(() => {});
        return fresh;
      } catch {
        return (await cache.match(request, { ignoreSearch: true })) || (await cache.match('./')) || Response.error();
      }
    })());
    return;
  }

  // Arquivos do app: cache primeiro (são versionados por hash).
  event.respondWith((async () => {
    const cached = await caches.match(request, { ignoreSearch: true });
    if (cached) return cached;
    const response = await fetch(request);
    if (response.ok && response.type === 'basic') {
      const copy = response.clone();
      caches.open(SHELL_CACHE).then((c) => c.put(request, copy)).catch(() => {});
    }
    return response;
  })());
});
