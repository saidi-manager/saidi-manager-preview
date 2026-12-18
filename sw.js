/* Saidi Manager preview service worker, build 616. */
const CHANNEL = 'preview';
const BUILD = '616AM344';
const CACHE = `saidi-shell-${CHANNEL}-${BUILD}`;
const IMG_CACHE = `saidi-img-${CHANNEL}-${BUILD}`;
const INDEX_KEY = './index.html';
const SHELL = ['./', './app-192.png', './app-512.png',
  './assets/react.production.min.js', './assets/react-dom.production.min.js',
  './assets/three.min.js', './assets/tailwind.js',
  './assets/firebase-app-compat.js', './assets/firebase-firestore-compat.js',
  './assets/firebase-auth-compat.js',
  './assets/news/result.webp', './assets/news/injury.webp',
  './assets/news/transfer.webp', './assets/news/coach.webp'];
const IMG_RX = /\/(?:assets\/img|assets\/news|assets\/sponsors)\//i;
const CODE_RX = /\.(?:m?js|css)$/i;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(SHELL.map((url) => cache.add(url).catch(() => undefined)));
    /* AM334: skipWaiting رجع هنا. الـreload القديم كان جاي من broadcast الـSAIDI_SW_UPDATED
       اللي كان في activate (اتشال في AM329)، مش من skipWaiting نفسه — وclients.claim مش بيعمل reload.
       الجديد بيتفعّل فورًا من غير أي رسالة ومن غير أي reload، والقديم بيقفل. */
    try { await self.skipWaiting(); } catch (_) {}
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    const oldPreviewCaches = keys.filter((key) =>
      /^saidi-(?:shell|img)-preview-/.test(key) && key !== CACHE && key !== IMG_CACHE
    );
    await Promise.all(oldPreviewCaches.map((key) => caches.delete(key)));
    await self.clients.claim();
    /* AM329: مفيش broadcast لـSAIDI_SW_UPDATED. الصفحة بتسأل بنفسها (SAIDI_SW_QUERY)
       لما تبقى مش في ماتش، وبعدها اللاعب هو اللي يقرر يحدّث. */
  })());
});

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'SAIDI_SW_QUERY') {
    try {
      const reg = self.registration;
      if (event.source) {
        event.source.postMessage({
          type: 'SAIDI_SW_STATE',
          waiting: !!(reg && reg.waiting),
          active: !!(reg && reg.active),
          cache: CACHE
        });
      }
    } catch (_) {}
    return;
  }
  if (data.type === 'SAIDI_SKIP_WAITING' || data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }
  /* AM334: SAIDI_RELOAD_NOW اتشال — مفيش أي مسار reload في الـSW. */
});

async function networkFirst(request, cacheName, cacheKey) {
  try {
    const response = await fetch(request, { cache: 'no-store' });
    if (response && response.ok) {
      const copy = response.clone();
      caches.open(cacheName).then((cache) => cache.put(cacheKey || request, copy)).catch(() => {});
    }
    return response;
  } catch (_) {
    const cached = await caches.match(cacheKey || request);
    return cached || Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  let url;
  try { url = new URL(request.url); } catch (_) { return; }
  if (url.origin !== self.location.origin) return;
  if (/version\.json$/i.test(url.pathname)) return;

  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request, CACHE, INDEX_KEY));
    return;
  }

  if (request.destination === 'script' || request.destination === 'style' || CODE_RX.test(url.pathname)) {
    event.respondWith(networkFirst(request, CACHE));
    return;
  }

  event.respondWith((async () => {
    const cached = await caches.match(request);
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response && response.ok && response.type === 'basic') {
        const cacheName = IMG_RX.test(url.pathname) ? IMG_CACHE : CACHE;
        caches.open(cacheName).then((cache) => cache.put(request, response.clone())).catch(() => {});
      }
      return response;
    } catch (_) {
      return Response.error();
    }
  })());
});

self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; }
  catch (_) { data = { body: event.data ? event.data.text() : '' }; }
  event.waitUntil(self.registration.showNotification(data.title || 'مدرب الصعيد', {
    body: data.body || '', icon: './app-192.png', badge: './app-192.png',
    dir: 'rtl', lang: 'ar', tag: data.tag || undefined,
    data: { url: data.url || './' }
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || './';
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
    for (const client of clients) {
      if (client.url.startsWith(self.location.origin)) return client.focus();
    }
    return self.clients.openWindow(target);
  }));
});
