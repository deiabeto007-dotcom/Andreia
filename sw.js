/* Service worker do Faísca — gerado no build a partir de src/sw-template.js. */
const VERSION = '78a6350d70e7';
const SHELL_CACHE = `faisca-shell-${VERSION}`;
const SHARE_CACHE = 'faisca-share';
const PRECACHE = ["./","./manifest.webmanifest","./theme-init.js","./icons/icon.svg","./icons/icon-192.png","./icons/icon-512.png","./icons/maskable-512.png","./icons/apple-touch-icon.png","./icons/favicon-32.png","./assets/index-MEXBh2SJ.js","./assets/chat-DH9WN0z8.js","./assets/db-estsCDk6.js","./assets/device-Br822krR.js","./assets/files-CPk-3T8N.js","./assets/gallery-DtFHexmY.js","./assets/home-C2bN4ZJF.js","./assets/image-BDBhKu35.js","./assets/image-BDTaCwYb.js","./assets/image-CWZtCH7t.js","./assets/local-ai-DreUvzXa.js","./assets/modal-bLQpexOS.js","./assets/settings-DJSgwQkc.js","./assets/shared-CppO41jc.js","./assets/text-YqwSIcAI.js","./assets/tools-DPI3G8Bw.js","./assets/viewer-Cv2br2H5.js","./assets/index-Kqvsb-on.css","./assets/sd-turbo.worker-95Yww0I1.js","./assets/transformers.worker-CQu261Km.js"];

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
  // O Betão Music (pasta musica/) é outro app, com o próprio service worker.
  if (url.pathname.startsWith(new URL('./musica/', self.location).pathname)) return;

  if (request.mode === 'navigate') {
    // Rede primeiro (para receber atualizações), com fallback offline.
    event.respondWith((async () => {
      try {
        const fresh = await fetch(request);
        return fresh;
      } catch {
        const cache = await caches.open(SHELL_CACHE);
        return (await cache.match('./')) || Response.error();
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
