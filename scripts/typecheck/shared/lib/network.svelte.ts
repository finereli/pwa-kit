// pwa-kit: offline/lib/network.svelte.ts v2
// Whether the app can reach its server, as the app's own requests find it.
//
// The browser's signals are hints, and only one of them can be trusted:
// - 'offline' is reliable. Say so at once.
// - 'online' fires before requests get through (Android leaving airplane
//   mode: the event comes, the next fetch still fails). Reloading once on it
//   fails, and the app stays "offline" until a manual refresh. So the app's
//   own request decides: a probe, retried with backoff until it answers.
//
// Usage:
//   network.start(async () => { await feed.load(); return !feed.failed })
//   {#if !network.online}<p>You're offline…</p>{/if}
// Report the outcome of the app's own requests too: network.failed() when a
// fetch throws (no answer at all; an HTTP error means the server answered),
// network.reached() when one gets any answer.

const MAX_TRIES = 8
const MAX_GAP = 30_000

class Network {
  online = $state(typeof navigator === 'undefined' || navigator.onLine)
  #probe: (() => Promise<boolean>) | null = null
  #timer: ReturnType<typeof setTimeout> | undefined
  #started = false

  // probe: one real request to the app's server; resolve true if it answered.
  start(probe: () => Promise<boolean>) {
    this.#probe = probe
    if (this.#started) return
    this.#started = true
    addEventListener('offline', () => this.failed())
    addEventListener('online', () => this.recheck())
    // Coming back to the app is a good moment to look again.
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && !this.online) this.recheck()
    })
  }

  reached() {
    clearTimeout(this.#timer)
    this.online = true
  }

  failed() {
    clearTimeout(this.#timer)
    this.online = false
  }

  // Probe now, and again 1s, 2s, 4s ... (at most 30s apart) until it answers
  // or MAX_TRIES run out. The next 'online' or return to the app starts over.
  recheck(attempt = 0) {
    clearTimeout(this.#timer)
    const probe = this.#probe
    if (!probe) return
    const again = () => {
      this.online = false
      if (attempt + 1 < MAX_TRIES) this.#timer = setTimeout(() => this.recheck(attempt + 1), Math.min(1000 * 2 ** attempt, MAX_GAP))
    }
    probe().then((ok) => (ok ? this.reached() : again()), again)
  }
}

export const network = new Network()
