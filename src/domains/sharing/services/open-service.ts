import { mapTripFolder } from '@/domains/trip-data/mappers/type-mapper'
import { validateForImport } from '@/domains/trip-data/validators/import-validator'
import type { FollowedTripRepository } from '@/domains/sharing/repositories/FollowedTripRepository'
import { followedTripId } from '@/domains/sharing/models/followed-trip'
import { parseFolder, type TripFolder } from '@/lib/trkip-format'
import { SHARE_INFO_FILE } from './publish-service'
import {
  deriveShareKeys,
  ShareLockError,
  unlockShare,
  type ShareFiles,
} from './share-lock'
import { ShareStoreError, type ShareStore } from './share-store'
import { toViewerCopy } from './viewer-copy'

/** Each reason has its own message with one next step. */
export type OpenProblem =
  | 'incomplete-link'
  | 'not-online'
  | 'stopped'
  | 'newer-format'
  | 'damaged'
  | 'offline'
  | 'unavailable'

export type OpenResult =
  | { readonly kind: 'opened'; readonly tripId: string }
  | { readonly kind: 'problem'; readonly problem: OpenProblem }

export interface OpenDependencies {
  readonly followed: FollowedTripRepository
  readonly store: Pick<ShareStore, 'get'>
  readonly now?: () => Date
}

const problem = (reason: OpenProblem): OpenResult => ({
  kind: 'problem',
  problem: reason,
})

function readPublishedAt(files: ShareFiles): string | null {
  try {
    const info = JSON.parse(files.get(SHARE_INFO_FILE) ?? '') as {
      published_at?: unknown
    }
    const at = info.published_at
    return typeof at === 'string' && !Number.isNaN(Date.parse(at)) ? at : null
  } catch {
    return null
  }
}

function readTrip(files: ShareFiles): TripFolder {
  const { data } = parseFolder(new Map(files))
  if (!data || validateForImport(data).errors.length > 0) {
    throw new ShareLockError('damaged')
  }
  return data
}

/** Opens a trip from a link and keeps a locked copy on this phone. */
export class OpenService {
  readonly #deps: OpenDependencies
  readonly #now: () => Date

  constructor(deps: OpenDependencies) {
    this.#deps = deps
    this.#now = deps.now ?? (() => new Date())
  }

  async open(linkSecret: string): Promise<OpenResult> {
    const { followed, store } = this.#deps
    let tripId: string | null = null
    try {
      const keys = await deriveShareKeys(linkSecret)
      tripId = followedTripId(keys.shareId)
      const share = await store.get(keys.shareId)
      if (!share) return await this.#keepCopy(tripId, 'not-online')
      if (share.state === 'stopped') {
        await followed.remove(tripId)
        return problem('stopped')
      }

      const existing = await followed.find(tripId)
      // The server can show an old version, but the phone never goes back.
      if (existing && share.version <= existing.version) {
        return { kind: 'opened', tripId }
      }
      const files = await unlockShare(share.body, keys, share.version)
      const now = this.#now().toISOString()
      const trip = toViewerCopy(readTrip(files), tripId)
      await followed.replace(
        {
          tripId,
          linkSecret,
          version: share.version,
          publishedAt: readPublishedAt(files),
          checkedAt: now,
        },
        mapTripFolder(trip, now),
      )
      return { kind: 'opened', tripId }
    } catch (error) {
      return this.#explain(error, tripId)
    }
  }

  /** Only a stop deletes a copy. In each other case, the saved trip still opens. */
  async #keepCopy(tripId: string, reason: OpenProblem): Promise<OpenResult> {
    return (await this.#deps.followed.find(tripId))
      ? { kind: 'opened', tripId }
      : problem(reason)
  }

  #explain(
    error: unknown,
    tripId: string | null,
  ): Promise<OpenResult> | OpenResult {
    if (error instanceof ShareLockError && error.reason === 'bad-secret') {
      return problem('incomplete-link')
    }
    if (!tripId) throw error
    if (error instanceof ShareLockError) {
      return this.#keepCopy(
        tripId,
        error.reason === 'newer-format' ? 'newer-format' : 'damaged',
      )
    }
    if (error instanceof ShareStoreError) {
      return this.#keepCopy(
        tripId,
        error.reason === 'offline' ? 'offline' : 'unavailable',
      )
    }
    throw error
  }
}
