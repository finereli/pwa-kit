# mcp

Let the user's own agents (Claude, ChatGPT, Claude Code, Glopus) use an app, over MCP, with the standard OAuth 2.1 flow those
clients expect: they discover the server, register themselves, and send the user to a sign-in page to approve. No keys to paste.
The user approves by signing in with Google through `login.finereli.com`, so this item needs the `login` pieces
(`finereli-login`: verify a token, redirect to `/start`).

Origin: the Accountant (single owner, read-only tools) and Yara Reads (multi-account, tools that write), both after notime's
`worker/mcp-auth.ts`. Almost every app we build should have this; copy it in early.

## Files

| Kit file | Goes to |
|---|---|
| `db/mcp.sql` | a D1 migration (`schema/migrations/…-mcp.sql`) |
| `functions/mcp-auth.ts` | `shared/functions/` - the OAuth core, configured once with `makeMcpAuth({...})` |
| `functions/mcp-server.ts` | `shared/functions/` - the `/mcp` JSON-RPC endpoint; you supply the tools |
| `ui/AgentsPanel.svelte` | `shared/ui/` - Settings > Agents: the address to give an agent, approved agents, disconnect |
| `scripts/dev-login.mjs` | `scripts/` - a stand-in for login.finereli.com for local testing |
| `scripts/mcp-flow-test.mjs` | `scripts/` - walks the whole flow against a dev server |
| `functions/connect.ts` | `shared/functions/` (or `src/`) - how to add the server in each assistant (ChatGPT, Claude, Claude Code, Codex, Grok, Gemini, Cursor, any other), as data with plain-text and HTML renderers. Copy it unchanged; the app passes its own name, key, endpoint and sign-in sentence |

Not in the kit (write them per app): the tools, the consent sentence, which sign-ins are accepted, and the two settings endpoints.

## Wiring (Pages Functions)

```ts
// functions/_mcp-config.ts
export const mcpAuth = makeMcpAuth({
  appName: 'Accountant',
  consent: 'read your balances, transactions and forecast. It cannot change anything.',
  identify: async (token) => {
    const claims = await verifyLoginToken(token, { audience: ['https://accountant.finereli.com', 'http://localhost:8788'] })
    return claims?.email === OWNER_EMAIL ? 'owner' : null   // multi-account: return claims.sub for anyone
  },
})
// functions/.well-known/[[path]].ts, functions/oauth/[[path]].ts
export const onRequest = async ({ request, env, next }) => (await mcpAuth.route(request, env.DB, new URL(request.url))) ?? next()
// functions/mcp.ts
const mcp = makeMcpEndpoint({ auth: mcpAuth, name: 'accountant', instructions: '…', tools, context: (sub) => ({ sub }) })
export const onRequest = ({ request, env }) => mcp(request, env.DB)
```

A Worker (Yara Reads) does the same in its `fetch`: `const r = await mcpAuth.route(request, db, url); if (r) return r;` and
`if (url.pathname === '/mcp') return mcp(request, db)`, and adds `"/mcp", "/.well-known/*", "/oauth/*"` to
`assets.run_worker_first` in wrangler so static assets don't swallow them.

