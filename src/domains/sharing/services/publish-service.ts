import type { FullTrip } from '@/domains/trip/models/persisted'
import type { ShareTable } from '@/domains/sharing/repositories/ShareRepository'
import {
  isFromOther,
  isMaybeOpen,
  isUnsure,
  isWaiting,
  lastPublished,
  type PlannedShare,
} from '@/domains/sharing/models/planned-share'
import { serializeFolder } from '@/lib/trkip-format'
import { findCodesToCheck } from './code-check'
import type { PublishResult } from './publish-results'
import {
  PublishWork,
  ticketOf,
  type SessionStorage,
  type Ticket,
} from './publish-work'
import { webCryptoSealing, type Sealing } from './sealing'
import { createLinkSecret } from './share-lock'
import type { ShareStore } from './share-store'
import { buildSharedCopy, type ShareSwitches } from './shared-copy'

export { SHARE_INFO_FILE, type SessionStorage } from './publish-work'
export type { PublishResult } from './publish-results'

export interface PublishOptions {
  /** The switches that the screen showed at the tap. They win over the saved ones. */
  readonly switches?: ShareSwitches
  /** The planner wants to replace the version of another phone. */
  readonly replace?: boolean
  /** The lines that look like a code, and that the planner accepted on the screen. */
  readonly seen?: readonly string[]
}

type ResultListener = (tripId: string, result: PublishResult) => void

export interface PublishDependencies {
  readonly shares: ShareTable
  readonly store: ShareStore
  readonly sessions: SessionStorage
  readonly now?: () => Date
  readonly sealing?: Sealing
}

export const NOTHING_EXTRA: ShareSwitches = {
  bookingCodes: false,
  costs: false,
  notes: false,
}

const newShare = (tripId: string): PlannedShare => ({
  tripId,
  linkSecret: createLinkSecret(),
  ticket: 0,
  version: 0,
  serverMark: null,
  sent: [],
  switches: NOTHING_EXTRA,
  checkedLines: [],
  planner: null,
  queued: null,
  pending: null,
  stop: null,
})

/** The start of each act: the next ticket, and nothing waits any more. */
const nextTicket = (share: PlannedShare): PlannedShare => ({
  ...share,
  ticket: share.ticket + 1,
  queued: null,
  pending: null,
})

const makeCopy = (trip: FullTrip, switches: ShareSwitches) => {
  const folder = buildSharedCopy(trip, switches)
  return { files: serializeFolder(folder), lines: findCodesToCheck(folder) }
}

/**
 * Publishes trips. The group never gets more than the planner chose at the last tap,
 * in any window of the app.
 *
 * Each act of the planner is one transaction. It takes the next ticket of the row, and
 * a tap on publish also stores its copy of the trip there. `PublishWork` then does the
 * work for that ticket, and it ends as soon as the row holds a newer one.
 */
export class PublishService {
  readonly #deps: PublishDependencies
  readonly #sealing: Sealing
  readonly #now: () => Date
  /** The app and a tap can work on the same ticket. One of them is enough. */
  readonly #working = new Map<
    string,
    { ticket: Ticket; result: Promise<PublishResult>; stop: AbortController }
  >()
  readonly #listeners = new Set<ResultListener>()

  constructor(deps: PublishDependencies) {
    this.#deps = deps
    this.#sealing = deps.sealing ?? webCryptoSealing
    this.#now = deps.now ?? (() => new Date())
  }

  find(tripId: string): Promise<PlannedShare | null> {
    return this.#deps.shares.find(tripId)
  }

