import { isStorageFull } from '@/shared/db/storage-full'
import { recordFault } from '@/shared/report-log'
import { logger } from '@/shared/logger'
import { mapTripFolder } from '@/domains/trip-data/mappers/type-mapper'
import type { MappedEntities } from '@/domains/trip-data/types/import-types'
import { validateForImport } from '@/domains/trip-data/validators/import-validator'
import {
  OutdatedVersionError,
  type FollowedTripRepository,
} from '@/domains/sharing/repositories/FollowedTripRepository'
import {
  followedTripId,
  type FollowedTrip,
} from '@/domains/sharing/models/followed-trip'
import { parseFolder, type TripFolder } from '@/lib/trkip-format'
import { SHARE_INFO_FILE } from './publish-service'
import {
  deriveShareKeys,
  ShareLockError,
  unlockShare,
  type ShareFiles,
  type ShareKeys,
} from './share-lock'
import { ShareStoreError, type LiveShare, type ShareStore } from './share-store'
import { toViewerCopy } from './viewer-copy'

/** Each reason has its own message with one next step. */
export type OpenProblem =
  | 'incomplete-link'
  | 'not-online'
  | 'stopped'
  | 'newer-format'
  | 'damaged'
  | 'phone-full'
  | 'not-saved'
  | 'offline'
  | 'unavailable'

export type OpenResult =
  | { readonly kind: 'opened'; readonly tripId: string }
  | { readonly kind: 'problem'; readonly problem: OpenProblem }

/** After `kept`, the phone still has the last good copy. */
export type CheckResult =
  | { readonly kind: 'updated' | 'same' | 'stopped' | 'removed' }
  | { readonly kind: 'kept'; readonly problem: OpenProblem }

export interface OpenDependencies {
  readonly followed: FollowedTripRepository
  readonly store: Pick<ShareStore, 'check' | 'get'>
  readonly now?: () => Date
}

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
  if (!data || validateForImport(data, { readOnly: true }).errors.length > 0) {
    throw new ShareLockError('damaged')
  }
  return data
}

/**
 * An import gives each day a new random id. Here the date makes the id, so that an
 * open day stays open on the screen after an update.
 */
function withStableDays(entities: MappedEntities): MappedEntities {
  const { days, items, pins, trip } = entities
  const ids = new Map(days.map(({ id, date }) => [id, `${trip.id}/${date}`]))
  const stable = (id: string) => ids.get(id) ?? id
  return {
    ...entities,
    days: days.map((day) => ({ ...day, id: stable(day.id) })),
    items: items.map((item) => ({ ...item, day_id: stable(item.day_id) })),
    pins: pins.map((pin) => ({
      ...pin,
      day_id: pin.day_id === null ? null : stable(pin.day_id),
    })),
  }
}

/** The database did not take the new version. The old copy stays as it is. */
class SaveError extends Error {
  constructor(override readonly cause: unknown) {
    super('The shared trip was not saved', { cause })
    this.name = 'SaveError'
  }
}

/** Throws each error that is no answer of the server, of the lock or of the save. */
function problemOf(error: unknown): OpenProblem {
  if (error instanceof ShareLockError) {
    return error.reason === 'bad-secret' ? 'incomplete-link' : error.reason
  }
  if (error instanceof ShareStoreError) {
    return error.reason === 'offline' ? 'offline' : 'unavailable'
  }
  if (error instanceof SaveError) {
    // A database error can repeat the values it could not save.
    logger.error('[sharing] A shared trip was not saved.')
    return isStorageFull(error.cause) ? 'phone-full' : 'not-saved'
  }
  throw error
}

/** Opens a trip from a link, keeps a locked copy on this phone and updates it. */
export class OpenService {
  readonly #deps: OpenDependencies
  readonly #now: () => Date
  /** The app, a page and a tap can ask at the same moment. One check is enough. */
  readonly #running = new Map<string, Promise<CheckResult>>()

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
        return { kind: 'problem', problem: 'stopped' }
      }
      await this.#take(linkSecret, keys, share, false)
      return { kind: 'opened', tripId }
    } catch (error) {
      recordFault('fault:shareOpen')
      const problem = problemOf(error)
      return tripId
        ? this.#keepCopy(tripId, problem)
        : { kind: 'problem', problem }
    }
  }

  /** Asks for a newer version. It costs one small read when nothing changed. */
  check(tripId: string): Promise<CheckResult> {
    const running = this.#running.get(tripId)
    if (running) return running
    const next = this.#check(tripId).finally(() => this.#running.delete(tripId))
    this.#running.set(tripId, next)
    return next
  }

  async findAll(): Promise<readonly FollowedTrip[]> {
    return this.#deps.followed.findAll()
  }

  /** Takes the trip off this phone. The link still opens it again. */
  async remove(tripId: string): Promise<void> {
    await this.#deps.followed.remove(tripId)
  }

  async #check(tripId: string): Promise<CheckResult> {
    const { followed, store } = this.#deps
    const saved = await followed.find(tripId)
    if (!saved) return { kind: 'removed' }
    try {
      const keys = await deriveShareKeys(saved.linkSecret)
      const head = await store.check(keys.shareId)
      if (!head) return { kind: 'kept', problem: 'not-online' }
      if (head.state === 'stopped') {
        await followed.remove(tripId)
        return { kind: 'stopped' }
      }
      // The server can show an old version, but the phone never goes back.
      if (head.version <= saved.version) {
        await followed.saveCheck(tripId, this.#now().toISOString())
        return { kind: 'same' }
      }
      const share = await store.get(keys.shareId)
      if (!share) return { kind: 'kept', problem: 'not-online' }
      if (share.state === 'stopped') {
        await followed.remove(tripId)
        return { kind: 'stopped' }
      }
      const isNew = await this.#take(saved.linkSecret, keys, share, true)
      return { kind: isNew ? 'updated' : 'same' }
    } catch (error) {
      return { kind: 'kept', problem: problemOf(error) }
    }
  }

  /** Replaces the copy on this phone. Returns false for a version that it has. */
  async #take(
    linkSecret: string,
    keys: ShareKeys,
    { version, body }: LiveShare,
    isUpdate: boolean,
  ): Promise<boolean> {
    const { followed } = this.#deps
    const tripId = followedTripId(keys.shareId)
    const checkedAt = this.#now().toISOString()
    const saved = await followed.find(tripId)
    if (saved && version <= saved.version) {
      await followed.saveCheck(tripId, checkedAt)
      return false
    }
    const files = await unlockShare(body, keys, version)
    const trip = toViewerCopy(readTrip(files), tripId)
    const publishedAt = readPublishedAt(files)
    try {
      await followed.replace(
        { tripId, linkSecret, version, publishedAt, checkedAt },
        withStableDays(mapTripFolder(trip, checkedAt)),
        { isUpdate },
      )
      return true
    } catch (error) {
      if (error instanceof OutdatedVersionError) return false
      throw new SaveError(error)
    }
  }

  /** Only a stop deletes a copy. In each other case, the saved trip still opens. */
  async #keepCopy(tripId: string, problem: OpenProblem): Promise<OpenResult> {
    return (await this.#deps.followed.find(tripId))
      ? { kind: 'opened', tripId }
      : { kind: 'problem', problem }
  }
}
