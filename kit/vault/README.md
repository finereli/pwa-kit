# vault

Encryption at rest for what an app stores about a person, with keys from login.finereli.com and an offline recovery key, so a leaked database shows nothing readable and losing one secret loses nothing. From Pyramid (Dec 2026), the first app sealed with it.

What it promises, and the app must say so in its own words: **encrypted at rest, not end-to-end.** The person's key reaches the app only with their own requests, so a database dump, a stolen backup or a look inside Cloudflare is noise. But whoever runs the login service can derive keys, an operator who deploys modified code can read what passes through, and the server handles plaintext while it works. No hosted app that processes your data can promise more; open source plus saying so is the honest version.

## Files

| Kit file | Goes to | What |
|---|---|---|
| `functions/vault.ts` | next to the app's server code | `createVault`, `openVault`, `Vault` (`sealText`, `sealBytes`, `sealLookup` and their opens), `VaultRecord`, `vaultFromDek` (rekey), `sealForToken` (links) |
| `functions/recovery.ts` | beside it | the recovery wrap (X25519), the hand-copyable key format, and WebCrypto twins of vault.ts's formats for the offline checker |
| `functions/login-key.ts` | beside it | `redeemWithKey(code)` for servers that redeem the sign-in code, `keyFromLogin(env.LOGIN, token)` for servers that only see tokens |
| `scripts/recovery-key.ts` | the app's `scripts/` (or nowhere: one pair serves every app) | makes the recovery key pair. Run on your own machine only |
| `scripts/check-keys.ts` | the app's `scripts/` | proves a sealed record opens with KEY_SECRET_2 and with the recovery key, offline |
| `test/vault.test.ts` | the app's tests | round trips, label binding, lookups, recovery, and the checker reading what the vault sealed |

The Worker needs `"compatibility_flags": ["nodejs_compat"]` (vault.ts is node:crypto, synchronous on purpose: sealing happens inside SQL row loops and `transactionSync`). recovery.ts is plain WebCrypto, so the scripts run under Node 20+ with `npx tsx`.

## How it works

