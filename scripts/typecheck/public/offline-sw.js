// pwa-kit: offline/public/offline-sw.js v2
// Serves what the person downloaded (lib/downloads.svelte.ts) when there's
// no connection. Imported by the generated service worker, FIRST, so this
// fetch listener answers before Workbox's routes:
//   workbox: { importScripts: ['/offline-sw.js', '/push-sw.js'], globIgnores: [..., '**/offline-sw.js'] }
// Not precached, like push-sw.js: a change rides the normal update flow.
//
// Seams: the cache name (same as the app's makeDownloads) and the two lists.
//   CACHE_FIRST    the downloaded files themselves (audio, video, PDFs).
//                  Served from the device whenever they're there, with byte
//                  ranges: <audio> and <video> ask for ranges and seek with
//                  them, and a plain 200 breaks seeking on some browsers.
//   NETWORK_FIRST  small extras that may change on the server (a transcript):
//                  the server's copy when online, the saved one when not.
// Anything not downloaded goes to the network untouched.

const DOWNLOADS = 'keep:app-downloads'
const CACHE_FIRST = [/^\/media\//]
const NETWORK_FIRST = [/^\/api\/episodes\/[\w-]+\/transcript$/]

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return

  if (CACHE_FIRST.some((r) => r.test(url.pathname))) {
    event.respondWith(
      (async () => {
        const hit = await (await caches.open(DOWNLOADS)).match(url.pathname)
        return hit ? ranged(req, hit) : fetch(req)
      })()
    )
  } else if (NETWORK_FIRST.some((r) => r.test(url.pathname))) {
    event.respondWith(
      fetch(req).catch(async () => {
        const hit = await (await caches.open(DOWNLOADS)).match(url.pathname)
        return hit || Response.error()
      })
    )
  }
})

// A saved file answered the way a server answers a Range request.
async function ranged(req, hit) {
  const range = req.headers.get('Range')
  const type = hit.headers.get('Content-Type') || 'application/octet-stream'
  const blob = await hit.blob()
  const size = blob.size
  if (!range) {
    return new Response(blob, { status: 200, headers: { 'Content-Type': type, 'Content-Length': String(size), 'Accept-Ranges': 'bytes' } })
  }
  const m = /bytes=(\d*)-(\d*)/.exec(range)
  let start = m && m[1] ? Number(m[1]) : NaN
  let end = m && m[2] ? Number(m[2]) : size - 1
  if (Number.isNaN(start)) {
    // bytes=-N: the last N bytes
    start = Math.max(0, size - end)
    end = size - 1
  }
  end = Math.min(end, size - 1)
  if (start >= size || start > end) {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } })
  }
  return new Response(blob.slice(start, end + 1), {
    status: 206,
    headers: {
      'Content-Type': type,
      'Content-Length': String(end - start + 1),
      'Content-Range': `bytes ${start}-${end}/${size}`,
      'Accept-Ranges': 'bytes',
    },
  })
}
