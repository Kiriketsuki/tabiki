import type { ShareTable } from '@/domains/sharing/repositories/ShareRepository'
import { recordFault } from '@/shared/report-log'
import {
  isFromOther,
  isUnchecked,
  isUnsure,
  lastPublished,
  type PendingPublish,
  type PlannedShare,
} from '@/domains/sharing/models/planned-share'
import { WorkEnds, type PublishResult } from './publish-results'
import { markOf, type Sealing } from './sealing'
import { createLinkSecret } from './share-lock'
import {
  MAX_SHARE_BYTES,
  ShareStoreError,
  type PlannerSession,
  type Share,
  type ShareStore,
} from './share-store'

/** This file is in the locked copy. The viewer shows its time as "Published 14:05". */
export const SHARE_INFO_FILE = 'share.json'

export interface SessionStorage {
  load(): PlannerSession | null
  save(session: PlannerSession | null): void
  /** A fresh sign-in or a sign-out on the phone must reach disk before the page changes. */
  change?(next: Promise<PlannerSession> | null): Promise<void>
  verify?(signInId: string): Promise<void>
}

export interface WorkDependencies {
  readonly shares: ShareTable
  readonly store: ShareStore
  readonly sessions: SessionStorage
  readonly sealing: Sealing
}

/** Names one act of the planner. A row can disappear and come back with a new link. */
export interface Ticket {
  readonly tripId: string
  readonly linkSecret: string
  readonly number: number
}

export const ticketOf = (share: PlannedShare): Ticket => ({
  tripId: share.tripId,
  linkSecret: share.linkSecret,
  number: share.ticket,
})

/** Each try learns something new from the server, so a few are always enough. */
const MAX_TRIES = 6

const REPLACED = new WorkEnds({ kind: 'replaced' })

/**
 * Does the work for one ticket. It keeps no state: before each step it reads the row
 * again, and it ends when the row holds another ticket.
 */
export class PublishWork {
  /** The sign-in that the last request used. */
  #used: PlannerSession | null = null
  /** The trip has a new link, and a tap that waits needs new work. */
  gaveNewLink = false

  constructor(
    private readonly deps: WorkDependencies,
    private readonly ticket: Ticket,
    /** Only saves transfer. The ticket decides, also when nobody aborts. */
    private readonly signal: AbortSignal,
  ) {}

  async run(): Promise<PublishResult> {
    try {
      for (let tries = 0; tries < MAX_TRIES; tries += 1) {
        const share = await this.#read()
        const result =
          share.stop === null
            ? await this.#publish(share)
            : await this.#stop(share)
        if (result) return result
      }
      return { kind: 'waiting', reason: 'unconfirmed' }
    } catch (error) {
      return this.#explain(error)
    }
  }

  /** Asks what the server holds, for a page that opens. */
  async look(): Promise<void> {
    try {
      const share = await this.#read()
      const shareId = await this.deps.sealing.shareId(share.linkSecret)
      const isKnown =
        !isUnsure(share) && (await this.#isCurrent(shareId, share))
      if (!isKnown) await this.#learn(shareId)
    } catch (error) {
      if (!(error instanceof ShareStoreError || error instanceof WorkEnds)) {
        throw error
      }
    }
  }

  /** The server holds the version that this phone knows. */
  async #isCurrent(
    shareId: string,
    { version }: PlannedShare,
  ): Promise<boolean> {
    const head = await this.deps.store.check(shareId)
    return head?.state === 'live' && head.version === version
  }

