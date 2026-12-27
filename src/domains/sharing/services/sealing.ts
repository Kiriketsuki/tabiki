import { toBase64 } from './base64'
import { deriveShareKeys, lockShare, type ShareFiles } from './share-lock'

/** The crypto that a publish needs. The random test has one without real crypto. */
export interface Sealing {
  shareId(linkSecret: string): Promise<string>
  lock(
    linkSecret: string,
    files: ShareFiles,
    version: number,
  ): Promise<Uint8Array>
  /** Two copies with the same content have the same digest. */
  digest(files: ShareFiles): Promise<string>
}

export const webCryptoSealing: Sealing = {
  async shareId(linkSecret) {
    return (await deriveShareKeys(linkSecret)).shareId
  },
  async lock(linkSecret, files, version) {
    return lockShare(files, await deriveShareKeys(linkSecret), version)
  },
  async digest(files) {
    const text = JSON.stringify([...files])
    const bytes = new TextEncoder().encode(text)
    return toBase64(
      new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
    )
  },
}

const MARK_BYTES = 13

/**
 * The start of the locked bytes holds a random nonce, so it names exactly these bytes.
 * With it, the phone knows its own bytes on the server, also when they arrive late.
 */
export const markOf = (body: Uint8Array): string =>
  toBase64(body.slice(0, MARK_BYTES))
