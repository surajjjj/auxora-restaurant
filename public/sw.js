/* Keeps the app shell on the device so billing opens without internet. API calls are never cached here. */
const C = 'restro-v5';
const SHELL = ['/', '/manifest.json', '/assets/app.css?v=5', '/assets/offline.js?v=5', '/assets/features.js?v=5', '/assets/app.js?v=5', '/assets/icon-192.png', '/assets/vendor/react.production.min.js', '/assets/vendor/react-dom.production.min.js', '/assets/vendor/htm.umd.js', '/assets/vendor/qrcode.js'];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('restro-') && x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  const home = e.request.mode === 'navigate' && !/\.\w+$/.test(u.pathname);
  if (!home && !SHELL.includes(u.pathname + u.search)) return;
  const key = home ? '/' : e.request;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const k = r.clone(); caches.open(C).then(c => c.put(key, k)); } return r; }).catch(() => caches.match(key).then(r => r || Response.error())));
});