  /** Says if the trip differs from the last version that the server confirmed. */
  async hasChanges(trip: FullTrip, share: PlannedShare): Promise<boolean> {
    const last = lastPublished(share)
    if (!last || isUnsure(share)) return true
    const { files } = makeCopy(trip, share.switches)
    return (await this.#sealing.digest(files)) !== last.digest
  }

  // ---- Acts of the planner --------------------------------------------------

  /** Publishes the trip as it is at this moment, with the switches on the screen. */
  async publish(
    tripId: string,
    { switches, replace = false, seen = [] }: PublishOptions = {},
  ): Promise<PublishResult> {
    const session = this.#deps.sessions.load()
    if (!session) return { kind: 'sign-in-needed' }
    const tap = await this.#deps.shares.transact<Ticket | PublishResult>(
      tripId,
      async (row, trips) => {
        const share = row ?? newShare(tripId)
        if (share.stop) return { result: ticketOf(share) }
        // Another person can sign in before this transaction gets its turn.
        const isSame =
          this.#deps.sessions.load()?.plannerId === session.plannerId
        if (!isSame) return { result: { kind: 'replaced' } }
        const refusal = this.#refusePlanner(share)
        if (refusal) return { result: refusal }
        const next = {
          ...nextTicket(share),
          switches: switches ?? share.switches,
        }
        if (isFromOther(share) && !replace) {
          return { save: next, result: { kind: 'newer' } }
        }
        const trip = await trips.read()
        if (!trip) throw new Error(`Trip "${tripId}" not found`)
        const { files, lines } = makeCopy(trip, next.switches)
        const checkedLines = [...new Set([...share.checkedLines, ...seen])]
        const known = new Set(checkedLines)
        const unseen = lines.filter(({ text }) => !known.has(text))
        if (unseen.length > 0) {
          return { save: next, result: { kind: 'check-lines', lines: unseen } }
        }
        const save: PlannedShare = {
          ...next,
          checkedLines,
          planner: { id: session.plannerId, email: session.email },
          queued: { files: [...files], at: this.#now().toISOString() },
        }
        return { save, result: ticketOf(save) }
      },
    )
    this.#cancelOlder(tripId, 'kind' in tap ? null : tap)
    return 'kind' in tap ? tap : this.#work(tap)
  }

  /** The switches work from the next publish. What waits does not go out any more. */
  async saveSwitches(tripId: string, switches: ShareSwitches): Promise<void> {
    await this.#act(tripId, (share) =>
      share.stop ? null : { ...nextTicket(share), switches },
    )
  }