  /** One step in one transaction, and only while the row holds this ticket. */
  #step<T>(
    decide: (
      share: PlannedShare,
      hasTrip: () => Promise<boolean>,
    ) => Promise<StepOfWork<T>> | StepOfWork<T>,
  ): Promise<T> {
    const { tripId, linkSecret, number } = this.ticket
    return this.deps.shares.transact<T>(tripId, async (share, trip) => {
      if (share?.ticket !== number || share.linkSecret !== linkSecret) {
        throw REPLACED
      }
      const { change, remove, result } = await decide(share, () =>
        trip.exists(),
      )
      return {
        result,
        remove,
        ...(change ? { save: { ...share, ...change } } : {}),
      }
    })
  }

  #read(): Promise<PlannedShare> {
    return this.#step((share) => ({ result: share }))
  }

  async #publish(share: PlannedShare): Promise<PublishResult | null> {
    const { queued } = share
    // An older look at the server already answered this tap.
    if (!queued) return { kind: isFromOther(share) ? 'newer' : 'published' }
    const { sealing } = this.deps
    const shareId = await sealing.shareId(share.linkSecret)
    if (isUnsure(share)) {
      const news = await this.#learn(shareId)
      if (news) return news
    }
    const now = await this.#read()
    // The server does not know the link of the backup now. A later look can tell more.
    if (isUnchecked(now)) return { kind: 'waiting', reason: 'unconfirmed' }
    const digest = await sealing.digest(new Map(queued.files))
    // Older bytes can still arrive under the next number. Then the same content needs
    // a new version too, so that the number is taken.
    if (!isUnsure(now) && lastPublished(now)?.digest === digest) {
      return (await this.#isCurrent(shareId, now))
        ? this.#finish({ kind: 'published' })
        : this.#learn(shareId)
    }
    const pending = await this.#lock(now, digest)
    if (pending === 'too-large') return this.#finish({ kind: 'too-large' })
    return pending && this.#send(shareId, pending)
  }

  #finish(result: PublishResult): Promise<PublishResult> {
    return this.#step(() => ({
      result,
      change: { queued: null, pending: null },
    }))
  }

  /**
   * Two windows can lock the same tap. Both then send the bytes of the first one.
   * Returns null when the phone learned about a newer version meanwhile.
   */
  async #lock(
    { queued, linkSecret, version: known }: PlannedShare,
    digest: string,
  ): Promise<PendingPublish | 'too-large' | null> {
    if (!queued) throw REPLACED
    const version = known + 1
    const info = JSON.stringify({ published_at: queued.at })
    const files = new Map([...queued.files, [SHARE_INFO_FILE, info]])
    const body = await this.deps.sealing.lock(linkSecret, files, version)
    if (body.length > MAX_SHARE_BYTES) return 'too-large'
    const mine: PendingPublish = { version, body, mark: markOf(body), digest }
    return this.#step<PendingPublish | null>((share) => {
      if (share.version !== known) return { result: null }
      return share.pending?.version === version
        ? { result: share.pending }
        : { result: mine, change: { pending: mine } }
    })
  }

  async #send(
    shareId: string,
    { version, body, mark, digest }: PendingPublish,
  ): Promise<PublishResult | null> {
    try {
      await this.#put(shareId, { version, state: 'live', body }, (share) => {
        if (share.stop !== null || share.pending?.mark !== mark) throw REPLACED
        const { sent, queued } = share
        if (sent.some((each) => each.mark === mark)) return {}
        const entry = { mark, version, digest, at: queued?.at ?? '' }
        return { sent: [...sent, entry] }
      })
    } catch (error) {
      if (!isRefusal(error)) throw error
      const news = await this.#learn(shareId)
      if (news) return news
      const now = await this.#read()
      if (now.version !== version - 1) return null
      // The number is right, so the server does not accept this planner.
      throw new ShareStoreError('not-a-planner')
    }
    return this.#step<PublishResult | null>((share) =>
      // A late answer says nothing about what the server holds now.
      share.version > version
        ? { result: null }
        : {
            result: { kind: 'published' },
            change: {
              ...onServer(share, version, mark),
              queued: null,
              pending: null,
            },
          },
    )
  }

  /**
   * Sends bytes. `mayLeave` throws when they must stay, and says what to write down.
   *
   * The first transaction writes down that these bytes leave, so that a reload does not
   * forget them. The second one starts the request while it still locks out each other
   * window. So no act can come between the last look and the bytes.
   */
  async #put(
    shareId: string,
    next: Share,
    mayLeave: (share: PlannedShare) => Partial<PlannedShare>,
  ): Promise<void> {
    const { store, sessions } = this.deps
    const session = this.#session(await this.#read())
    this.#used = session
    if (sessions.verify) await sessions.verify(session.signInId)
    const renewed = await store.put(session, shareId, next, {
      signal: this.signal,
      leave: async (send) => {
        const look = async (
          share: PlannedShare,
          hasTrip: () => Promise<boolean>,
        ) => {
          if (next.state === 'live' && !(await hasTrip())) throw REPLACED
          this.#session(share)
          return { change: mayLeave(share), result: undefined }
        }
        await this.#step(look)
        await this.#step(async (share, hasTrip) => {
          await look(share, hasTrip)
          if (sessions.verify) {
            await sessions.verify(session.signInId)
            if (!this.#isStillUsed()) throw REPLACED
          }
          send()
          return { result: undefined }
        })
      },
    })
    // A newer sign-in stays, also one of the same planner.
    await this.#renew(renewed)
  }

  /** A renewal can replace the credentials, never the identity of the sign-in. */
  async #renew(renewed: PlannerSession) {
    const { sessions } = this.deps
    if (!this.#isStillUsed() || renewed.signInId !== this.#used?.signInId)
      return
    if (sessions.verify) await sessions.verify(renewed.signInId)
    if (this.#isStillUsed()) sessions.save(renewed)
  }

  /** The phone still holds the sign-in that the last request used. */
  #isStillUsed(): boolean {
    const now = this.deps.sessions.load()
    return now !== null && now.signInId === this.#used?.signInId
  }

  /** The server refused a sign-in. Only that one goes, and not a newer one. */
  async #refuseSignIn(
    kind: 'sign-in-needed' | 'not-a-planner',
  ): Promise<PublishResult> {
    const { sessions } = this.deps
    if (this.#isStillUsed()) {
      if (sessions.change) {
        try {
          await sessions.change(null)
        } catch (error) {
          return {
            kind: 'waiting',
            reason:
              error instanceof ShareStoreError ? error.reason : 'unavailable',
          }
        }
      } else sessions.save(null)
    }
    return this.deps.sessions.load()
      ? { kind: 'waiting', reason: 'unavailable' }
      : { kind }
  }

  /** Only the planner who tapped sends the work. */
  #session({ planner }: PlannedShare): PlannerSession {
    const session = this.deps.sessions.load()
    if (!session) throw new WorkEnds({ kind: 'sign-in-needed' })
    if (planner && planner.id !== session.plannerId) {
      throw new WorkEnds({ kind: 'other-planner', email: planner.email })
    }
    return session
  }

  /**
   * Takes over what the server holds. Returns a result when this ends the work: the
   * link is stopped, or another phone published and the planner must choose.
   */
  async #learn(shareId: string): Promise<PublishResult | null> {
    const server = await this.deps.store.get(shareId)
    if (!server) return null
    if (server.state === 'stopped') return this.#linkIsClosed()
    const mark = markOf(server.body)
    return this.#step<PublishResult | null>((share) => {
      const { version, serverMark, sent } = share
      const isOld = server.version < version
      const isKnown = server.version === version && serverMark === mark
      // A late answer never sets the phone back.
      if (isOld || isKnown) return { result: null }
      const change = onServer(share, server.version, mark)
      return sent.some((each) => each.mark === mark)
        ? { result: null, change }
        : {
            result: { kind: 'newer' },
            change: { ...change, queued: null, pending: null },
          }
    })
  }

  /**
   * Closes a link that never had a version on the server, for a planner who did not
   * make it. The stopped document takes version 1, so the bytes of the first person
   * can never arrive. Returns null after that, or the reason why the link stays.
   */
  async closeUnused(planner: PlannerSession): Promise<PublishResult | null> {
    try {
      const { store, sealing } = this.deps
      const share = await this.#read()
      const shareId = await sealing.shareId(share.linkSecret)
      const isClosed = async (): Promise<boolean | null> => {
        const head = await store.check(shareId)
        return head && head.state === 'stopped'
      }
      const before = await isClosed()
      if (before === null) {
        try {
          await this.#putClosed(shareId, planner)
        } catch (error) {
          if (!isRefusal(error)) throw error
          const now = await isClosed()
          if (now === null) throw new ShareStoreError('not-a-planner')
          if (!now) return this.#belongsToFirst(shareId)
        }
      } else if (!before) return await this.#belongsToFirst(shareId)
      return null
    } catch (error) {
      return this.#explain(error)
    }
  }

  async #putClosed(shareId: string, planner: PlannerSession): Promise<void> {
    this.#used = planner
    const { sessions } = this.deps
    if (sessions.verify) await sessions.verify(planner.signInId)
    const closed = { version: 1, state: 'stopped' } as const
    const renewed = await this.deps.store.put(planner, shareId, closed, {
      signal: this.signal,
      leave: (send) =>
        this.#step(async () => {
          if (sessions.verify) await sessions.verify(planner.signInId)
          if (!this.#isStillUsed()) throw REPLACED
          send()
          return { result: undefined }
        }),
    })
    await this.#renew(renewed)
  }

  /** The first publish did arrive, so the link is in use. */
  async #belongsToFirst(shareId: string): Promise<PublishResult> {
    await this.#learn(shareId)
    const { planner } = await this.#read()
    return { kind: 'other-planner', email: planner?.email ?? '' }
  }

  /** A stop replaces each version, also one from another phone. */
  async #stop(share: PlannedShare): Promise<PublishResult | null> {
    if (share.stop === 'done') return { kind: 'stopped' }
    const { store, sealing } = this.deps
    const shareId = await sealing.shareId(share.linkSecret)
    const head = await store.check(shareId)
    if (head?.state === 'stopped') return this.#stopIsDone()
    // No bytes ever left, so nothing can arrive later.
    if (!head && share.version === 0 && share.sent.length === 0) {
      return this.#stopIsDone()
    }
    const before = head?.version ?? 0
    try {
      await this.#put(
        shareId,
        { version: before + 1, state: 'stopped' },
        ({ stop }) => {
          if (stop !== 'waiting') throw REPLACED
          return {}
        },
      )
    } catch (error) {
      if (!isRefusal(error)) throw error
      const now = await store.check(shareId)
      if (now?.state === 'stopped') return this.#stopIsDone()
      // Late bytes arrived first. The next try stops them too.
      if ((now?.version ?? 0) !== before) return null
      throw new ShareStoreError('not-a-planner')
    }
    return this.#stopIsDone()
  }

  /**
   * The server says that the link is stopped, and this work did not stop it.
   *
   * The screen shows a link only after its first version. So nobody ever got a link
   * without one, and the trip can have a new link. This happens when the phone did not
   * see the end of `closeUnused`. A tap that waits goes out with the new link.
   */
  #linkIsClosed(): Promise<PublishResult> {
    return this.#step<PublishResult>(async (share, hasTrip) => {
      if (share.version > 0 || share.stop || !(await hasTrip())) {
        return stopped(await hasTrip())
      }
      const { queued, planner, checkedLines } = share
      this.gaveNewLink = true
      return {
        result: { kind: 'replaced' },
        change: {
          linkSecret: createLinkSecret(),
          ticket: share.ticket + 1,
          serverMark: null,
          sent: [],
          pending: null,
          planner: queued && planner,
          checkedLines: queued ? checkedLines : [],
        },
      }
    })
  }

  /** The row of a deleted trip has done its work now. */
  #stopIsDone(): Promise<PublishResult> {
    return this.#step(async (_, hasTrip) => stopped(await hasTrip()))
  }

  #explain(error: unknown): PublishResult | Promise<PublishResult> {
    if (error instanceof WorkEnds) return error.result
    if (!(error instanceof ShareStoreError && error.reason === 'cancelled')) {
      recordFault('fault:share')
    }
    if (!(error instanceof ShareStoreError)) throw error
    switch (error.reason) {
      case 'cancelled':
        return { kind: 'replaced' }
      case 'too-large':
        return { kind: 'too-large' }
      case 'sign-in-needed':
      case 'not-a-planner':
        return this.#refuseSignIn(error.reason)
      default:
        return { kind: 'waiting', reason: error.reason }
    }
  }
}

interface StepOfWork<T> {
  readonly result: T
  readonly change?: Partial<PlannedShare>
  readonly remove?: boolean
}

const stopped = (hasTrip: boolean): StepOfWork<PublishResult> => ({
  result: { kind: 'stopped' },
  ...(hasTrip
    ? { change: { stop: 'done', queued: null, pending: null } }
    : { remove: true }),
})

const isRefusal = (error: unknown): boolean =>
  error instanceof ShareStoreError && error.reason === 'refused'

/** The version only goes up. Older bytes that did not arrive can never arrive now. */
function onServer(
  { version: known, serverMark, sent }: PlannedShare,
  version: number,
  mark: string,
): Partial<PlannedShare> {
  if (version < known) return {}
  const current = version === known ? (serverMark ?? mark) : mark
  return {
    version,
    serverMark: current,
    sent: sent.filter(
      (each) => each.version > version || each.mark === current,
    ),
  }
}
