// @vitest-environment node
import { createDecipheriv, hkdfSync } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import {
  createLinkSecret,
  deriveShareKeys,
  lockShare,
  ShareLockError,
  unlockShare,
} from '@/domains/sharing/services/share-lock'

const SAMPLE_DIR = 'tests/fixtures/portugal-sample'
const SAMPLE = new Map(
  readdirSync(SAMPLE_DIR)
    .filter((name) => name.endsWith('.trkip'))
    .map((name) => [name, readFileSync(join(SAMPLE_DIR, name), 'utf8')]),
)

// Bytes 0 to 31. A test value, not a real link.
const SECRET = 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8'
const SHARE_ID = 'abd4b4ac62ea0cf643c877a5deff81e9'
const LOCKED_V3 =
  'AWRlZmdoaWprbG1ubxhyBtkYMNi2gnmUO9/F2mScUk3ojkIJiHJPpWinkv9OydRWL883Fiswzefmhs6z38OQ1ouG2fBfZknw9xCxxuL4qowTxF1BmP1uOPVkywcMN/lzXdt1yYcrarmr5sDpB3+LWRv1qES5du9ylZMpRRQ9wfUpTRBzbUmBuq0ciwkzXqQPemtdWapemEUHaiX+HjZkbQ=='

const NONCE_START = 1
const TEXT_START = 13
const TAG_LENGTH = 16

const flip = (bytes: Uint8Array, index: number): Uint8Array =>
  bytes.map((byte, i) => (i === index ? byte ^ 1 : byte))

const reasonOf = async (work: Promise<unknown>): Promise<string> => {
  const error: unknown = await work.then(
    () => undefined,
    (caught: unknown) => caught,
  )
  expect(error).toBeInstanceOf(ShareLockError)
  return (error as ShareLockError).reason
}

describe('link secret', () => {
  it('has 43 characters that need no escape in a link', () => {
    expect(createLinkSecret()).toMatch(/^[A-Za-z0-9_-]{43}$/)
  })

  it('is new each time', () => {
    const secrets = Array.from({ length: 50 }, createLinkSecret)
    expect(new Set(secrets).size).toBe(50)
  })

  it.each([
    ['empty', ''],
    ['one character short', SECRET.slice(1)],
    ['one character long', `${SECRET}A`],
    ['with a character from another alphabet', `+${SECRET.slice(1)}`],
    ['with spare bits at the end', `${SECRET.slice(0, -1)}9`],
  ])('refuses a secret that is %s', async (_, secret) => {
    expect(await reasonOf(deriveShareKeys(secret))).toBe('bad-secret')
  })
})

describe('share keys', () => {
  // A link must open the same trip for years, so these values must never change.
  it('gives the same share id for the same secret in every version', async () => {
    expect((await deriveShareKeys(SECRET)).shareId).toBe(SHARE_ID)
  })

  it('gives an id that the Firestore rules accept', async () => {
    const { shareId } = await deriveShareKeys(createLinkSecret())
    expect(shareId).toMatch(/^[0-9a-f]{32}$/)
  })

  it('gives a content key that no code can read out', async () => {
    const { contentKey } = await deriveShareKeys(SECRET)
    expect(contentKey.extractable).toBe(false)
    await expect(crypto.subtle.exportKey('raw', contentKey)).rejects.toThrow()
  })
})

describe('lock and unlock', () => {
  it('gives the sample trip back', async () => {
    const keys = await deriveShareKeys(createLinkSecret())
    const locked = await lockShare(SAMPLE, keys, 1)
    expect(await unlockShare(locked, keys, 1)).toEqual(SAMPLE)
  })

  it('opens a trip that an older app locked', async () => {
    const keys = await deriveShareKeys(SECRET)
    const locked = new Uint8Array(Buffer.from(LOCKED_V3, 'base64'))
    expect(await unlockShare(locked, keys, 3)).toEqual(
      new Map([['trip.trkip', 'Olá Lisboa']]),
    )
  })

  it('makes text that a second AES-GCM and HKDF can open', async () => {
    const keys = await deriveShareKeys(SECRET)
    const locked = await lockShare(SAMPLE, keys, 7)
    const key = hkdfSync(
      'sha256',
      Buffer.from(SECRET, 'base64url'),
      '',
      'tabiki-share/1/content-key',
      32,
    )
    const open = createDecipheriv(
      'aes-256-gcm',
      new Uint8Array(key),
      locked.slice(NONCE_START, TEXT_START),
    )
    open.setAAD(Buffer.from(`tabiki-share/1/${SHARE_ID}/7`))
    open.setAuthTag(locked.slice(-TAG_LENGTH))
    const zip = Buffer.concat([
      open.update(locked.slice(TEXT_START, -TAG_LENGTH)),
      open.final(),
    ])
    const files = unzipSync(new Uint8Array(zip))
    expect(strFromU8(files['trip.trkip'])).toBe(SAMPLE.get('trip.trkip'))
  })

  it('uses a new nonce for each lock of the same text', async () => {
    const keys = await deriveShareKeys(SECRET)
    const nonces = await Promise.all(
      Array.from({ length: 50 }, async () => {
        const locked = await lockShare(SAMPLE, keys, 1)
        return locked.slice(NONCE_START, TEXT_START).join()
      }),
    )
    expect(new Set(nonces).size).toBe(50)
  })

  it('shows no file name and no trip text in the locked bytes', async () => {
    const keys = await deriveShareKeys(SECRET)
    const locked = strFromU8(await lockShare(SAMPLE, keys, 1), true)
    for (const word of ['trip.trkip', 'day-1', 'Portugal', 'Lisbon', SECRET]) {
      expect(locked).not.toContain(word)
    }
  })

  it('makes the sample trip smaller', async () => {
    const keys = await deriveShareKeys(SECRET)
    const plain = [...SAMPLE.values()].join('').length
    expect((await lockShare(SAMPLE, keys, 1)).length).toBeLessThan(plain)
  })

  it.each([0, -1, 1.5, Number.NaN, 2 ** 53])(
    'refuses to lock with the version number %s',
    async (version) => {
      const keys = await deriveShareKeys(SECRET)
      await expect(lockShare(SAMPLE, keys, version)).rejects.toThrow(RangeError)
    },
  )
})

