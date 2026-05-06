// Service worker for Bike Map PWA.
// Pass-through fetch handler: satisfies the PWA installability requirement
// without caching or intercepting map tiles / Overpass API requests.
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(clients.claim());
});

self.addEventListener('fetch', (event) => {
  event.respondWith(fetch(event.request));
});
