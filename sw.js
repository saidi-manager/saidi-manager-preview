/* مدرب الصعيد — service worker v66
   1) index.html: network-first بمهلة 3 ثواني — لو الشبكة ما ردّتش بنخدم الكاش فورًا
      والتحديث بيكمل في الخلفية. لو الشبكة فشلت (أوفلاين) بنخدم الكاش.
   2) باقي الأصول: cache-first.
   3) أول ما نسخة جديدة تاخد السيطرة بنبعت للصفحات SAIDI_SW_UPDATED،
      والصفحة هي اللي تقرر وقت الريفريش (مش أثناء ماتش، ولا وهي مش ظاهرة).
   4) version.json شبكة دايمًا، وممنوع يتخزن. */
const CACHE = 'saidi-shell-preview-v20';
// كاش الصور منفصل عشان مايتمسحش مع كل بيلد (٥٢ صورة = ١.٦ ميجا)
const IMG_CACHE = 'saidi-img-preview-v2';
const IMG_RX = /\/assets\/sponsors\//i;
const INDEX_KEY = './index.html';
const NAV_TIMEOUT = 3000;
const SHELL = ['./', './app-192.png', './app-512.png',
  './assets/react.production.min.js', './assets/react-dom.production.min.js',
  './assets/three.min.js', './assets/tailwind.js',
  './assets/firebase-app-compat.js', './assets/firebase-firestore-compat.js',
  './assets/firebase-auth-compat.js',
  './assets/news/result.webp', './assets/news/injury.webp',
  './assets/news/transfer.webp', './assets/news/coach.webp'];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.all(SHELL.map((u) => c.add(u).catch(() => null))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== IMG_CACHE && /^saidi-(shell|img)-preview-/.test(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
      .then(() => self.clients.matchAll({ type: 'window', includeUncontrolled: true }))
      .then((list) => {
        // بنبلّغ الصفحات بس، ومش بنعمل reload من هنا: الصفحة بترجع تقول إن الوقت مناسب
        list.forEach((c) => { try { c.postMessage({ type: 'SAIDI_SW_UPDATED', cache: CACHE }); } catch (err) {} });
      })
  );
});

self.addEventListener('message', (e) => {
  const d = e.data || {};
  if (d.type === 'SAIDI_SKIP_WAITING' || d.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }
  // الصفحة قالت إن اللحظة هادية: نعمل الريفريش ليه هو بس
  if (d.type === 'SAIDI_RELOAD_NOW') {
    const c = e.source;
    if (c && typeof c.navigate === 'function') {
      try { e.waitUntil(c.navigate(c.url)); } catch (err) {}
    }
  }
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;
  if (/version\.json$/i.test(url.pathname)) return;

  if (req.mode === 'navigate') {
    const bypass = /[?&](safe=1|u=[^&]*|v=[^&]*)/.test(url.search);
    if (bypass) {
      e.respondWith(
        fetch(req, { cache: 'reload' }).then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(INDEX_KEY, copy)).catch(() => {});
          }
          return res;
        }).catch(() => caches.match(INDEX_KEY).then((hit) => hit || caches.match('./')).then((r) => r || Response.error()))
      );
      return;
    }
    e.respondWith((async () => {
      const cached = caches.match(INDEX_KEY).then((hit) => hit || caches.match('./'));
      const net = fetch(req, { cache: 'no-store' }).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(INDEX_KEY, copy)).catch(() => {});
        }
        return res;
      });
      // التحديث في الخلفية يكمل حتى لو سبنا الشبكة بعد المهلة
      e.waitUntil(net.catch(() => {}));
      let first;
      try {
        first = await Promise.race([
          net.catch(() => 'FAIL'),
          new Promise((r) => setTimeout(() => r('TIMEOUT'), NAV_TIMEOUT))
        ]);
      } catch (err) { first = 'FAIL'; }
      if (first !== 'TIMEOUT' && first !== 'FAIL') return first;
      const hit = await cached;
      if (hit) return hit;
      const late = await net.catch(() => null);
      return late || Response.error();
    })());
    return;
  }

  e.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(IMG_RX.test(url.pathname) ? IMG_CACHE : CACHE).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      });
    })
  );
});

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(
    self.registration.showNotification(d.title || 'مدرب الصعيد', {
      body: d.body || '',
      icon: './app-192.png',
      badge: './app-192.png',
      dir: 'rtl',
      lang: 'ar',
      tag: d.tag || undefined,
      data: { url: d.url || './' }
    })
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const target = (e.notification.data && e.notification.data.url) || './';
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (c.url.indexOf(self.location.origin) === 0) return c.focus();
      }
      return self.clients.openWindow(target);
    })
  );
});
/* مدرب الصعيد — service worker v66
   1) index.html: network-first بمهلة 3 ثواني — لو الشبكة ما ردّتش بنخدم الكاش فورًا
      والتحديث بيكمل في الخلفية. لو الشبكة فشلت (أوفلاين) بنخدم الكاش.
   2) باقي الأصول: cache-first.
   3) أول ما نسخة جديدة تاخد السيطرة بنبعت للصفحات SAIDI_SW_UPDATED،
      والصفحة هي اللي تقرر وقت الريفريش (مش أثناء ماتش، ولا وهي مش ظاهرة).
   4) version.json شبكة دايمًا، وممنوع يتخزن. */