1. **The person's key.** finereli-login derives it: `HKDF(master secret, salt = app origin, info = finereli-login:key:v2:<sub>)`, 32 bytes. The app's server gets it at sign-in (`redeemWithKey`, when the server redeems the code) or from a token later (`keyFromLogin` over the `KeyApi` binding, when the browser redeems it). Always version 2.
2. **The data key.** Each store (one Durable Object, or one person's rows) gets a random DEK. `createVault(key)` makes it and a `VaultRecord`: the DEK wrapped under the person's key, a check value, and, with `record.recovery = await vault.wrapForRecovery(RECOVERY_PUBLIC_KEY)`, the DEK wrapped to the recovery key. Store the record as JSON beside the data. It's useless without one of the two secrets.
3. **Each request** brings the key (in an OAuth grant's props, or fetched from a token); `openVault(key, record)` gives the Vault; the app seals what it writes and opens what it reads.
4. **Keep the key only as long as needed.** In a Durable Object, hold the opened Vault in memory for a few minutes after the last keyed request so background work (summaries, indexing) can finish, and never write it down. In a stateless Worker, open per request.

## Decisions baked in

- **Wrap a random DEK, never encrypt with the person's key directly.** Changing the master secret, or a person's key, means rewrapping 32 bytes, not re-encrypting their data.
- **One recovery key for every app.** It opens nothing the master secret doesn't already open, so separate keys would add paper, not safety. The private half is 14 groups of 4 Crockford base32 characters (no I, L, O, U; case, dashes and an o for 0 forgiven; the last group a checksum, so a typo is caught). Make it once: `npx tsx scripts/recovery-key.ts`, on your own machine, never in a cloud session: a secret in a transcript is a leaked secret (that's how version 1 of the master secret went).
- **Every sealed value names its column** (`label`), so a value can't be swapped into another column and still open.
- **Lookups leak equality, nothing else.** `sealLookup` uses a MAC of the value as the nonce, under its own subkey, so `WHERE name = ?` and `UNIQUE` work on sealed values. Use it only for what the app must find by exact value (a name, a slug), never for free text.
- **Sealed vectors are told from plain ones by length**: a seal adds 29 bytes (odd), a float vector is a multiple of 4. Migrations and readers can use that.
- **The record has a check value** (`"vault"` sealed under the DEK) so a DEK recovered offline proves itself before anything is rewrapped with it (`vaultFromDek`).
- **Links carry the key, not the data.** For something the person starts and finishes later (a backup download, a shared item accepted by someone else): store `sealForToken(token, key)` under a hash of a one-use token, put the token in the link, and do the work when it's opened. Nothing plain sits in storage meanwhile.

## Applying it to an app: the checklist

The kit carries the crypto. Each app still has to decide what to seal and what that breaks; that's most of the work, and it's different every time. Write it down as a short design note first.

1. **What's private, and what isn't.** Seal what the person wrote or what's about them. Public material (a Gutenberg book, a shared catalog) stays plain. Ids, timestamps, foreign keys and counts usually stay plain too, so the app can still join, sort by time and count.
2. **What breaks.** Anything SQL does with a sealed column's content: `ORDER BY` (sort in code after opening), `LIKE` and full-text search (search in code, or a keyed index like whatsapp-mcp's Bloom filters), `LENGTH()` (subtract `SEAL_OVERHEAD`, or count in code), `GROUP BY` on content (use `sealLookup` if exact grouping is enough). Move any "which kind of row is this" test that reads a sealed column into a plain column of its own (Pyramid's `self_agent`).
3. **Shared stores.** One Durable Object per person: one vault, one record, seal everything. One database for everyone (D1): a record per person in a plain table keyed by `sub`, and every sealed row opened with its owner's vault. A row two people see (a share) needs a copy sealed for each, made while someone holds the key: see "links" above.
4. **Migrate in place, once.** The first request that brings a key seals every plain row, in pages (a few hundred rows; a big store's vectors don't fit in memory at once) inside one transaction with writing the record, so a store is never half sealed. Take a restore point first (Durable Object SQLite: `ctx.storage.getCurrentBookmark()`; D1: Time Travel). After that, readers can treat a string as plain and a blob as sealed.
5. **Requests without a key.** Old sessions or grants made before encryption carry no key: send them through sign-in again (a 401 with `WWW-Authenticate` for OAuth clients). A sealed store opened without a key must refuse, not serve plaintext leftovers.
6. **The operator's tools.** Admin routes that read data stop working on sealed stores, and should refuse even while the owner has the store open. Backfills and rebuilds then run as the owner, or lazily in the owner's own requests. Keep only "is it sealed, how many values are still plain" (0 after migrating) and the wrapped record (for check-keys).
7. **Backups.** Give the owner a way to take everything out in plain, on their own terms (Pyramid: an `export_memory` tool that answers with a one-use, 15-minute link to a SQL dump), and a way to load it back into an empty store.
8. **Say it.** The privacy page and README state what's sealed, what isn't, and the honest limit above.

## Seams

- `label` strings: the app's own column names. Never change one once data is sealed under it.
- Where the record lives (a config row, a `vaults` table keyed by `sub`) and how an operator reads it for check-keys.
- `RECOVERY_PUBLIC_KEY`: a var in each app's wrangler config. Vaults made or opened after it's set get the recovery wrap; open existing ones once (or add the wrap at next unlock, as Pyramid does) to cover them.
- The app origin: the key is per origin, so an app reachable at two origins must pick one (Pyramid's `PUBLIC_ORIGIN`).
- The rekey path: an admin-only route that takes a DEK (from `check-keys --print-dek`) and a new person's key, checks `vaultFromDek`, and rewraps. Only for the day the master secret is lost and replaced.

## Verify

- `test/vault.test.ts` passes (copied next to the app's tests).
- In the app: a store with data, first keyed request → no plain values left (count them with `typeof(col) = 'text'` per sealed column), reads unchanged; a request without the key → refused; a wrong key → refused; restore point recorded.
- After the first real sealing in production, run `check-keys` on your own machine with KEY_SECRET_2 from the password manager and the recovery key typed from paper: both must say OPENS. That's the proof the backups of both secrets are real, not just present.
- Pyramid (finereli/pyramid-mcp: `src/memory-do.ts`, `test/encryption.test.ts`, `test/backup.test.ts`) is the reference app: migration in pages, the 10-minute in-memory vault, the admin guard, rekey, and the backup link.
