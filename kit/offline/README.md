# offline

Knowing when the app is really offline, and letting people download things to use without a connection. Spec: `reference/behavior.md` → Offline.

## Files

| Kit file | Goes to |
|---|---|
| `lib/network.svelte.ts` | `shared/lib/` |
| `lib/downloads.svelte.ts` | `shared/lib/` |
| `public/offline-sw.js` | `public/` |

Wiring:

1. `vite.config.ts`: `workbox: { importScripts: ['/offline-sw.js', ...], globIgnores: [..., '**/offline-sw.js'] }`. List it before `push-sw.js`; any fetch listener added later in the worker would answer first otherwise.
2. The app's downloads store: `makeDownloads<Item>({ cache: 'keep:<app>-downloads', files: (item) => ({ url, extras }) })`, and `void downloads.init()` in `main.ts`.
3. `offline-sw.js`: the same cache name, and the URL patterns for the files and the extras.
4. `network.start(probe)` once, with the probe being the app's main list refresh. Show the offline line from `network.online`, and have that refresh call `network.reached()` / `network.failed()` for its own outcome.
5. Needs `updates` v9 or later: its Reload keeps `keep:` caches. An older Reload deletes the downloads.

## Decisions baked in

- **Trust 'offline', verify 'online'.** The `online` event fires before requests get through, so one reload on it fails and the app stays "offline" until a manual refresh (found on Android leaving airplane mode, Academy, Dec 2026). The network store probes with a real request and retries 1s, 2s, 4s… up to 30s apart, 8 times, and again whenever the app comes back to the foreground.
- **Downloads are the person's data, not the app's cache.** The cache is named `keep:...` and survives Reload. Reload is for a stuck app; wiping a download someone made for a flight is data loss. (The first version lost them; the re-download looked instant only because the browser's HTTP cache still had the file, which can't be relied on offline.)
- **Byte ranges from the cache.** Media elements request ranges and seek with them. The service worker slices the cached blob and answers 206 with `Content-Range`.
- **Main file last.** Extras are saved first and the main file's entry is what marks an item downloaded, so a cut-off download never looks complete. A replaced file (new URL) shows as not downloaded.
- **`navigator.storage.persist()` on the first download**, so the browser doesn't evict the cache under storage pressure. Best effort; Chrome grants it to installed apps.
- **The offline line says what still works** ("You can still listen to the talks you downloaded"), not just that the connection is gone. Downloaded items get a small mark in lists.

## Seams

Cache name, which files and extras an item has, the URL patterns in `offline-sw.js`, the error messages (`messages`), the probe.

## Verify

With Playwright (or DevTools' offline switch), on a build served with its service worker in control:
1. Download an item: progress shows, then the downloaded state. In DevTools, the entry is in the `keep:` cache.
2. Go offline: the offline line shows at once. Play the item and seek far into it: it plays from there (the worker answers 206).
3. Back online while making the first two probes fail (`page.route` aborting the list request): the offline line clears on its own after the third.
4. Tap Reload in the drawer: the `keep:` cache is still there and the item still shows as downloaded.
5. Clear downloads: the cache is gone, the marks too.