const CACHE = 'saidi-shell-preview-v19';
// كاش الصور منفصل عشان مايتمسحش مع كل بيلد (٥٢ صورة = ١.٦ ميجا)
const IMG_CACHE = 'saidi-img-preview-v2';
const IMG_RX = /\/assets\/sponsors\//i;
const INDEX_KEY = './index.html';
const NAV_TIMEOUT = 3000;
const SHELL = ['./', './app-192.png', './app-512.png',
  './assets/react.production.min.js', './assets/react-dom.production.min.js',
  './assets/three.min.js', './assets/tailwind.js',
  './assets/firebase-app-compat.js', './assets/firebase-firestore-compat.js',
  './assets/firebase-auth-compat.js',
  './assets/news/result.webp', './assets/news/injury.webp',
  './assets/news/transfer.webp', './assets/news/coach.webp'];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.all(SHELL.map((u) => c.add(u).catch(() => null))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== IMG_CACHE && /^saidi-(shell|img)-preview-/.test(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
      .then(() => self.clients.matchAll({ type: 'window', includeUncontrolled: true }))
      .then((list) => {
        // بنبلّغ الصفحات بس، ومش بنعمل reload من هنا: الصفحة بترجع تقول إن الوقت مناسب
        list.forEach((c) => { try { c.postMessage({ type: 'SAIDI_SW_UPDATED', cache: CACHE }); } catch (err) {} });
      })
  );
});

self.addEventListener('message', (e) => {
  const d = e.data || {};
  if (d.type === 'SAIDI_SKIP_WAITING' || d.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }
  // الصفحة قالت إن اللحظة هادية: نعمل الريفريش ليه هو بس
  if (d.type === 'SAIDI_RELOAD_NOW') {
    const c = e.source;
    if (c && typeof c.navigate === 'function') {
      try { e.waitUntil(c.navigate(c.url)); } catch (err) {}
    }
  }
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;
  if (/version\.json$/i.test(url.pathname)) return;

  if (req.mode === 'navigate') {
    const bypass = /[?&](safe=1|u=[^&]*|v=[^&]*)/.test(url.search);
    if (bypass) {
      e.respondWith(
        fetch(req, { cache: 'reload' }).then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(INDEX_KEY, copy)).catch(() => {});
          }
          return res;
        }).catch(() => caches.match(INDEX_KEY).then((hit) => hit || caches.match('./')).then((r) => r || Response.error()))
      );
      return;
    }
    e.respondWith((async () => {
      const cached = caches.match(INDEX_KEY).then((hit) => hit || caches.match('./'));
      const net = fetch(req, { cache: 'no-store' }).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(INDEX_KEY, copy)).catch(() => {});
        }
        return res;
      });
      // التحديث في الخلفية يكمل حتى لو سبنا الشبكة بعد المهلة
      e.waitUntil(net.catch(() => {}));
      let first;
      try {
        first = await Promise.race([
          net.catch(() => 'FAIL'),
          new Promise((r) => setTimeout(() => r('TIMEOUT'), NAV_TIMEOUT))
        ]);
      } catch (err) { first = 'FAIL'; }
      if (first !== 'TIMEOUT' && first !== 'FAIL') return first;
      const hit = await cached;
      if (hit) return hit;
      const late = await net.catch(() => null);
      return late || Response.error();
    })());
    return;
  }

  e.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(IMG_RX.test(url.pathname) ? IMG_CACHE : CACHE).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      });
    })
  );
});

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(
    self.registration.showNotification(d.title || 'مدرب الصعيد', {
      body: d.body || '',
      icon: './app-192.png',
      badge: './app-192.png',
      dir: 'rtl',
      lang: 'ar',
      tag: d.tag || undefined,
      data: { url: d.url || './' }
    })
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const target = (e.notification.data && e.notification.data.url) || './';
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (c.url.indexOf(self.location.origin) === 0) return c.focus();
      }
      return self.clients.openWindow(target);
    })
  );
});
