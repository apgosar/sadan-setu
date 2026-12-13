// Installability only: pages and data always come from the network, so nobody ever sees stale records.
// A failed navigation (no signal) shows a short offline note instead of the browser's error page.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))
self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate') return
  event.respondWith(
    fetch(event.request).catch(
      () => new Response('<!doctype html><meta name="viewport" content="width=device-width"><body style="font-family:sans-serif;background:#09090b;color:#e4e4e7;padding:2rem"><h1>You are offline</h1><p>Connect to the internet and try again.</p>', { headers: { 'Content-Type': 'text/html' } }),
    ),
  )
})