/** Locks any bytes as version 5, as a planner with a changed app could do. */
async function seal(content: Uint8Array): Promise<Uint8Array> {
  const { contentKey } = await deriveShareKeys(SECRET)
  const iv = new Uint8Array(12)
  const additionalData = strToU8(`tabiki-share/1/${SHARE_ID}/5`)
  const text = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: new Uint8Array(additionalData) },
    contentKey,
    new Uint8Array(content),
  )
  return new Uint8Array(
    await new Blob([new Uint8Array([1]), iv, text]).arrayBuffer(),
  )
}

describe('unlock refuses', () => {
  const setup = async () => {
    const keys = await deriveShareKeys(SECRET)
    return { keys, locked: await lockShare(SAMPLE, keys, 5) }
  }

  it('a key from another link', async () => {
    const { keys, locked } = await setup()
    const other = await deriveShareKeys(createLinkSecret())
    const wrongKey = { ...keys, contentKey: other.contentKey }
    expect(await reasonOf(unlockShare(locked, wrongKey, 5))).toBe('damaged')
  })

  it('the bytes of another share', async () => {
    const { keys, locked } = await setup()
    const other = await deriveShareKeys(createLinkSecret())
    const wrongId = { ...keys, shareId: other.shareId }
    expect(await reasonOf(unlockShare(locked, wrongId, 5))).toBe('damaged')
  })

  it.each([4, 6])('version 5 under the number %i', async (version) => {
    const { keys, locked } = await setup()
    expect(await reasonOf(unlockShare(locked, keys, version))).toBe('damaged')
  })

  it('one changed bit in the nonce, the text or the tag', async () => {
    const { keys, locked } = await setup()
    const places = [
      NONCE_START,
      TEXT_START - 1,
      TEXT_START,
      Math.floor(locked.length / 2),
      locked.length - TAG_LENGTH,
      locked.length - 1,
    ]
    for (const place of places) {
      const changed = flip(locked, place)
      expect(await reasonOf(unlockShare(changed, keys, 5))).toBe('damaged')
    }
  })

  it('a copy that grows too large or has too many files', async () => {
    const keys = await deriveShareKeys(SECRET)
    const large = 'a'.repeat(11_000_000)
    const one = await lockShare(new Map([['a', large]]), keys, 5)
    expect((await unlockShare(one, keys, 5)).get('a')).toHaveLength(11_000_000)
    const two = [
      ['a', large],
      ['b', large],
    ] as const
    const many = Array.from({ length: 1_001 }, (_, n) => [`${n}`, ''] as const)
    for (const files of [two, many]) {
      const locked = await lockShare(new Map(files), keys, 5)
      expect(locked.length).toBeLessThan(900_000)
      expect(await reasonOf(unlockShare(locked, keys, 5))).toBe('damaged')
    }
  })

  it('stored files that hide their size', async () => {
    const keys = await deriveShareKeys(SECRET)
    const zip = zipSync({ a: [strToU8('b'.repeat(800_000)), { level: 0 }] })
    // The list at the end names the file. Many names can point to one stored part.
    const view = new DataView(zip.buffer, zip.byteOffset)
    const end = zip.length - 22
    const list = view.getUint32(end + 16, true)
    const entry = zip.slice(list, end)
    new DataView(entry.buffer).setUint32(24, 0, true)
    const many = Array.from({ length: 100 }, (_, n) => {
      const named = new Uint8Array([
        ...entry.slice(0, 46),
        ...strToU8(String(n).padStart(3, '0')),
        ...entry.slice(47),
      ])
      new DataView(named.buffer).setUint16(28, 3, true)
      return named
    })
    const tail = zip.slice(end)
    const tailView = new DataView(tail.buffer)
    tailView.setUint16(8, many.length, true)
    tailView.setUint16(10, many.length, true)
    const parts = [zip.slice(0, list), ...many, tail]
    const crafted = new Uint8Array(await new Blob(parts).arrayBuffer())
    expect(Object.keys(unzipSync(crafted))).toHaveLength(100)
    expect(await reasonOf(unlockShare(await seal(crafted), keys, 5))).toBe(
      'damaged',
    )
  })

  it('locked bytes that hold no zip', async () => {
    const keys = await deriveShareKeys(SECRET)
    const locked = await seal(strToU8('This is no zip file.'))
    expect(await reasonOf(unlockShare(locked, keys, 5))).toBe('damaged')
  })

  it('bytes that are missing or extra', async () => {
    const { keys, locked } = await setup()
    const longer = new Uint8Array([...locked, 0])
    for (const bytes of [
      new Uint8Array(),
      locked.slice(0, 1),
      locked.slice(0, TEXT_START),
      locked.slice(0, -1),
      longer,
    ]) {
      expect(await reasonOf(unlockShare(bytes, keys, 5))).toBe('damaged')
    }
  })

  it('a newer format, with its own reason', async () => {
    const { keys, locked } = await setup()
    const newer = new Uint8Array([2, ...locked.slice(1)])
    expect(await reasonOf(unlockShare(newer, keys, 5))).toBe('newer-format')
  })
})
