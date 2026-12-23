# remote-log

Phone-only bugs, read server-side. Two senders, one sink:

- `lib/remote-log.ts` → `shared/lib/`: forwards `[tagged]` console lines in 2s batches, for following a running app (`[reconnect] ...`, `[stream] ...`).
- The boot guard in `shell/index.html`: a plain script ahead of the bundle that reports what no module can see, a bundle that didn't load or a crash while mounting, tagged `[boot]`, and offers the reset page (kit updates/) when the screen is still blank after ten seconds. A blank screen on someone else's phone is otherwise invisible (Mundo, December 2026).

The sink is `POST /api/client-log` with `{ logs: [{ level, msg, ts }] }`. It must work before sign-in (the guard sends with `navigator.sendBeacon`, no headers), so cap the body and write each row to the server's log, nothing more. On a Worker, ahead of the auth check:

```ts
if (url.pathname === '/api/client-log' && request.method === 'POST') {
  try {
    const { logs } = JSON.parse((await request.text()).slice(0, 20000))
    for (const l of logs ?? []) console.log('client-log', l.level, String(l.msg).slice(0, 4000))
  } catch {}
  return new Response(null, { status: 204 })
}
```

Verify: `console.log('[test] hi')` on a phone shows in the server's log within 2s; a bundle made to throw (`throw new Error('boom')` at its top) shows `[boot] Uncaught Error: boom ...` at once and, after ten seconds, the reload line instead of a blank screen.
