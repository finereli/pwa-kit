// pwa-kit: offline/lib/downloads.svelte.ts v2
// Things the person saved on this device on purpose, to use offline: a talk,
// a meditation, a lesson. Each item is one main file (tracked, with progress)
// plus small extras (its transcript, its notes) saved best effort.
//
// They go into a Cache Storage cache the service worker answers from
// (public/offline-sw.js). Its name starts with `keep:` so the app's Reload
// (updates.reset, reset.html) leaves it: a reset is for a stuck app, and must
// not throw away a download someone made for a flight.
//
// Usage:
//   export const downloads = makeDownloads<Episode>({
//     cache: 'keep:academy-downloads',
//     files: (ep) => (ep.audioKey ? { url: `/media/${ep.audioKey}`, extras: [`/api/episodes/${ep.id}/transcript`] } : null),
//   })
//   void downloads.init()            // at boot: what's already on the device
//   downloads.has(ep) / progress[ep.id] / download(ep) / remove(ep) / clear()
//
// Keyed by the main file's URL, so an item whose file was replaced (a new
// upload gets a new URL) shows as not downloaded until it's saved again.

export interface DownloadFiles {
  url: string
  extras?: string[]
}

interface Options<T> {
  // Must start with keep: (see above).
  cache: string
  files: (item: T) => DownloadFiles | null | undefined | false
  // Caches from before the keep: name; their entries move over at init.
  legacy?: string[]
  // Seam: the app's words.
  messages?: { failed: string; offline: string }
}

class Downloads<T extends { id: string }> {
  supported = typeof caches !== 'undefined' && typeof navigator !== 'undefined' && 'serviceWorker' in navigator
  // main file URL -> bytes on this device
  saved = $state<Record<string, number>>({})
  // item id -> 0..1 while downloading
  progress = $state<Record<string, number>>({})
  error = $state<Record<string, string>>({})
  #aborts = new Map<string, AbortController>()
  #o: Required<Options<T>>

  constructor(o: Options<T>) {
    this.#o = {
      legacy: [],
      messages: { failed: "Couldn't download. Try again.", offline: "You're offline." },
      ...o,
    }
  }

  get count() { return Object.keys(this.saved).length }
  get bytes() { return Object.values(this.saved).reduce((a, b) => a + b, 0) }

  #main(item: T) { return this.#o.files(item) || null }

  async init() {
    if (!this.supported) return
    const c = await caches.open(this.#o.cache)
    for (const name of this.#o.legacy) {
      if (!(await caches.has(name))) continue
      const old = await caches.open(name)
      for (const req of await old.keys()) {
        const res = await old.match(req)
        if (res) await c.put(req, res)
      }
      await caches.delete(name)
    }
    // Extras are saved under their own URLs too; only main files count.
    const saved: Record<string, number> = {}
    for (const req of await c.keys()) {
      const res = await c.match(req)
      if (!res) continue
      // Unmarked entries come from an app's own code before it took this
      // file; count them unless they're JSON (an extra).
      const mark = res.headers.get('X-Download')
      const main = mark ? mark === 'main' : !(res.headers.get('Content-Type') || '').includes('json')
      if (main) saved[new URL(req.url).pathname] = Number(res.headers.get('Content-Length')) || 0
    }
    this.saved = saved
  }

  has(item: T) {
    const f = this.#main(item)
    return !!f && f.url in this.saved
  }

  busy(item: T) { return item.id in this.progress }

  async download(item: T) {
    const f = this.#main(item)
    if (!f || this.busy(item) || this.has(item)) return
    const ac = new AbortController()
    this.#aborts.set(item.id, ac)
    this.progress[item.id] = 0
    delete this.error[item.id]
    // Ask the browser not to clear the cache when space runs low. Best effort.
    navigator.storage?.persist?.().catch(() => {})
    try {
      const res = await fetch(f.url, { signal: ac.signal })
      if (!res.ok || !res.body) throw new Error(`Download failed (${res.status})`)
      const total = Number(res.headers.get('Content-Length')) || 0
      const reader = res.body.getReader()
      const parts: Uint8Array[] = []
      let got = 0
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        parts.push(value)
        got += value.length
        if (total) this.progress[item.id] = got / total
      }
      const type = res.headers.get('Content-Type') || 'application/octet-stream'
      const blob = new Blob(parts as BlobPart[], { type })
      const c = await caches.open(this.#o.cache)
      for (const url of f.extras ?? []) {
        const r = await fetch(url, { signal: ac.signal }).catch(() => null)
        if (r?.ok) await c.put(url, r)
      }
      // Main file last: it's what marks the item downloaded, so a download
      // cut short never looks complete.
      await c.put(f.url, new Response(blob, {
        headers: { 'Content-Type': type, 'Content-Length': String(blob.size), 'X-Download': 'main' },
      }))
      this.saved[f.url] = blob.size
    } catch {
      if (!ac.signal.aborted) this.error[item.id] = navigator.onLine ? this.#o.messages.failed : this.#o.messages.offline
    } finally {
      delete this.progress[item.id]
      this.#aborts.delete(item.id)
    }
  }

  cancel(item: T) { this.#aborts.get(item.id)?.abort() }

  async remove(item: T) {
    const f = this.#main(item)
    if (!f) return
    const c = await caches.open(this.#o.cache)
    await Promise.all([f.url, ...(f.extras ?? [])].map((u) => c.delete(u)))
    delete this.saved[f.url]
  }

  async clear() {
    for (const ac of this.#aborts.values()) ac.abort()
    await caches.delete(this.#o.cache)
    this.saved = {}
  }
}

export function makeDownloads<T extends { id: string }>(o: Options<T>) {
  return new Downloads<T>(o)
}

export function megabytes(bytes: number) {
  return bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1e3))} KB` : `${(bytes / 1e6).toFixed(bytes < 1e7 ? 1 : 0)} MB`
}
