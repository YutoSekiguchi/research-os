const files = ["assets/browser-DpNT_uJi.js","assets/calendar-DMXNN_dd.js","assets/index-BEtla3EJ.js","assets/index-JvZGRhnd.css","assets/pdf-CSBJaSV9.js","assets/pdf.renderer.min-BblVeTCm.mjs","assets/pdf.renderer.min-DOpIcJ78.js","assets/pdf.worker.min-Bv8u2HKX.js","assets/pdf.worker.min-CIqJB0yW.mjs","assets/postal-mime-C8Kr6dB0.js","assets/reader-1-pfMLWv.js","assets/wordExport-_IDkmGjs.js","icon-192.png","icon-512.png","icon.svg","index.html","manifest.webmanifest","pdf-cmaps.zip","pdf-fonts.zip","pdf-images.zip","suite/art-research-os.svg","suite/dawn.svg","suite/paper-checker.svg","suite/paper-radar.svg","suite/pp-checker-replay.svg","suite/presentation-coach.svg","suite/project-dock.svg","suite/research-os.svg"]
const entry = "assets/index-BEtla3EJ.js"
const revision = "ef803c4ff88d265ef53c"
// The build prepends the version and the exact public file list. Input files,
// API responses, other apps, and IndexedDB content never enter this cache.
const scope = self.registration.scope
const prefix = 'app-shell:' + scope + ':'
const current = prefix + revision
const urls = files.map((name) => new URL(name, scope).href)
const allowed = new Set(urls)
const home = new URL('index.html', scope).href
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(current)
      try {
        await cache.addAll(
          urls.map(
            (url) =>
              new Request(url, { credentials: 'omit', cache: 'reload', referrerPolicy: 'no-referrer' }),
          ),
        )
        const html = await (await cache.match(home)).text()
        if (!html.includes(entry)) throw Error('Mixed build')
      } catch (err) {
        await caches.delete(current)
        throw err
      }
    })(),
  )
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith(prefix) && key !== current) await caches.delete(key)
      await self.clients.claim()
    })(),
  )
})
self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const path = new URL(req.url)
  path.hash = ''
  path.search = ''
  if (req.mode === 'navigate' && (path.href === scope || path.href === home)) {
    event.respondWith(
      (async () => {
        try {
          const result = await fetch(req, { cache: 'no-cache', signal: AbortSignal.timeout(4500) })
          if (result.ok || result.status < 500) return result
        } catch {}
        const stored = await caches.match(home, { cacheName: current })
        return stored || Response.error()
      })(),
    )
    return
  }
  if (!allowed.has(req.url) || req.url === home) return
  event.respondWith(
    (async () => {
      const file = await caches.match(req.url, { cacheName: current })
      return file || fetch(req)
    })(),
  )
})
