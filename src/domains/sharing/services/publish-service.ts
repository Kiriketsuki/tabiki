import type { FullTrip } from '@/domains/trip/models/persisted'
import type { ShareRepository } from '@/domains/sharing/repositories/ShareRepository'
import type {
  PendingPublish,
  PlannedShare,
  QueuedPublish,
} from '@/domains/sharing/models/planned-share'
import { serializeFolder } from '@/lib/trkip-format'
import { toBase64 } from './base64'
import { createLinkSecret, deriveShareKeys, lockShare } from './share-lock'
import type { ShareFiles } from './share-lock'
import {
  MAX_SHARE_BYTES,
  ShareStoreError,
  type PlannerSession,
  type ShareStore,
  type ShareStoreReason,
} from './share-store'
import { buildSharedCopy, type ShareSwitches } from './shared-copy'

/** This file is in the locked copy. The viewer shows its time as "Published 14:05". */
export const SHARE_INFO_FILE = 'share.json'

export type PublishResult =
  | { readonly kind: 'published' }
  /** The app keeps the publish and sends it later. */
  | { readonly kind: 'waiting'; readonly reason: ShareStoreReason }
  /** Another phone published. The planner must choose before the app replaces it. */
  | { readonly kind: 'newer' }
  /** The planner stopped this link. It never comes back. */
  | { readonly kind: 'stopped' }
  | { readonly kind: 'sign-in-needed' }
  | { readonly kind: 'too-large' }

export interface SessionStorage {
  load(): PlannerSession | null
  save(session: PlannerSession | null): void
}

export interface PublishDependencies {
  readonly shares: ShareRepository
  readonly store: ShareStore
  readonly sessions: SessionStorage
  readonly findTrip: (tripId: string) => Promise<FullTrip | null>
  readonly now?: () => Date
}

export const NOTHING_EXTRA: ShareSwitches = {
  bookingCodes: false,
  costs: false,
  notes: false,
}

async function digestOf(files: ShareFiles): Promise<string> {
  const text = JSON.stringify([...files])
  const hash = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(text),
  )
  return toBase64(new Uint8Array(hash))
}

/** Publishes trips. The server gets each version once, also after a lost answer. */
export class PublishService {
  readonly #deps: PublishDependencies
  readonly #now: () => Date
  /** Two taps must not make two versions. */
  readonly #running = new Map<string, Promise<PublishResult>>()

  constructor(deps: PublishDependencies) {
    this.#deps = deps
    this.#now = deps.now ?? (() => new Date())
  }

  find(tripId: string): Promise<PlannedShare | null> {
    return this.#deps.shares.find(tripId)
  }

  /** The app keeps the switches for each trip. They work from the next publish. */
  async saveSwitches(
    tripId: string,
    switches: ShareSwitches,
  ): Promise<PlannedShare> {
    const share = await this.#findOrCreate(tripId)
    return this.#deps.shares.save({ ...share, switches })
  }

  /** The planner looked at these lines and shares them. The app asks only once. */
  async saveCheckedLines(
    tripId: string,
    lines: readonly string[],
  ): Promise<PlannedShare> {
    const share = await this.#findOrCreate(tripId)
    const checkedLines = [...new Set([...share.checkedLines, ...lines])]
    return this.#deps.shares.save({ ...share, checkedLines })
  }

  /** Says if the trip differs from the last version that the server confirmed. */
  async hasChanges(trip: FullTrip, share: PlannedShare): Promise<boolean> {
    if (!share.published) return true
    const files = this.#filesOf(trip, share.switches)
    return (await digestOf(files)) !== share.published.digest
  }

  publish(
    tripId: string,
    { replace = false }: { readonly replace?: boolean } = {},
  ): Promise<PublishResult> {
    return this.#once(tripId, () => this.#publish(tripId, replace))
  }

  /** Sends the publish of one trip that waits. Returns null when nothing waits. */
  async resume(tripId: string): Promise<PublishResult | null> {
    const share = await this.#deps.shares.find(tripId)
    if (!share?.pending && !share?.queued) return null
    if (!this.#deps.sessions.load()) return { kind: 'sign-in-needed' }
    return this.#once(tripId, async () =>
      this.#advance(await this.#findOrCreate(tripId), false),
    )
  }

  /** Sends each publish that waits, for example when the signal comes back. */
  async resumeAll(): Promise<void> {
    if (!this.#deps.sessions.load()) return
    for (const { tripId } of await this.#deps.shares.findWaiting()) {
      await this.resume(tripId)
    }
  }

  /** The planner keeps the version that another phone published. */
  async dropWaiting(tripId: string): Promise<void> {
    const share = await this.#deps.shares.find(tripId)
    if (share) {
      await this.#deps.shares.save({ ...share, pending: null, queued: null })
    }
  }

  #once(
    tripId: string,
    work: () => Promise<PublishResult>,
  ): Promise<PublishResult> {
    const running = this.#running.get(tripId)
    if (running) return running
    const next = work().finally(() => this.#running.delete(tripId))
    this.#running.set(tripId, next)
    return next
  }

  async #findOrCreate(tripId: string): Promise<PlannedShare> {
    const existing = await this.#deps.shares.find(tripId)
    return (
      existing ?? {
        tripId,
        linkSecret: createLinkSecret(),
        version: 0,
        switches: NOTHING_EXTRA,
        checkedLines: [],
        published: null,
        pending: null,
        queued: null,
      }
    )
  }

