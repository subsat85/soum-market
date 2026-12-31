/* Generated from src/sw.template.js by vite.config.ts */
const PREFIX = 'smart-debt-book-'
const CACHE = PREFIX + '__VERSION__'
const FILES = __FILES__
// The release that still asked for a password. Its "update" button sat behind the login,
// so this version takes over from it at once instead of waiting for a tap.
const LOGIN_RELEASE = PREFIX + '49b1a15640b9'

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
    .then(() => caches.has(LOGIN_RELEASE)).then((old) => { if (old) return self.skipWaiting() }))
})

self.addEventListener('activate', (e) => {
  // Other apps on the same github.io address have their own caches: only ours are removed.
  e.waitUntil(caches.keys()
    .then(async (keys) => {
      await Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k)))
      await self.clients.claim()
      if (keys.includes(LOGIN_RELEASE)) for (const c of await self.clients.matchAll({ type: 'window' })) void c.navigate(c.url).catch(() => {}) // not awaited: the reload itself waits for activation
    }))
})

self.addEventListener('message', (e) => { if (e.data === 'update-now') self.skipWaiting() })

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const hit = await c.match(e.request.mode === 'navigate' ? 'index.html' : e.request, { ignoreSearch: true })
    return hit || fetch(e.request)
  }))
})
