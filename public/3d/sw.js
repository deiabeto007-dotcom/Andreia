/* Service worker do Faísca 3D: guarda o app para abrir rápido e offline.
   Rede primeiro (sempre pega a versão nova); sem rede, usa a cópia guardada. */
const VERSION = 'faisca-3d-v3';
const SHELL = [
  './', './index.html', './manifest.webmanifest', './css/app.css',
  './js/main.js', './js/dom.js', './js/store.js', './js/mesh.js', './js/image.js', './js/viewer.js',
  './js/cloud-utils.js', './js/paint.js', './js/cloud.js', './js/horde.js', './js/depth.worker.js',
  './vendor/three/three.module.min.js', './vendor/three/three.core.min.js',
  './vendor/three/addons/OrbitControls.js', './vendor/three/addons/GLTFLoader.js', './vendor/three/addons/STLLoader.js',
  './vendor/three/addons/OBJLoader.js', './vendor/three/addons/FontLoader.js', './vendor/three/addons/TextGeometry.js',
  './vendor/three/addons/GLTFExporter.js', './vendor/three/addons/STLExporter.js', './vendor/three/addons/OBJExporter.js',
  './vendor/three/addons/BufferGeometryUtils.js', './vendor/gradio-client.min.js',
  './vendor/fonts/sans.typeface.json',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/favicon-32.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('faisca-3d-') && k !== VERSION).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith(new URL('./', self.location).pathname)) return;
  event.respondWith((async () => {
    try {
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
