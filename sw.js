/* 22.2.22 offline helper.
   The app's own files: always ask the network first, keep a copy, use the copy only when offline (so updates are never stuck).
   Posters and covers: keep them once seen, so lists open instantly. Fonts and the Supabase library: use the copy, refresh it quietly.
   Data (Supabase, TMDB, Open Library searches) is never cached here; the app keeps its own last copy. */
const SHELL = '2222-shell-v1', ART = '2222-art-v1', LIBS = '2222-libs-v1';

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(['./', './index.html', './style.css', './app.js', './config.js', './icon.png', './manifest.webmanifest'])).catch(() => {}));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => ![SHELL, ART, LIBS].includes(k)).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

const put = (name, req, res) => caches.open(name).then(c => c.put(req, res)).catch(() => {});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin === location.origin) {
    e.respondWith(fetch(req).then(res => {
      if (res.ok) put(SHELL, req, res.clone());
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then(hit => hit || caches.match('./index.html'))));
    return;
  }

  const art = url.hostname === 'image.tmdb.org' || url.hostname === 'covers.openlibrary.org' || url.hostname.endsWith('.archive.org');
  if (art) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res.ok || res.type === 'opaque') put(ART, req, res.clone());
      return res;
    })));
    return;
  }

  const lib = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com' || url.hostname === 'cdn.jsdelivr.net';
  if (lib) {
    e.respondWith(caches.match(req).then(hit => {
      const fresh = fetch(req).then(res => { if (res.ok || res.type === 'opaque') put(LIBS, req, res.clone()); return res; }).catch(err => { if (hit) return hit; throw err; });
      return hit || fresh;
    }));
  }
});

/* notifications from the other phone (see README, "Notifications") */
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || '22.2.22', {
    body: d.body || '', icon: 'icon.png?v=4', badge: 'icon.png?v=4', tag: d.tag || undefined, renotify: !!d.tag, data: { url: d.url || './' },
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope);
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const open = list.find(c => c.url.startsWith(self.registration.scope));
    if (open) { open.postMessage({ go: url.hash }); return open.focus(); }
    return self.clients.openWindow(url.href);
  }));
});
