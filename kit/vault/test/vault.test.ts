// pwa-kit: vault/test/vault.test.ts v1
// The vault's promises, checked: values round-trip only under their own
// label and key, lookups are stable, a record opens with the person's key and
// with the recovery key, and the offline checker (WebCrypto, recovery.ts)
// opens what the vault (node:crypto) sealed. Run with vitest from the app (copy
// next to its other tests and point the imports at the copied files).
import { describe, it, expect } from 'vitest'
import { randomBytes } from 'node:crypto'
import { createVault, openVault, personKey, vaultFromDek, sealForToken, openForToken, SEAL_OVERHEAD } from '../functions/vault'
import { appKeyFrom, decodeRecoveryKey, dekOpensCheck, encodeRecoveryKey, fromB64u, generateRecoveryKey, openSealed, recoveryUnwrap } from '../functions/recovery'

const key = () => randomBytes(32)

describe('vault', () => {
  it('seals text and bytes that open only with the same label and key', () => {
    const { vault, record } = createVault(key())
    const t = vault.sealText('Eli and Yael talked about Tivon.', 'notes.text')
    expect(vault.openText(t, 'notes.text')).toBe('Eli and Yael talked about Tivon.')
    expect(() => vault.openText(t, 'notes.title')).toThrow()
    expect(t.byteLength).toBe(Buffer.byteLength('Eli and Yael talked about Tivon.') + SEAL_OVERHEAD)
    const vec = new Uint8Array(new Float32Array([0.5, -0.25]).buffer)
    expect(new Uint8Array(vault.openBytes(vault.sealBytes(vec, 'notes.vec'), 'notes.vec'))).toEqual(vec)
    // Another vault's key opens nothing.
    expect(() => createVault(key()).vault.openText(t, 'notes.text')).toThrow()
    expect(record.check).toBeTruthy()
  })

  it('seals lookups deterministically, per label, so equality and UNIQUE work', () => {
    const { vault } = createVault(key())
    const a = Buffer.from(vault.sealLookup('yael', 'models.name'))
    expect(Buffer.from(vault.sealLookup('yael', 'models.name')).equals(a)).toBe(true)
    expect(Buffer.from(vault.sealLookup('yael', 'tags.name')).equals(a)).toBe(false)
    expect(Buffer.from(vault.sealLookup('yaeL', 'models.name')).equals(a)).toBe(false)
    expect(vault.openLookup(a, 'models.name')).toBe('yael')
  })

  it("opens a record with the person's key only, and proves a recovered DEK belongs to it", () => {
    const k = key()
    const { vault, record } = createVault(k)
    const sealed = vault.sealText('x', 'a')
    expect(openVault(key(), record)).toBeNull()
    expect(openVault(k, record)!.openText(sealed, 'a')).toBe('x')
    expect(vaultFromDek(randomBytes(32), record)).toBeNull()
    expect(personKey(k.toString('base64url'))?.equals(k)).toBe(true)
    expect(personKey('short')).toBeNull()
  })

  it('seals a value for a link token', () => {
    const s = sealForToken('tok-1', 'the key')
    expect(openForToken('tok-1', s)).toBe('the key')
    expect(openForToken('tok-2', s)).toBeNull()
  })
})

describe('recovery key', () => {
  it('reads a hand-copied key forgivingly and catches a typo', async () => {
    const raw = randomBytes(32)
    const typed = await encodeRecoveryKey(new Uint8Array(raw))
    expect(typed).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){13}[0-9A-HJKMNP-TV-Z]{4}$/)
    const sloppy = typed.toLowerCase().replace(/-/g, ' ').replace(/0/g, 'o').replace(/1/g, 'l')
    expect(Buffer.from((await decodeRecoveryKey(sloppy))!).equals(raw)).toBe(true)
    const typo = typed.slice(0, 2) + (typed[2] === 'A' ? 'B' : 'A') + typed.slice(3)
    expect(await decodeRecoveryKey(typo)).toBeNull()
  })

  it('opens a vault without the login secret, and the offline checker agrees with the vault', async () => {
    const { privateKey, publicKey } = await generateRecoveryKey()
    const k = key()
    const { vault, record } = createVault(k)
    record.recovery = await vault.wrapForRecovery(publicKey)
    const dek = await recoveryUnwrap(record.recovery, privateKey)
    expect(dek).not.toBeNull()
    // WebCrypto (the script) and node:crypto (the vault) read each other.
    expect(await dekOpensCheck(dek!, record.check!)).toBe(true)
    expect(vaultFromDek(Buffer.from(dek!), record)).not.toBeNull()
    const viaKey = await openSealed(new Uint8Array(k), record.wrapped, 'vault-dek')
    expect(Buffer.from(viaKey!).equals(Buffer.from(dek!))).toBe(true)
    // The wrong recovery key opens nothing.
    expect(await recoveryUnwrap(record.recovery, (await generateRecoveryKey()).privateKey)).toBeNull()
  })

  it("derives the person's key exactly as finereli-login does", async () => {
    // Known answer from finereli-login's appKey(secret, origin, 'g-1', 2) with a secret of 32 sevens.
    const secret = btoa(String.fromCharCode(...new Uint8Array(32).fill(7)))
    expect(await appKeyFrom(secret, 'https://pyramid.finereli.com', 'g-1', 2)).toBe('J9LZthR3MO9q7nTbK4PKAX6v3jcCj1Sqw0b-koiD44M')
    expect(fromB64u(await appKeyFrom(secret, 'https://read.finereli.com', 'g-1', 2))).toHaveLength(32)
  })
})
