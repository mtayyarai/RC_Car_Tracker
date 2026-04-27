// Simple offline-first service worker. Pre-cache the app shell, network-first for everything else.

const CACHE = 'rc-laptimer-v1';
const SHELL = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './favicon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './js/app.js',
  './js/router.js',
  './js/dom.js',
  './js/db.js',
  './js/state.js',
  './js/timing.js',
  './js/geometry.js',
  './js/color.js',
  './js/sampling.js',
  './js/audio.js',
  './js/camera.js',
  './js/wakeLock.js',
  './js/csv.js',
  './js/detection.js',
  './js/pages/splash.js',
  './js/pages/newSession.js',
  './js/pages/session.js',
  './js/pages/history.js',
  './js/pages/sessionDetail.js',
  './js/pages/settings.js',
  './workers/colorDetect.worker.js',
  './workers/motionDetect.worker.js'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  // Network-first for navigations so updates ship; cache fallback for offline.
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).catch(() => caches.match('./index.html'))
    );
    return;
  }
  e.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        // Opaque/cross-origin: don't cache.
        if (!res || res.status !== 200 || res.type !== 'basic') return res;
        const clone = res.clone();
        caches.open(CACHE).then((c) => c.put(req, clone));
        return res;
      }).catch(() => caches.match(req));
    })
  );
});
