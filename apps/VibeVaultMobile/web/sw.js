const CACHE = 'vibevault-mobile-shell-fbefd54071926651abf7';
const ASSETS = ['./', './index.html', './styles.css', './app.mjs', './vault-crypto.mjs', './session.mjs', './storage.mjs', './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png', './icon-maskable.png'];
const base = new URL('./', self.location.href);
const permitted = new Set(ASSETS.map(path => new URL(path, base).href));
self.addEventListener('install', event => {
  // Do not skipWaiting: an update must not replace a running, unlocked app.
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('vibevault-mobile-shell-') && key !== CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || !permitted.has(event.request.url)) return;
  // Only fixed application assets enter this cache. No vault files or user data.
  event.respondWith(caches.open(CACHE).then(async cache => (await cache.match(event.request)) || fetch(event.request)));
});
