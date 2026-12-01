/* Sea Report service worker.
   App files: served from cache instantly and refreshed in the background
   (stale-while-revalidate), so the app opens with no signal and picks up
   new deploys on the next launch.
   Forecast API calls are left alone: app.js keeps the last forecast in
   localStorage with its real fetch time, and shows it when offline. */
'use strict';

const VERSION = 'v2';
const SHELL = `sea-report-shell-${VERSION}`;
const SHELL_FILES = ['./', './index.html', './styles.css', './app.js', './manifest.webmanifest',
  './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('sea-report-shell-') && k !== SHELL).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) e.respondWith(staleWhileRevalidate(req, e));
});

async function staleWhileRevalidate(req, event) {
  const cache = await caches.open(SHELL);
  // Every page load (any #route) is the same app page.
  const key = req.mode === 'navigate' ? './index.html' : req;
  const cached = await cache.match(key, { ignoreSearch: true });
  const update = fetch(req).then((res) => {
    if (res.ok) cache.put(key, res.clone());
    return res;
  }).catch(() => null);
  if (cached) {
    event.waitUntil(update);
    return cached;
  }
  return (await update) || new Response('Offline', { status: 503 });
}
