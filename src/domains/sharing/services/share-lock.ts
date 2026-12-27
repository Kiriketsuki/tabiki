import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'

/** The trip text by file name, as `serializeFolder` makes it. */
export type ShareFiles = ReadonlyMap<string, string>

export interface ShareKeys {
  /** The name of the document. The server sees it. */
  readonly shareId: string
  /** The server never gets this key. */
  readonly contentKey: CryptoKey
}

export type ShareLockReason = 'bad-secret' | 'newer-format' | 'damaged'

const MESSAGES: Readonly<Record<ShareLockReason, string>> = {
  'bad-secret': 'This link is not complete. Copy the whole link again.',
  'newer-format': 'Update Tabiki to see the new version.',
  damaged: 'Tabiki cannot open this copy of the trip.',
}

export class ShareLockError extends Error {
  constructor(readonly reason: ShareLockReason) {
    super(MESSAGES[reason])
    this.name = 'ShareLockError'
  }
}

// Old links need these values. A change here breaks each link that a group holds.
const FORMAT = 1
const LABEL = `tabiki-share/${FORMAT}`
const SECRET_BYTES = 32
const SHARE_ID_BYTES = 16
const FORMAT_BYTES = 1
const NONCE_BYTES = 12
const TAG_BYTES = 16
const HEAD_BYTES = FORMAT_BYTES + NONCE_BYTES
// A zip of the largest share can grow to about 900 MB. That would fill the memory of
// a phone. The sample trip has 14 kB of text, so these limits leave much room.
const MAX_TEXT_BYTES = 20_000_000
const MAX_FILES = 1_000

type Bytes = Uint8Array<ArrayBuffer>

const encode = (text: string): Bytes => new TextEncoder().encode(text)

function toBase64Url(bytes: Uint8Array): string {
  return btoa(strFromU8(bytes, true))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')
}

function readSecret(linkSecret: string): Bytes {
  if (!/^[A-Za-z0-9_-]{43}$/.test(linkSecret)) {
    throw new ShareLockError('bad-secret')
  }
  const text = atob(linkSecret.replaceAll('-', '+').replaceAll('_', '/'))
  const bytes = Uint8Array.from(text, (char) => char.charCodeAt(0))
  // The last character has two spare bits. Another value there is a copy error.
  if (toBase64Url(bytes) !== linkSecret) throw new ShareLockError('bad-secret')
  return bytes
}

/** Makes the part of the link after `#`. */
export function createLinkSecret(): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(SECRET_BYTES)))
}

export async function deriveShareKeys(linkSecret: string): Promise<ShareKeys> {
  const secret = await crypto.subtle.importKey(
    'raw',
    readSecret(linkSecret),
    'HKDF',
    false,
    ['deriveBits', 'deriveKey'],
  )
  // The secret is random and has full length, so HKDF needs no salt.
  const hkdf = (purpose: string) => ({
    name: 'HKDF',
    hash: 'SHA-256',
    salt: new Uint8Array(),
    info: encode(`${LABEL}/${purpose}`),
  })
  const [id, contentKey] = await Promise.all([
    crypto.subtle.deriveBits(hkdf('share-id'), secret, SHARE_ID_BYTES * 8),
    crypto.subtle.deriveKey(
      hkdf('content-key'),
      secret,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    ),
  ])
  const shareId = Array.from(new Uint8Array(id), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('')
  return { shareId, contentKey }
}

/** Binds the bytes to one share and one version. The label names no host. */
function cipher(shareId: string, version: number, nonce: Bytes) {
  return {
    name: 'AES-GCM',
    iv: nonce,
    additionalData: encode(`${LABEL}/${shareId}/${version}`),
    tagLength: TAG_BYTES * 8,
  }
}

/** Returns one format byte, the nonce and the locked zip. */
export async function lockShare(
  files: ShareFiles,
  { shareId, contentKey }: ShareKeys,
  version: number,
): Promise<Bytes> {
  if (!Number.isSafeInteger(version) || version < 1) {
    throw new RangeError('The version number must be a whole number above 0.')
  }
  const zip = zipSync(
    Object.fromEntries([...files].map(([name, text]) => [name, strToU8(text)])),
  )
  const nonce = crypto.getRandomValues(new Uint8Array(NONCE_BYTES))
  const locked = await crypto.subtle.encrypt(
    cipher(shareId, version, nonce),
    contentKey,
    zip as Bytes,
  )
  const result = new Uint8Array(HEAD_BYTES + locked.byteLength)
  result.set([FORMAT])
  result.set(nonce, FORMAT_BYTES)
  result.set(new Uint8Array(locked), HEAD_BYTES)
  return result
}

/** Throws a `ShareLockError` when the bytes are not this version of this share. */
export async function unlockShare(
  bytes: Uint8Array,
  { shareId, contentKey }: ShareKeys,
  version: number,
): Promise<ShareFiles> {
  if (bytes.length > 0 && bytes[0] > FORMAT) {
    throw new ShareLockError('newer-format')
  }
  if (bytes[0] !== FORMAT || bytes.length < HEAD_BYTES + TAG_BYTES) {
    throw new ShareLockError('damaged')
  }
  const nonce = bytes.slice(FORMAT_BYTES, HEAD_BYTES)
  const zip = await crypto.subtle
    .decrypt(
      cipher(shareId, version, nonce),
      contentKey,
      bytes.slice(HEAD_BYTES),
    )
    .catch(() => {
      throw new ShareLockError('damaged')
    })
  return unzipShare(new Uint8Array(zip))
}

function unzipShare(zip: Bytes): ShareFiles {
  let files = 0
  let bytes = 0
  try {
    const contents = unzipSync(zip, {
      // It runs before each file, and fflate never writes more than the larger size.
      filter({ size, originalSize }) {
        files += 1
        // A stored file has the size of its bytes in the zip, whatever it says.
        bytes += Math.max(size, originalSize)
        if (files > MAX_FILES || bytes > MAX_TEXT_BYTES) {
          throw new ShareLockError('damaged')
        }
        return true
      },
    })
    return new Map(
      Object.entries(contents).map(([name, content]) => [
        name,
        strFromU8(content),
      ]),
    )
  } catch {
    throw new ShareLockError('damaged')
  }
}
