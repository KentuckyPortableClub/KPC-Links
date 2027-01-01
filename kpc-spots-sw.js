/* KPC Spots PWA Service Worker — v2027.01.01-spots-pwa
   Caches ONLY the page shell. NEVER caches live spot data, kpc-spots.json, or external API calls. */
const CACHE_NAME = 'kpc-spots-shell-v20270101h';
const SHELL_FILES = [
  './kpc-spots.html',
  './kpc-spots.webmanifest',
  './kpc-icon-192.png',
  './kpc-icon-512.png',
  './kpc-icon-32.png',
  './kpc-spots-bg.webp',
  './kpc-nav.css',
  './kpc-hunted-parser.js',
  './kpc-gate.js',
  './kpc-tools.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_FILES).catch(() => null))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('kpc-spots-shell-') && k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Never cache spot feeds, relay config, POTA API, QRZ, or cross-origin data
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('kpc-spots.json') || url.pathname.includes('/data/')) return;

  // Network-first for the HTML page so updates go live immediately; cache fallback offline
  if (req.mode === 'navigate' || url.pathname.endsWith('/kpc-spots.html')) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => null);
          }
          return res;
        })
        .catch(() => caches.match(req).then((m) => m || caches.match('./kpc-spots.html')))
    );
    return;
  }

  // Cache-first for static shell assets only
  const isShell = SHELL_FILES.some((f) => url.pathname.endsWith(f.slice(1)));
  if (!isShell) return;

  event.respondWith(
    caches.match(req).then((cached) => cached || fetch(req).then((res) => {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => null);
      }
      return res;
    }))
  );
});

self.addEventListener('push', (event) => {
  let data = { title: 'KPC POTA Spot', body: 'A starred friend is on the air.', url: './kpc-spots.html', tag: 'kpc-spot', alertStyle: 'both' };
  try {
    if (event.data) Object.assign(data, event.data.json());
  } catch (_) {}
  const style = data.alertStyle || 'both';
  const opts = {
    body: data.body || '',
    icon: './kpc-icon-192.png',
    badge: './kpc-icon-192.png',
    tag: data.tag || 'kpc-spot',
    renotify: true,
    silent: style === 'silent' || style === 'vibrate',
    data: { url: data.url || './kpc-spots.html' },
  };
  if (style === 'both' || style === 'vibrate') {
    opts.vibrate = [180, 80, 180];
  }
  event.waitUntil(self.registration.showNotification(data.title || 'KPC Spots', opts));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || './kpc-spots.html';
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (c.url.includes('kpc-spots.html') && 'focus' in c) return c.focus();
      }
      if (clients.openWindow) return clients.openWindow(targetUrl);
    })
  );
});
