import type { FullTrip } from '@/domains/trip/models/persisted'
import { serializeFolder } from '@/lib/trkip-format'
import { toBase64 } from './base64'
import { findCodesToCheck, type CodeLine } from './code-check'
import type { ShareFiles } from './share-lock'
import { buildSharedCopy, type ShareSwitches } from './shared-copy'

/** What one tap on publish would send. */
export interface PublishCopy {
  readonly files: ShareFiles
  /** Two copies with the same content have the same digest. */
  readonly digest: string
  readonly codeLines: readonly CodeLine[]
}

export async function makePublishCopy(
  trip: FullTrip,
  switches: ShareSwitches,
): Promise<PublishCopy> {
  const folder = buildSharedCopy(trip, switches)
  const files = serializeFolder(folder)
  const hash = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(JSON.stringify([...files])),
  )
  return {
    files,
    digest: toBase64(new Uint8Array(hash)),
    codeLines: findCodesToCheck(folder),
  }
}
