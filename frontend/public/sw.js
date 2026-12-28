/* Service worker do shell do NX FINANCE.
   Não intercepta a API (outra origem) nem dados financeiros: apenas o shell
   estático do frontend, para abrir offline. */
const CACHE = 'nx-finance-shell-v3'
const SHELL = ['/', '/index.html', '/manifest.webmanifest', '/favicon.svg', '/nx-maskable.svg']

self.addEventListener('install', event => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then(cache => cache.addAll(SHELL))
      .then(async () => {
        const cache = await caches.open(CACHE)
        const shell = await cache.match('/index.html')
        const html = await shell?.text() || ''
        const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:js|css)(?:\?[^"]*)?)"/g)].map(match => match[1])
        await Promise.allSettled(assets.map(asset => cache.add(asset)))
      })
      .then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', event => {
  event.waitUntil(
    caches
      .keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', event => {
  const request = event.request

  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname === '/api' || url.pathname.startsWith('/api/')) return

  // Navegação: rede primeiro, shell em cache como fallback offline.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then(response => {
          const copy = response.clone()
          caches.open(CACHE).then(cache => cache.put('/index.html', copy))
          return response
        })
        .catch(() => caches.match('/index.html'))
    )
    return
  }

  // Assets estáticos: cache primeiro, atualizando em segundo plano.
  event.respondWith(
    caches.match(request).then(cached => {
      if (cached) return cached
      return fetch(request).then(response => {
        if (response.ok) {
          const copy = response.clone()
          caches.open(CACHE).then(cache => cache.put(request, copy))
        }
        return response
      })
    })
  )
})
