/* Saidi Manager preview service worker — build-versioned cache.
   Version key = ETag (or Last-Modified) of ./index.html, fetched with HEAD (a few hundred bytes).
   No silent stale shell: when the cached shell is served because the network failed,
   the page is told SAIDI_SW_STALE and shows a banner. */
const CHANNEL = 'preview';
const INDEX_KEY = './index.html';
const VERSION_UNKNOWN = 'unversioned';
let VERSION = VERSION_UNKNOWN;
let CACHE = `saidi-shell-${CHANNEL}-${VERSION_UNKNOWN}`;
let IMG_CACHE = `saidi-img-${CHANNEL}-${VERSION_UNKNOWN}`;

const SHELL = ['./', './app-192.png', './app-512.png',
  './assets/react.production.min.js', './assets/react-dom.production.min.js',
  './assets/three.min.js', './assets/tailwind.js',
  './assets/firebase-app-compat.js', './assets/firebase-firestore-compat.js',
  './assets/firebase-auth-compat.js',
  './assets/news/result.webp', './assets/news/injury.webp',
  './assets/news/transfer.webp', './assets/news/coach.webp'];
const IMG_RX = /\/(?:assets\/img|assets\/news|assets\/sponsors)\//i;
const CODE_RX = /\.(?:m?js|css)$/i;

function setVersion(v) {
  VERSION = v || VERSION_UNKNOWN;
  CACHE = `saidi-shell-${CHANNEL}-${VERSION}`;
  IMG_CACHE = `saidi-img-${CHANNEL}-${VERSION}`;
}

/* Resolved once per SW lifetime, and re-resolved lazily if the SW was restarted
   (module state resets when the browser stops the worker). */
let versionP = null;
function ensureVersion() {
  if (versionP) return versionP;
  versionP = (async () => {
    const v = await resolveVersion();
    setVersion(v || VERSION_UNKNOWN);
    return VERSION;
  })();
  return versionP;
}

/* HEAD on index.html: ETag, else Last-Modified. null means "unknown — keep the old cache working". */
async function resolveVersion() {
  try {
    const res = await fetch(INDEX_KEY + '?v=' + Date.now(), { method: 'HEAD', cache: 'no-store' });
    if (!res || !res.ok) return null;
    const raw = res.headers.get('ETag') || res.headers.get('Last-Modified');
    if (!raw) return null;
    const token = raw.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);
    return token || null;
  } catch (_) {
    return null;
  }
}

async function tell(type, extra) {
  try {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      try { client.postMessage(Object.assign({ type: type, version: VERSION, cache: CACHE }, extra || {})); } catch (_) {}
    }
  } catch (_) {}
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const v = await resolveVersion();
    if (!v) {
      /* Metadata unavailable: do not build a new shell. Keep whatever cache is already working. */
      setVersion(VERSION_UNKNOWN);
      await self.skipWaiting();
      return;
    }
    setVersion(v);
    const cache = await caches.open(CACHE);
    await Promise.all(SHELL.map((url) => cache.add(url).catch(() => undefined)));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    if (VERSION !== VERSION_UNKNOWN) {
      const keys = await caches.keys();
      const stale = keys.filter((key) =>
        /^saidi-(?:shell|img)-preview-/.test(key) && key !== CACHE && key !== IMG_CACHE
      );
      await Promise.all(stale.map((key) => caches.delete(key)));
    }
    await self.clients.claim();
    await tell('SAIDI_SW_UPDATED');
  })());
});

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'SAIDI_SKIP_WAITING' || data.type === 'SKIP_WAITING') { self.skipWaiting(); return; }
  if (data.type === 'SAIDI_CHECK_UPDATE') { event.waitUntil(tell('SAIDI_SW_VERSION', {})); return; }
  if (data.type === 'SAIDI_RELOAD_NOW') {
    const client = event.source;
    if (client && typeof client.navigate === 'function') {
      try { event.waitUntil(client.navigate(client.url)); } catch (_) {}
    }
  }
});

/* Any shell cache we know about, newest first — used only when the network failed. */
async function anyShell() {
  try {
    const keys = await caches.keys();
    let shells = keys.filter((k) => /^saidi-shell-preview-/.test(k));
    const versioned = shells.filter((k) => !/-unversioned$/.test(k));
    if (versioned.length) shells = versioned;   /* never prefer the throwaway cache */
    for (const k of shells) {
      const hit = await caches.open(k).then((c) => c.match(INDEX_KEY));
      if (hit) return hit;
    }
  } catch (_) {}
  return null;
}

async function networkFirst(request, cacheName, cacheKey, isDocument) {
  try {
    const response = await fetch(request, { cache: 'no-store' });
    if (response && response.ok) {
      const copy = response.clone();
      caches.open(cacheName).then((cache) => cache.put(cacheKey || request, copy)).catch(() => {});
    }
    return response;
  } catch (_) {
    let cached = await caches.match(cacheKey || request);
    if (!cached && isDocument) cached = await anyShell();
    if (cached && isDocument) {
      /* Serving a shell the network could not confirm: say so out loud. */
      try { event_postStale(); } catch (_) {}
    }
    return cached || Response.error();
  }
}

/* kept outside so the catch above stays readable */
let __staleOnce = 0;
function event_postStale() {
  const now = Date.now();
  if (now - __staleOnce < 4000) return;
  __staleOnce = now;
  tell('SAIDI_SW_STALE');
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  let url;
  try { url = new URL(request.url); } catch (_) { return; }
  if (url.origin !== self.location.origin) return;
  if (/version\.json$/i.test(url.pathname)) return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try { await ensureVersion(); } catch (_) {}
      try {
        const response = await fetch(request, { cache: 'no-store' });
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(INDEX_KEY, copy)).catch(() => {});
        }
        return response;
      } catch (_) {
        let cached = await caches.match(INDEX_KEY);
        if (!cached) cached = await anyShell();
        if (cached) event_postStale();
        return cached || Response.error();
      }
    })());
    return;
  }

  if (request.destination === 'script' || request.destination === 'style' || CODE_RX.test(url.pathname)) {
    event.respondWith((async () => { try { await ensureVersion(); } catch (_) {} return networkFirst(request, CACHE); })());
    return;
  }

  event.respondWith((async () => {
    const cached = await caches.match(request);
    if (cached) return cached;
    try {
      await ensureVersion();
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
