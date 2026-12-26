// Fresh copy first, saved copy when the network is slow or gone. Plans change, so the saved one never wins while online.
const NAME = 'rekayasa-bts-1'
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((k) => k !== NAME).map((k) => caches.delete(k)))).then(() => self.clients.claim())))
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || (url.origin !== location.origin && !/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname))) return
  // Built files carry their version in the name, so a saved one is always right.
  const fixed = url.pathname.startsWith('/assets/') || url.hostname.startsWith('fonts.')
  e.respondWith((async () => {
    const box = await caches.open(NAME), key = e.request.mode === 'navigate' ? '/' : e.request, saved = await box.match(key)
    if (fixed && saved) return saved
    const fresh = fetch(e.request).then((r) => { if (r.ok || r.type === 'opaque') void box.put(key, r.clone()); return r })
    if (!saved) return fresh
    fresh.catch(() => undefined)
    const wait = new Promise((ok) => setTimeout(() => ok(saved), 4000))
    return Promise.race([fresh, wait]).catch(() => saved)
  })())
})
