# notify

An email to you, the operator, when something happens that you'd want to hear about without looking: every 10th or 100th signup, seats running out, WhatsApp refusing the server. From WhatsApp MCP (every 100 signups, seats, the canary) and Pyramid (every 10 signups, with the week's visits), Dec 2026.

## Files

| Kit file | Goes to | What |
|---|---|---|
| `functions/notify.ts` | next to the app's server code | `notify(env, from, title, message)` sends one plain-text email; `isMilestone(total, every)` says when a count deserves one |

## Setting it up

1. Email Routing must be on for the sending domain (finereli.com is), with your address verified there.
2. In `wrangler.jsonc`:
   ```jsonc
   "send_email": [{ "name": "ALERT_EMAIL" }],
   "vars": { "ALERT_FROM": "<app>@finereli.com" }
   ```
   Any local part works on a routed domain, so name it after the app.
3. Your address: `npx wrangler secret put ALERT_TO`. Keep it out of `wrangler.jsonc` when the repo is public. (A private repo can put it in vars, or bind it with `"destination_address"`, which also stops the binding writing to anyone else.)
4. Add `ALERT_EMAIL?: SendEmail; ALERT_TO?: string; ALERT_FROM?: string;` to the app's Env (or extend `NotifyEnv`).

## Using it

Call it where the count changes, and keep the counting exact: a Durable Object or a D1 row, not KV, so two signups at once can't both see the same total.

```ts
const total = await registry.signup();               // the new running total
if (isMilestone(total, 10)) await notify(env, 'Pyramid', `pyramid-mcp: ${total} signups`, `${total} people have signed up so far.`);
```

Put counts in the message and leave out anything about a person: no names, no addresses, no ids. The email passes through Gmail, and a count is all you need to decide whether to look.

## Decisions baked in

- **send_email, not a mail API.** No key to keep, nothing to sign up for, and the binding can only reach verified addresses.
- **Never throws.** A failed email is logged and returns false; the signup it reports on still succeeds.
- **Plain text.** It's a note to yourself.

## Verify

With the three settings missing (tests, local dev), `notify` returns false and sends nothing. After deploying, push a test count through once (or temporarily set `every` to 1) and check the inbox, including spam the first time.