Settings endpoints (behind the app's own auth): `GET /api/agents` -> `mcpAuth.listClients(db, sub)`; `DELETE /api/agents/:id` ->
`mcpAuth.revoke(db, id, sub)`. Render `AgentsPanel` inside a `SettingsPage` (it draws two plain settings sections, "Connect an agent" and "Connected", in settings.css's classes, with no heading of its own; it needs the `settings` and `confirm` items) with `address = location.origin + '/mcp'`; revoke optimistically, and re-fetch
the list when the panel opens (an agent may have been connected since).

## Telling people how to connect

Every app with this item needs the same instructions: where in ChatGPT, Claude or Grok to add the server, what to name it, and what goes wrong. They go stale fast (in December 2026 OpenAI moved custom servers from Settings, Connectors to Plugins, and a user's assistant followed the old steps into the desktop app's Codex settings, where the server never signs in). So they live in one file, `connect.ts`, checked against each assistant's docs and copied into every app, and everything the app shows draws from it: a `/connect` page, `/connect.txt` for an assistant walking someone through it, llms.txt, the dashboard, landing page tabs, emails.

```ts
const APP: ConnectApp = {
  name: 'Pyramid', key: 'pyramid', mcp: 'https://pyramid.finereli.com/mcp',
  signIn: 'Sign in with Google, with the same account you use on this site.',
};
guides(APP, ['chatgpt', 'claude'])      // every guide, the one they're moving to first
guide(APP, 'chatgpt')                   // one guide, filled in
guideText(g)                            // for an email
guideHtml(g, APP, { brief: true })      // for a tab or a card: just the steps
connectText(APP, intro)                 // /connect.txt
```

What stays in the app: the page around the guides, the sentence that comes first (what to set up before connecting), and how to check it worked, which is usually a tool to call (WhatsApp MCP: `link_status`), because an assistant's "connected" badge doesn't mean the tools loaded.

Guide ids are stable and used in links: `chatgpt`, `claude`, `claude-code`, `codex`, `grok`, `gemini`, `cursor`, `other`. Use them for "moving from" and "moving to" (Pyramid's switching guides link to `/import?from=claude&to=chatgpt`).

### Keeping the connect guides current

Check them once a month, and whenever someone reports they can't connect. Do it in the kit, then bump the item so the apps pick it up.

1. Read each guide's `sources` as raw pages, not through a summarizing fetch, which can drop or reword the exact menu labels. `curl` with a browser user agent works for help.openai.com, developers.openai.com, support.claude.com, docs.grok.com and support.google.com. Strip the HTML and read the article text.
2. Compare the steps, menu labels, plan limits and warnings with the docs. Search for recent reports too (the OpenAI developer forum, Reddit), since the docs often lag behind the product.
3. Fix what changed, and set `checked` to today on every guide you checked, even when nothing changed.
4. Write the steps the way the writing skill says: from the reader's side, short and exact, in the assistant's own labels. When the docs say something that matters but isn't certain (OpenAI listing custom servers only for Business, Enterprise and Edu), say what the docs say and what people actually see, without guessing at the reason.

WhatsApp MCP also keeps a funnel script (`scripts/agent-funnel.mjs`: registrations against sign-ins per kind of client, from OAUTH_KV) that shows when an assistant changed how it connects.

## Decisions baked in

- **Approve = sign in.** Nothing to paste, nothing long-lived in a URL. The agent only ever holds tokens it was issued: access 24 h,
  refresh 180 days, rotated on every use, all stored as sha256 hashes. Disconnecting deletes every token of that agent for the account.
- **The account is on the token** (`sub`). Single-owner apps return a constant from `identify` (and refuse anyone but the owner);
  multi-account apps return the Google `sub`, so each approver's agent works in their own account.
- **Public client + PKCE (S256 only)**, no secrets. Dynamic client registration accepts only https (or localhost) redirects, and
  `/oauth/authorize` refuses a redirect the client didn't register - it says so on the page rather than redirecting.
- **Streamable HTTP with plain JSON replies**: no SSE, no sessions, so it runs in a Worker or a Pages Function with nothing else.
- **Tools run as the account, through the app's own queries.** Reuse what the screens use so an agent sees what the user sees.

## Seams

`appName`, `consent` (the one sentence the user reads), `identify`, `scope` (a label only), the consent page's look (`page`/`button`
in mcp-auth.ts), the tools, the `instructions`, and `context`.

## Gotchas

- **`identify` must verify against an explicit audience list** (prod origin + local dev origin), not the request's `url.origin`:
  under `wrangler dev` with a custom-domain route the request URL can report the production hostname over http, so a locally
  minted token fails the check. (Yara Reads passes its `AUDIENCE`.)
- **Preflight and 401s matter.** Clients start by POSTing `/mcp` with no token and reading `WWW-Authenticate: Bearer
  resource_metadata=…`; without it they never begin the OAuth dance. `bearerSub` + `unauthorized` do this; keep CORS open (`*` is fine,
  the credential is the bearer header).
- **Tell agents the rules in the tools**, not in a docs page: a `guide` tool plus `instructions`, and refusals (`fail(...)`) that say
  exactly what to change. Yara Reads' `src/agent-guide.txt` is the model.
- **Writes need an owner column.** If agents can add content, mark it with the account (`owner`) and check the public/anonymous
  queries exclude it.
- **Let the agent report problems.** Its user often never sees the error. The `feedback` item is the tool for that, with the contact lines for the page.
- **An agent with a browser should be able to see its work**: a one-hour read-only preview link (`preview_url` in Yara Reads).

## Verify

1. `echo 'LOGIN_ORIGIN=http://localhost:8788' >> .dev.vars` (and make the app read it for the issuer and `/exchange`), run
   `node scripts/dev-login.mjs you@example.com sub-1 http://localhost:8787` and the dev server.
2. `node scripts/mcp-flow-test.mjs http://localhost:8787` - every line PASS, and the tool list you expect.
3. Then once for real: in Claude (Settings > Connectors > custom connector) or `claude mcp add --transport http <name> <url>/mcp` then
   `/mcp`, paste the address, approve with Google, call a tool. The approved agent appears in Settings > Agents; Disconnect, and the next
   call fails with 401.
