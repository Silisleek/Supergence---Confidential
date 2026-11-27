// Supergence Service Worker — PWA Standalone Engine
const CACHE_NAME = 'supergence-sw-v2';

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  // Pass-through API/auth requests directly to network; cache fallback only for static GET assets
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/__session')) return;
  event.respondWith(
    fetch(event.request).catch(() => caches.match(event.request))
  );
});
