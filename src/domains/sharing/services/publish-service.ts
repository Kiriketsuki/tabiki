import type { FullTrip } from '@/domains/trip/models/persisted'
import type { ShareRepository } from '@/domains/sharing/repositories/ShareRepository'
import {
  isWaiting,
  type PendingPublish,
  type PlannedShare,
  type QueuedPublish,
} from '@/domains/sharing/models/planned-share'
import { toBase64 } from './base64'
import type { CodeLine } from './code-check'
import { makePublishCopy } from './publish-copy'
import { createLinkSecret, deriveShareKeys, lockShare } from './share-lock'
import {
  MAX_SHARE_BYTES,
  ShareStoreError,
  type PlannerSession,
  type ShareStore,
  type ShareStoreReason,
} from './share-store'
import type { ShareSwitches } from './shared-copy'

/** This file is in the locked copy. The viewer shows its time as "Published 14:05". */
export const SHARE_INFO_FILE = 'share.json'

export type PublishResult =
  | { readonly kind: 'published' }
  /** The app keeps the work and sends it later. */
  | { readonly kind: 'waiting'; readonly reason: ShareStoreReason }
  /** The planner did not see these lines yet. The app sent nothing. */
  | { readonly kind: 'check-lines'; readonly lines: readonly CodeLine[] }
  /** Another phone published. The planner must choose before the app replaces it. */
  | { readonly kind: 'newer' }
  /** The planner stopped this link. It never comes back. */
  | { readonly kind: 'stopped' }
  | { readonly kind: 'sign-in-needed' }
  /** The link belongs to the planner with this address. */
  | { readonly kind: 'other-planner'; readonly email: string }
  | { readonly kind: 'too-large' }
  /** A newer tap took over. This work sent nothing, and it answers for no tap. */
  | { readonly kind: 'replaced' }

export interface SessionStorage {
  load(): PlannerSession | null
  save(session: PlannerSession | null): void
}

export interface PublishOptions {
  /** The planner wants to replace the version of another phone. */
  readonly replace?: boolean
  /** The lines that look like a code, and that the planner accepted on the screen. */
  readonly seen?: readonly string[]
}

type ResultListener = (tripId: string, result: PublishResult) => void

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

const newShare = (tripId: string): PlannedShare => ({
  tripId,
  linkSecret: createLinkSecret(),
  version: 0,
  lastFromOther: false,
  switches: NOTHING_EXTRA,
  checkedLines: [],
  planner: null,
  published: null,
  pending: null,
  queued: null,
  stop: null,
})

/** Stops the bytes that wait. Only the question if they arrived stays. */
const withdrawn = (share: PlannedShare): Partial<PlannedShare> =>
  share.queued || share.pending?.isHeld === false
    ? {
        queued: null,
        pending: share.pending && { ...share.pending, isHeld: true },
      }
    : {}

class Replaced extends Error {}

/**
 * Publishes trips. The group never gets more than the planner chose at the last tap:
 *
 * - A new tap withdraws everything that waits, and it cancels a send that runs.
 * - The app reads the queue again right before the bytes leave the phone.
 * - Only the planner who tapped sends the work.
 */
export class PublishService {
  readonly #deps: PublishDependencies
  readonly #now: () => Date
  /** The work for one trip goes in order. */
  readonly #lastWork = new Map<string, Promise<unknown>>()
  readonly #running = new Map<string, AbortController>()
  #lastSave: Promise<unknown> = Promise.resolve()
  readonly #listeners = new Set<ResultListener>()

  constructor(deps: PublishDependencies) {
    this.#deps = deps
    this.#now = deps.now ?? (() => new Date())
  }

  find(tripId: string): Promise<PlannedShare | null> {
    return this.#deps.shares.find(tripId)
  }