  /** Ends the link for good. The stop waits until the server confirms it. */
  async stop(tripId: string): Promise<PublishResult> {
    const act = await this.#deps.shares.transact<Ticket | PublishResult>(
      tripId,
      (row) => {
        if (!row) return { result: { kind: 'stopped' } }
        const refusal = this.#refusePlanner(row)
        if (refusal?.kind === 'other-planner') return { result: refusal }
        const save = {
          ...nextTicket(row),
          stop: row.stop ?? 'waiting',
        } as const
        return { save, result: ticketOf(save) }
      },
    )
    this.#cancelOlder(tripId, 'kind' in act ? null : act)
    return 'kind' in act ? act : this.#work(act)
  }

  /** The planner keeps the version of another phone, or drops work of another planner. */
  async dropWaiting(tripId: string): Promise<void> {
    await this.#act(tripId, (share) => {
      if (share.stop) return null
      const next = nextTicket(share)
      // Nothing of the other planner ever left this phone, so the trip is free again.
      return isMaybeOpen(share)
        ? next
        : { ...newShare(tripId), ticket: next.ticket, switches: next.switches }
    })
  }

  /** Deletes the trip. The row stays until the server confirms the stop. */
  async deleteTrip(tripId: string): Promise<void> {
    await this.#deps.shares.transact(tripId, (share) => ({
      ...leaveNoOpenLink(share),
      deleteTrip: true,
      result: undefined,
    }))
    this.#cancelOlder(tripId, null)
    await this.resume(tripId)
  }

  async signOut(): Promise<void> {
    this.#deps.sessions.save(null)
    await this.#deps.shares.withdrawAll()
    for (const tripId of this.#working.keys()) this.#cancelOlder(tripId, null)
  }

  /** Stops each link, before a wipe. Returns the trips whose link stays open. */
  async stopAll(): Promise<readonly string[]> {
    const open: string[] = []
    for (const share of await this.#deps.shares.findAll()) {
      if (!isMaybeOpen(share)) continue
      const { kind } = await this.stop(share.tripId)
      if (kind !== 'stopped') open.push(share.tripId)
    }
    return open
  }

  // ---- Work that the app does by itself --------------------------------------

  /** Tells the screen about work that the app did by itself. */
  onResult(listener: ResultListener): () => void {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  /** Sends what waits for one trip. Returns null when nothing waits. */
  async resume(tripId: string): Promise<PublishResult | null> {
    const share = await this.#deps.shares.find(tripId)
    if (!share || !isWaiting(share)) return null
    return this.#refusePlanner(share) ?? this.#work(ticketOf(share))
  }

  /** Sends what waits for each trip, for example when the signal comes back. */
  async resumeAll(): Promise<void> {
    await this.#stopOrphans()
    if (!this.#deps.sessions.load()) return
    for (const share of await this.#deps.shares.findAll()) {
      const { tripId } = share
      const result = await this.resume(tripId)
      if (result === null && isUnsure(share)) await this.look(tripId)
      if (result && result.kind !== 'replaced') {
        this.#listeners.forEach((listener) => listener(tripId, result))
      }
    }
  }

  /** Finds out if another phone published or stopped the link. It needs no sign-in. */
  async look(tripId: string): Promise<void> {
    const share = await this.#deps.shares.find(tripId)
    if (!share || !isMaybeOpen(share) || isWaiting(share)) return
    const { signal } = new AbortController()
    await new PublishWork(this.#workDeps(), ticketOf(share), signal).look()
  }

  /** An import or another tab can delete a trip without a word to this service. */
  async #stopOrphans(): Promise<void> {
    for (const tripId of await this.#deps.shares.findOrphans()) {
      await this.#deps.shares.transact(tripId, async (share, trip) =>
        share?.stop === 'waiting' || (await trip.exists())
          ? { result: undefined }
          : { ...leaveNoOpenLink(share), result: undefined },
      )
    }
  }

  async #act(
    tripId: string,
    change: (share: PlannedShare) => PlannedShare | null,
  ): Promise<void> {
    await this.#deps.shares.transact(tripId, (row) => {
      const save = change(row ?? newShare(tripId))
      return save ? { save, result: undefined } : { result: undefined }
    })
    this.#cancelOlder(tripId, null)
  }

  /** Returns null when the person who signed in can change this link. */
  #refusePlanner(share: PlannedShare): PublishResult | null {
    const session = this.#deps.sessions.load()
    if (!session) return { kind: 'sign-in-needed' }
    const { planner } = share
    const isFree = !isMaybeOpen(share) && !isWaiting(share)
    return !planner || planner.id === session.plannerId || isFree
      ? null
      : { kind: 'other-planner', email: planner.email }
  }

  /** Only saves transfer. Without it, the old work ends by itself at its next step. */
  #cancelOlder(tripId: string, current: Ticket | null): void {
    const work = this.#working.get(tripId)
    if (work && work.ticket.number !== current?.number) work.stop.abort()
  }

  #work(ticket: Ticket): Promise<PublishResult> {
    const { tripId, number } = ticket
    const running = this.#working.get(tripId)
    if (
      running?.ticket.number === number &&
      running.ticket.linkSecret === ticket.linkSecret
    ) {
      return running.result
    }
    const stop = new AbortController()
    const work = new PublishWork(this.#workDeps(), ticket, stop.signal)
    const session = this.#deps.sessions.load()
    const result = work.run().then((end) => {
      const now = this.#deps.sessions.load()
      // The server does not know this sign-in any more. Another one can be there.
      if (
        end.kind === 'sign-in-needed' &&
        now?.plannerId === session?.plannerId
      ) {
        this.#deps.sessions.save(null)
      }
      return end
    })
    const entry = { ticket, result, stop }
    this.#working.set(tripId, entry)
    const forget = () => {
      if (this.#working.get(tripId) === entry) this.#working.delete(tripId)
    }
    result.then(forget, forget)
    return result
  }

  #workDeps() {
    const { shares, store, sessions } = this.#deps
    return { shares, store, sessions, sealing: this.#sealing }
  }
}

/** The row can go only when no bytes of the link are out. */
function leaveNoOpenLink(share: PlannedShare | null) {
  if (!share) return {}
  return isMaybeOpen(share)
    ? { save: { ...nextTicket(share), stop: 'waiting' as const } }
    : { remove: true }
}