  #filesOf(trip: FullTrip, switches: ShareSwitches): ShareFiles {
    return serializeFolder(buildSharedCopy(trip, switches))
  }

  async #publish(tripId: string, replace: boolean): Promise<PublishResult> {
    if (!this.#deps.sessions.load()) return { kind: 'sign-in-needed' }
    const trip = await this.#deps.findTrip(tripId)
    if (!trip) throw new Error(`Trip "${tripId}" not found`)

    const share = await this.#findOrCreate(tripId)
    const files = this.#filesOf(trip, share.switches)
    const queued: QueuedPublish = {
      files: [...files],
      digest: await digestOf(files),
      at: this.#now().toISOString(),
    }
    // The phone keeps the trip as it is at the tap, also without a signal.
    const saved = await this.#deps.shares.save({ ...share, queued })
    return this.#advance(saved, replace)
  }

  /** Goes on from any state that an earlier publish left behind. */
  async #advance(
    share: PlannedShare,
    replace: boolean,
  ): Promise<PublishResult> {
    try {
      const settled = await this.#settle(share, replace)
      if ('kind' in settled) return settled
      const ready = settled.queued
        ? await this.#lockQueued(settled, settled.queued, replace)
        : settled
      if ('kind' in ready) return ready
      return ready.pending
        ? await this.#send(ready, ready.pending)
        : { kind: 'published' }
    } catch (error) {
      return this.#waiting(error)
    }
  }

  /** Finds out if an earlier publish arrived, so that the next number is right. */
  async #settle(
    share: PlannedShare,
    replace: boolean,
  ): Promise<PlannedShare | PublishResult> {
    const { pending, queued } = share
    if (!pending && !replace) return share
    const { shareId } = await deriveShareKeys(share.linkSecret)
    const head = await this.#deps.store.check(shareId)
    if (head?.state === 'stopped') return { kind: 'stopped' }
    const version = head?.version ?? 0
    if (
      pending?.version === version &&
      (await this.#isOurs(shareId, pending))
    ) {
      return this.#confirm(share, pending)
    }
    if (version > share.version && !replace) return { kind: 'newer' }
    // The number is free, or the planner replaces the version of the other phone.
    return queued ? { ...share, version, pending: null } : share
  }

  /** Gives the queued trip its number and keeps the locked bytes on the phone. */
  async #lockQueued(
    share: PlannedShare,
    { files, digest, at }: QueuedPublish,
    replace: boolean,
  ): Promise<PlannedShare | PublishResult> {
    if (share.published?.digest === digest && !replace) {
      return this.#deps.shares.save({ ...share, queued: null })
    }
    const version = share.version + 1
    const keys = await deriveShareKeys(share.linkSecret)
    const info = JSON.stringify({ published_at: at })
    const body = await lockShare(
      new Map([...files, [SHARE_INFO_FILE, info]]),
      keys,
      version,
    )
    if (body.length > MAX_SHARE_BYTES) {
      await this.#deps.shares.save({ ...share, queued: null })
      return { kind: 'too-large' }
    }
    const pending: PendingPublish = { version, body, digest, at }
    return this.#deps.shares.save({ ...share, pending, queued: null })
  }

  async #send(
    share: PlannedShare,
    pending: PendingPublish,
  ): Promise<PublishResult> {
    const { store, sessions } = this.#deps
    const session = sessions.load()
    if (!session) return { kind: 'sign-in-needed' }
    const { shareId } = await deriveShareKeys(share.linkSecret)
    const { version, body } = pending
    try {
      const next = await store.put(session, shareId, {
        version,
        state: 'live',
        body,
      })
      sessions.save(next)
    } catch (error) {
      if (!(error instanceof ShareStoreError) || error.reason !== 'refused') {
        throw error
      }
      const reason = await this.#explainRefusal(pending, shareId)
      if (reason) return reason
    }
    await this.#confirm(share, pending)
    return { kind: 'published' }
  }

  /** The server gives no reason. Returns null when the publish arrived earlier. */
  async #explainRefusal(
    pending: PendingPublish,
    shareId: string,
  ): Promise<PublishResult | null> {
    const head = await this.#deps.store.check(shareId)
    if (head?.state === 'stopped') return { kind: 'stopped' }
    if ((head?.version ?? 0) < pending.version) {
      // The version is right, so the server does not accept this planner.
      throw new ShareStoreError('sign-in-needed')
    }
    return (await this.#isOurs(shareId, pending)) ? null : { kind: 'newer' }
  }

  async #isOurs(shareId: string, pending: PendingPublish): Promise<boolean> {
    const stored = await this.#deps.store.get(shareId)
    return (
      stored?.state === 'live' &&
      stored.version === pending.version &&
      toBase64(stored.body) === toBase64(pending.body)
    )
  }

  #confirm(
    share: PlannedShare,
    { version, digest, at }: PendingPublish,
  ): Promise<PlannedShare> {
    return this.#deps.shares.save({
      ...share,
      version,
      published: { digest, at },
      pending: null,
    })
  }

  #waiting(error: unknown): PublishResult {
    if (!(error instanceof ShareStoreError)) throw error
    if (error.reason === 'sign-in-needed') {
      this.#deps.sessions.save(null)
      return { kind: 'sign-in-needed' }
    }
    return error.reason === 'too-large'
      ? { kind: 'too-large' }
      : { kind: 'waiting', reason: error.reason }
  }
}