  /**
   * The app keeps the switches for each trip. They work from the next publish. When a
   * switch goes off, a copy that waits does not go out any more.
   */
  saveSwitches(tripId: string, next: ShareSwitches): Promise<PlannedShare> {
    const goesOff = ({ switches }: PlannedShare) =>
      (Object.keys(next) as (keyof ShareSwitches)[]).some(
        (key) => switches[key] && !next[key],
      )
    return this.#change(tripId, (share) => {
      if (!goesOff(share)) return { switches: next }
      this.#running.get(tripId)?.abort()
      return { ...withdrawn(share), switches: next }
    })
  }

  /** Says if the trip differs from the last version that the server confirmed. */
  async hasChanges(trip: FullTrip, share: PlannedShare): Promise<boolean> {
    // Nobody on this phone knows the content that another phone published.
    if (!share.published || share.lastFromOther) return true
    const { digest } = await makePublishCopy(trip, share.switches)
    return digest !== share.published.digest
  }

  /** Publishes the trip as it is now. */
  async publish(
    tripId: string,
    { replace = false, seen = [] }: PublishOptions = {},
  ): Promise<PublishResult> {
    // The first step of a tap. A send that runs loses nothing, because it waits again.
    this.#running.get(tripId)?.abort()
    const refusal = await this.#refusePlanner(tripId)
    if (refusal) return refusal
    const withdraw = this.#change(tripId, withdrawn)
    return this.#inOrder(tripId, async (signal) => {
      await withdraw
      const problem = await this.#queue(tripId, seen)
      return problem ?? this.#advance(tripId, signal, replace)
    })
  }

  /** Ends the link for good. The stop waits until the server confirms it. */
  async stop(tripId: string): Promise<PublishResult> {
    this.#running.get(tripId)?.abort()
    const refusal = await this.#refusePlanner(tripId)
    if (refusal?.kind === 'other-planner') return refusal
    // The phone keeps the tap at once, also when a slow send still runs.
    await this.#change(tripId, (share) => ({
      ...withdrawn(share),
      stop: share.stop ?? 'waiting',
    }))
    return this.#inOrder(tripId, (signal) => this.#advance(tripId, signal))
  }

  /** Tells the screen about work that the app did by itself. */
  onResult(listener: ResultListener): () => void {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  /** Sends what waits for one trip. Returns null when nothing waits. */
  async resume(tripId: string): Promise<PublishResult | null> {
    const share = await this.#deps.shares.find(tripId)
    if (!share || !isWaiting(share)) return null
    const refusal = await this.#refusePlanner(tripId)
    if (refusal) return refusal
    return this.#inOrder(tripId, (signal) => this.#advance(tripId, signal))
  }

  /** Sends what waits for each trip, for example when the signal comes back. */
  async resumeAll(): Promise<void> {
    if (!this.#deps.sessions.load()) return
    for (const { tripId } of await this.#deps.shares.findWaiting()) {
      const result = await this.resume(tripId)
      if (result && result.kind !== 'replaced') {
        this.#listeners.forEach((listener) => listener(tripId, result))
      }
    }
  }

  /** The planner keeps the version of another phone, or drops work of another planner. */
  async dropWaiting(tripId: string): Promise<void> {
    this.#running.get(tripId)?.abort()
    const isOther = (await this.#refusePlanner(tripId)) !== null
    await this.#change(tripId, (share) => {
      if (share.version > 0) {
        return { pending: null, queued: null, lastFromOther: true }
      }
      // The first bytes can be on the server under the name of the other planner, so
      // this trip gets a new link.
      const { switches } = share
      return isOther ? { ...newShare(tripId), switches } : withdrawn(share)
    })
  }

  /** Finds out if another phone published or stopped the link. It needs no sign-in. */
  async look(tripId: string): Promise<void> {
    const share = await this.#deps.shares.find(tripId)
    if (!share || share.version === 0 || share.stop || share.pending) return
    try {
      const { shareId } = await deriveShareKeys(share.linkSecret)
      const head = await this.#deps.store.check(shareId)
      if (head?.state === 'stopped') await this.#confirmStop(tripId)
      await this.#change(tripId, ({ version }) =>
        head && head.version > version ? { lastFromOther: true } : {},
      )
    } catch (error) {
      if (!(error instanceof ShareStoreError)) throw error
    }
  }

  #inOrder(
    tripId: string,
    work: (signal: AbortSignal) => Promise<PublishResult>,
  ): Promise<PublishResult> {
    const controller = new AbortController()
    const start = () => {
      this.#running.set(tripId, controller)
      return work(controller.signal)
    }
    const before = this.#lastWork.get(tripId) ?? Promise.resolve()
    const next = before.then(start, start)
    this.#lastWork.set(tripId, next)
    return next
  }

  /**
   * Changes only the named fields. A send can take a minute, and the planner can
   * change a switch or tap again in that time.
   */
  #change(
    tripId: string,
    change: (share: PlannedShare) => Partial<PlannedShare>,
  ): Promise<PlannedShare> {
    const save = async () => {
      const share = await this.#read(tripId)
      const changes = change(share)
      return Object.keys(changes).length > 0
        ? this.#deps.shares.save({ ...share, ...changes })
        : share
    }
    const next = this.#lastSave.then(save, save)
    this.#lastSave = next
    return next
  }

  async #read(tripId: string): Promise<PlannedShare> {
    return (await this.#deps.shares.find(tripId)) ?? newShare(tripId)
  }

  /** Returns null when the person who signed in can change this link. */
  async #refusePlanner(tripId: string): Promise<PublishResult | null> {
    const session = this.#deps.sessions.load()
    if (!session) return { kind: 'sign-in-needed' }
    const share = await this.#read(tripId)
    const { planner } = share
    const isFree = share.version === 0 && !share.pending && !share.queued
    return !planner || planner.id === session.plannerId || isFree
      ? null
      : { kind: 'other-planner', email: planner.email }
  }

  /** Puts the exact copy of this tap into the queue, or says why it cannot. */
  async #queue(
    tripId: string,
    seen: readonly string[],
  ): Promise<PublishResult | null> {
    const session = this.#deps.sessions.load()
    if (!session) return { kind: 'sign-in-needed' }
    const share = await this.#read(tripId)
    if (share.stop) return null
    const trip = await this.#deps.findTrip(tripId)
    if (!trip) throw new Error(`Trip "${tripId}" not found`)

    const copy = await makePublishCopy(trip, share.switches)
    const checkedLines = [...new Set([...share.checkedLines, ...seen])]
    const known = new Set(checkedLines)
    const lines = copy.codeLines.filter(({ text }) => !known.has(text))
    if (lines.length > 0) return { kind: 'check-lines', lines }

    const queued: QueuedPublish = {
      id: crypto.randomUUID(),
      files: [...copy.files],
      digest: copy.digest,
      at: this.#now().toISOString(),
    }
    const planner = { id: session.plannerId, email: session.email }
    await this.#change(tripId, () => ({ queued, checkedLines, planner }))
    return null
  }

  /** Goes on from any state that earlier work left behind. */
  async #advance(
    tripId: string,
    signal: AbortSignal,
    replace = false,
  ): Promise<PublishResult> {
    try {
      const share = await this.#read(tripId)
      if (share.stop === 'done') return { kind: 'stopped' }
      if (share.stop === 'waiting') return await this.#sendStop(share, signal)
      const problem = await this.#settle(share, replace)
      if (problem) return problem
      const locked = await this.#lockQueued(tripId, replace)
      if (locked) return locked
      return await this.#sendPending(tripId, signal)
    } catch (error) {
      return this.#explain(error, signal)
    }
  }

  /** Finds out if an earlier publish arrived, so that the next number is right. */
  async #settle(
    share: PlannedShare,
    replace: boolean,
  ): Promise<PublishResult | null> {
    const { tripId, pending } = share
    if (!pending && !replace) return null
    const { shareId } = await deriveShareKeys(share.linkSecret)
    const head = await this.#deps.store.check(shareId)
    if (head?.state === 'stopped') return this.#confirmStop(tripId)
    const version = head?.version ?? 0
    if (
      pending?.version === version &&
      (await this.#isOurs(shareId, pending))
    ) {
      await this.#confirm(tripId, pending)
      return null
    }
    if (version > share.version && !replace) return { kind: 'newer' }
    // The number is free, or the planner replaces the version of the other phone.
    await this.#change(tripId, (current) =>
      current.queued ? { version, pending: null } : {},
    )
    return null
  }

  /** Gives the queued trip its number and keeps the locked bytes on the phone. */
  async #lockQueued(
    tripId: string,
    replace: boolean,
  ): Promise<PublishResult | null> {
    const share = await this.#read(tripId)
    const { queued, published, lastFromOther } = share
    if (!queued) return null
    const isTheSame = published?.digest === queued.digest && !lastFromOther
    if (isTheSame && !replace) {
      await this.#leaveQueue(tripId, queued, { pending: null })
      return { kind: 'published' }
    }
    const { id, files, digest, at } = queued
    const version = share.version + 1
    const info = JSON.stringify({ published_at: at })
    const body = await lockShare(
      new Map([...files, [SHARE_INFO_FILE, info]]),
      await deriveShareKeys(share.linkSecret),
      version,
    )
    if (body.length > MAX_SHARE_BYTES) {
      await this.#leaveQueue(tripId, queued, { pending: null })
      return { kind: 'too-large' }
    }
    const pending = { id, version, body, digest, at, isHeld: false }
    await this.#leaveQueue(tripId, queued, { pending })
    return null
  }

  /** A newer tap can have its own copy in the queue. That copy must stay there. */
  async #leaveQueue(
    tripId: string,
    { id }: QueuedPublish,
    change: Partial<PlannedShare>,
  ): Promise<void> {
    await this.#change(tripId, ({ queued }) =>
      queued?.id === id ? { ...change, queued: null } : {},
    )
  }

  async #sendPending(
    tripId: string,
    signal: AbortSignal,
  ): Promise<PublishResult> {
    const share = await this.#read(tripId)
    const { pending } = share
    if (signal.aborted || pending?.isHeld) throw new Replaced()
    // An earlier publish arrived, and nothing else waits.
    if (!pending) return { kind: 'published' }
    const { shareId } = await deriveShareKeys(share.linkSecret)
    const { version, body } = pending
    try {
      await this.#put(share, shareId, { version, state: 'live', body }, signal)
    } catch (error) {
      if (!(error instanceof ShareStoreError) || error.reason !== 'refused') {
        throw error
      }
      const problem = await this.#explainRefusal(tripId, pending, shareId)
      if (problem) return problem
    }
    await this.#confirm(tripId, pending)
    return { kind: 'published' }
  }

  async #put(
    { tripId, planner, pending }: PlannedShare,
    shareId: string,
    next: Parameters<ShareStore['put']>[2],
    signal: AbortSignal,
  ): Promise<void> {
    const { store, sessions } = this.#deps
    const session = sessions.load()
    if (!session) throw new ShareStoreError('sign-in-needed')
    if (planner && planner.id !== session.plannerId) throw new Replaced()
    const renewed = await store.put(session, shareId, next, {
      signal,
      // Another tab can hold these bytes back, and it cannot cancel this send.
      isStillWanted: async () => {
        const now = await this.#read(tripId)
        return next.state === 'stopped'
          ? now.stop === 'waiting'
          : now.pending?.id === pending?.id &&
              now.pending?.isHeld === false &&
              now.stop === null
      },
    })
    // Another planner can have signed in during a slow send.
    if (sessions.load()?.plannerId === renewed.plannerId) sessions.save(renewed)
  }

  /** The server gives no reason. Returns null when the publish arrived earlier. */
  async #explainRefusal(
    tripId: string,
    pending: PendingPublish,
    shareId: string,
  ): Promise<PublishResult | null> {
    const head = await this.#deps.store.check(shareId)
    if (head?.state === 'stopped') return this.#confirmStop(tripId)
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

  async #confirm(
    tripId: string,
    { id, version, digest, at }: PendingPublish,
  ): Promise<void> {
    await this.#change(tripId, ({ pending }) => ({
      version,
      published: { digest, at },
      lastFromOther: false,
      pending: pending?.id === id ? null : pending,
    }))
  }

  /** A stop replaces each version, also one from another phone. */
  async #sendStop(
    share: PlannedShare,
    signal: AbortSignal,
  ): Promise<PublishResult> {
    const { store } = this.#deps
    const { shareId } = await deriveShareKeys(share.linkSecret)
    const head = await store.check(shareId)
    // With no share on the server, there is nothing that the group can open.
    if (!head || head.state === 'stopped') {
      return this.#confirmStop(share.tripId)
    }
    const version = head.version + 1
    try {
      await this.#put(share, shareId, { version, state: 'stopped' }, signal)
    } catch (error) {
      if (!(error instanceof ShareStoreError) || error.reason !== 'refused') {
        throw error
      }
      const next = await store.check(shareId)
      if (next?.state === 'stopped') return this.#confirmStop(share.tripId)
      // With a new version from another phone, the stop waits for the next try.
      throw new ShareStoreError(
        next?.version === head.version ? 'sign-in-needed' : 'unconfirmed',
      )
    }
    return this.#confirmStop(share.tripId)
  }

  async #confirmStop(tripId: string): Promise<PublishResult> {
    await this.#change(tripId, () => ({
      stop: 'done',
      pending: null,
      queued: null,
    }))
    return { kind: 'stopped' }
  }

  #explain(error: unknown, signal: AbortSignal): PublishResult {
    if (error instanceof Replaced) return { kind: 'replaced' }
    if (!(error instanceof ShareStoreError)) throw error
    if (signal.aborted || error.reason === 'cancelled') {
      return { kind: 'replaced' }
    }
    if (error.reason === 'sign-in-needed') {
      this.#deps.sessions.save(null)
      return { kind: 'sign-in-needed' }
    }
    return error.reason === 'too-large'
      ? { kind: 'too-large' }
      : { kind: 'waiting', reason: error.reason }
  }
}
