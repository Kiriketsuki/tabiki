import type { FullTrip } from '@/domains/trip/models/persisted'
import type {
  ShareDecision,
  ShareTable,
} from '@/domains/sharing/repositories/ShareRepository'
import {
  isFromOther,
  isMaybeOpen,
  isOtherLink,
  isUnsure,
  isWaiting,
  lastPublished,
  type PlannedShare,
  type QueuedPublish,
} from '@/domains/sharing/models/planned-share'
import { parseFolder, serializeFolder, type Trip } from '@/lib/trkip-format'
import { NAME_FIELD } from '@/domains/sharing/planner-name'
import { findCodesToCheck } from './code-check'
import { newActGate, type ActGate } from './act-gate'
import type { PublishResult } from './publish-results'
import {
  PublishWork,
  ticketOf,
  type SessionStorage,
  type Ticket,
} from './publish-work'
import { webCryptoSealing, type Sealing } from './sealing'
import { createLinkSecret } from './share-lock'
import type { PlannerSession, ShareStore } from './share-store'
import { buildSharedCopy, type ShareSwitches } from './shared-copy'

export { SHARE_INFO_FILE, type SessionStorage } from './publish-work'
export type { PublishResult } from './publish-results'

export interface PublishOptions {
  /** The switches that the screen showed at the tap. They win over the saved ones. */
  readonly switches?: ShareSwitches
  /** The id of the planner that the screen showed. */
  readonly planner?: string
  /** The planner wants to replace the version of another phone. */
  readonly replace?: boolean
  /** The lines that look like a code, and that the planner accepted on the screen. */
  readonly seen?: readonly string[]
}

type ResultListener = (tripId: string, result: PublishResult) => void

/** A read or a stop already on its way can finish after the page leaves. */
async function whileHere<T>(
  work: T | Promise<T>,
  signal?: AbortSignal,
): Promise<T | undefined> {
  if (!signal) return work
  let cancel: () => void = () => undefined
  const left = new Promise<undefined>((resolve) => {
    cancel = () => resolve(undefined)
    if (signal.aborted) cancel()
    else signal.addEventListener('abort', cancel)
  })
  try {
    return await Promise.race([work, left])
  } finally {
    signal.removeEventListener('abort', cancel)
  }
}

export interface PublishDependencies {
  readonly shares: ShareTable
  readonly store: ShareStore
  readonly sessions: SessionStorage
  readonly now?: () => Date
  readonly sealing?: Sealing
  readonly gate?: ActGate
  /** Runs after the work for a trip ends, so that the other windows can read again. */
  readonly onWorkEnd?: (tripId: string) => void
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

/** Only for a link that is closed, or that never had a byte on its way. */
const withNewLink = ({
  tripId,
  ticket,
  switches,
}: PlannedShare): PlannedShare => ({ ...newShare(tripId), ticket, switches })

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
  readonly #gate: ActGate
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
    this.#gate = deps.gate ?? newActGate()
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

  /** Says if the publish that waits holds the trip exactly as it is now. */
  async isWaitingFor(trip: FullTrip, share: PlannedShare): Promise<boolean> {
    if (!share.queued) return false
    const { files } = makeCopy(trip, share.switches)
    const [now, waiting] = await Promise.all([
      this.#sealing.digest(files),
      this.#sealing.digest(new Map(share.queued.files)),
    ])
    return now === waiting
  }

  // ---- Acts of the planner --------------------------------------------------

  /** Publishes the trip as it is at this moment, with the switches on the screen. */
  async publish(
    tripId: string,
    { switches, planner, replace = false, seen = [] }: PublishOptions = {},
  ): Promise<PublishResult> {
    const shown = planner ?? this.#deps.sessions.load()?.plannerId
    if (!shown) return { kind: 'sign-in-needed' }
    const tap = await this.#act<Ticket | PublishResult>(
      tripId,
      async (row, trips) => {
        const share = row ?? newShare(tripId)
        if (share.stop) return { result: ticketOf(share) }
        // Another person can sign in before this transaction gets its turn.
        const session = this.#deps.sessions.load()
        const refusal = this.#refuseSignIn(shown) ?? this.#refusePlanner(share)
        if (!session || refusal) {
          return { result: refusal ?? { kind: 'sign-in-needed' } }
        }
        const next = {
          ...nextTicket(share),
          switches: switches ?? share.switches,
        }
        if (isFromOther(share) && !replace) {
          return { save: next, result: { kind: 'newer' } }
        }
        if (await trips.holdsTestPlan()) {
          return { save: next, result: { kind: 'test-day' } }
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
    await this.#act(tripId, (row) => {
      const share = row ?? newShare(tripId)
      // The name has a save of its own, so an old screen cannot bring one back.
      const { plannerName } = share.switches
      const save = {
        ...nextTicket(share),
        switches: { ...switches, plannerName },
      }
      return share.stop ? { result: null } : { save, result: null }
    })
    this.#cancelOlder(tripId, null)
  }

  /**
   * Saves only the name, onto the switches of the row. A publish that waits goes on
   * with the new name, or with none. The rest of its copy stays as it was at the tap,
   * because the planner did not look at later changes of the trip for the group.
   */
  async savePlannerName(tripId: string, name: string): Promise<void> {
    const ticket = await this.#act<Ticket | null>(
      tripId,
      async (row, trips) => {
        const share = row ?? newShare(tripId)
        if (share.stop) return { result: null }
        const switches = { ...share.switches, plannerName: name || undefined }
        const { queued } = share
        const trip = queued && (await trips.read())
        if (!queued || !trip) {
          return { save: { ...share, switches }, result: null }
        }
        // The filter for booking codes needs the trip.
        const shown = buildSharedCopy(trip, switches).trip[NAME_FIELD]
        const files = withPlannerName(queued.files, shown)
        const save = {
          ...nextTicket(share),
          switches,
          queued: files && { ...queued, files },
        }
        return { save, result: ticketOf(save) }
      },
    )
    if (ticket) this.#cancelOlder(tripId, ticket)
  }

  /** Ends the link for good. The stop waits until the server confirms it. */
  async stop(tripId: string, planner?: string): Promise<PublishResult> {
    const act = await this.#gate.enter(() => this.#startStop(tripId, planner))
    this.#cancelOlder(tripId, 'kind' in act ? null : act)
    return 'kind' in act ? act : this.#work(act)
  }

  #startStop(
    tripId: string,
    planner?: string,
    gone: PublishResult = { kind: 'stopped' },
  ): Promise<Ticket | PublishResult> {
    return this.#deps.shares.transact<Ticket | PublishResult>(tripId, (row) => {
      const other = this.#refuseSignIn(planner)
      if (other) return { result: other }
      if (!row) return { result: gone }
      const refusal = this.#refusePlanner(row)
      if (refusal?.kind === 'other-planner') return { result: refusal }
      const save = {
        ...nextTicket(row),
        stop: row.stop ?? 'waiting',
      } as const
      return { save, result: ticketOf(save) }
    })
  }

  /**
   * Gives a stopped trip a new link, which waits for a tap on publish. Before the server
   * confirms the stop, the old link is open, and a new one would hide that.
   */
  async newLink(tripId: string): Promise<void> {
    await this.#act(tripId, (row) =>
      row?.stop === 'done'
        ? { save: withNewLink(nextTicket(row)), result: null }
        : { result: null },
    )
  }

  /** The planner keeps the version of another phone, or drops work of another planner. */
  async dropWaiting(
    tripId: string,
    planner?: string,
  ): Promise<PublishResult | null> {
    const session = this.#deps.sessions.load()
    const act = await this.#act<Ticket | PublishResult | null>(
      tripId,
      (row) => {
        const refusal = this.#refuseSignIn(planner)
        if (!row || row.stop === 'done' || refusal) return { result: refusal }
        const isUnused =
          row.version === 0 && row.planner?.id !== session?.plannerId
        // A stop stays, but nobody else could ever end the stop of a refused person.
        if (row.stop && !isUnused) return { result: null }
        const next = nextTicket(row)
        // Nothing of the other planner ever left this phone, so the trip is free.
        if (!isMaybeOpen(row)) return { save: withNewLink(next), result: null }
        return { save: next, result: isUnused ? ticketOf(next) : null }
      },
    )
    this.#cancelOlder(tripId, null)
    if (!act || 'kind' in act) return act
    return session ? this.#replaceUnused(act, session) : null
  }

  /** The server refused the first planner, or never got the publish. */
  async #replaceUnused(
    ticket: Ticket,
    session: PlannerSession,
  ): Promise<PublishResult | null> {
    const { signal } = new AbortController()
    const work = new PublishWork(this.#workDeps(), ticket, signal)
    const problem = await work.closeUnused(session)
    if (problem) return problem
    return this.#act<PublishResult | null>(ticket.tripId, (row) =>
      row?.ticket === ticket.number && row.linkSecret === ticket.linkSecret
        ? { save: withNewLink(nextTicket(row)), result: null }
        : { result: { kind: 'replaced' } },
    )
  }

  /**
   * Stops the link of a trip that is gone. The database withdrew all that waited when
   * it deleted the trip. The row stays until the server confirms the stop.
   */
  async endLinkOf(tripId: string): Promise<void> {
    await this.#stopOrphans()
    await this.resume(tripId)
  }

  /**
   * Stops a link of a backup that has no trip here. Another window can restore the same
   * file, and a trip then uses the link. Its row is gone in that case, and it stays.
   */
  async endOtherLink(id: string): Promise<PublishResult> {
    const gone = { kind: 'replaced' } as const
    const act = await this.#gate.enter(() =>
      this.#startStop(id, undefined, gone),
    )
    return 'kind' in act ? act : this.#work(act)
  }

  /** The planner lets the link stay open. This phone forgets it. */
  async leaveOtherLink(id: string): Promise<void> {
    await this.#act(id, (row) => ({
      remove: row !== null && isOtherLink(id) && row.stop === null,
      result: null,
    }))
  }

  async signOut(planner?: string): Promise<PublishResult | null> {
    return this.#gate.enter(async () => {
      const refusal = this.#refuseSignIn(planner)
      if (refusal) return refusal
      const { sessions } = this.#deps
      if (sessions.change) await sessions.change(null)
      else sessions.save(null)
      await this.#withdrawAll()
      return null
    })
  }

  /**
   * Deletes all trips. First it withdraws all that waits and stops each link. Until the
   * end, no window can start a new act. `ask` gets the trips whose link stays open, or
   * null when nobody can read them. Returns false when the person keeps the trips
   * or leaves before the erase begins.
   * `erase` hears if there were links and all of them ended, because nothing opens them
   * again.
   */
  async deleteAll(
    ask: (open: readonly string[] | null) => boolean | Promise<boolean>,
    erase: (haveLinksEnded: boolean) => Promise<void>,
    signal?: AbortSignal,
  ): Promise<boolean> {
    return this.#gate.close(async () => {
      if (signal?.aborted) return false
      const links = await this.#stopAll(signal).catch((error: unknown) => {
        // The delete must also work for a damaged database.
        console.error('Tabiki could not stop the links before a delete', error)
        return null
      })
      if (signal?.aborted) return false
      const isClosed = links?.open.length === 0
      if (!isClosed && !(await whileHere(ask(links?.open ?? null), signal)))
        return false
      if (signal?.aborted) return false
      await erase(isClosed && links.hadLinks)
      return true
    })
  }

  async #stopAll(
    signal?: AbortSignal,
  ): Promise<{ open: readonly string[]; hadLinks: boolean } | null> {
    // Bytes that did not leave yet stay here from now on. All others are in the rows.
    await this.#withdrawAll()
    const open: string[] = []
    if (signal?.aborted) return null
    const all = await whileHere(this.#deps.shares.findAll(), signal)
    if (!all) return null
    const shares = all.filter(isMaybeOpen)
    for (const share of shares) {
      if (signal?.aborted) return null
      const act = await this.#startStop(share.tripId)
      // Finish the local change under the lock. A slow network reply can wait
      // outside it, as it does for a stop of a single link.
      const result =
        'kind' in act ? act : await whileHere(this.#work(act), signal)
      if (!result) return null
      if (result.kind !== 'stopped') open.push(share.tripId)
    }
    return { open, hadLinks: shares.length > 0 }
  }

  async #withdrawAll(): Promise<void> {
    await this.#deps.shares.withdrawAll()
    for (const tripId of this.#working.keys()) this.#cancelOlder(tripId, null)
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
    const isSignedIn = this.#deps.sessions.load() !== null
    for (const share of await this.#deps.shares.findAll()) {
      const { tripId } = share
      const result = isSignedIn ? await this.resume(tripId) : null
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

  /** One act is one transaction. */
  #act<T>(tripId: string, decide: ShareDecision<T>): Promise<T> {
    return this.#gate.enter(() => this.#deps.shares.transact<T>(tripId, decide))
  }

  /** A tap belongs to the planner on the screen. Another window can change the sign-in. */
  #refuseSignIn(shown: string | undefined): PublishResult | null {
    const session = this.#deps.sessions.load()
    return session && shown !== undefined && shown !== session.plannerId
      ? { kind: 'other-sign-in', email: session.email }
      : null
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
    const result = work.run().then(async (end) => {
      const next = work.gaveNewLink ? await this.resume(tripId) : null
      return next ?? end
    })
    const entry = { ticket, result, stop }
    this.#working.set(tripId, entry)
    const forget = () => {
      if (this.#working.get(tripId) === entry) this.#working.delete(tripId)
      this.#deps.onWorkEnd?.(tripId)
    }
    result.then(forget, forget)
    return result
  }

  #workDeps() {
    const { shares, store, sessions } = this.#deps
    return { shares, store, sessions, sealing: this.#sealing }
  }
}

/** Null when nobody can read the copy. Then it must not go out with an old name. */
function withPlannerName(
  files: QueuedPublish['files'],
  name: unknown,
): QueuedPublish['files'] | null {
  const { data } = parseFolder(new Map(files))
  if (!data) return null
  const others = Object.entries(data.trip).filter(([key]) => key !== NAME_FIELD)
  // The digest reads the text, so the name stands where `buildSharedCopy` puts it.
  const at = others.findIndex(([key]) => key === 'home_currency') + 1
  const trip = Object.fromEntries([
    ...others.slice(0, at),
    ...(name ? [[NAME_FIELD, name]] : []),
    ...others.slice(at),
  ]) as unknown as Trip
  return [...serializeFolder({ ...data, trip })]
}

/** The row can go only when no bytes of the link are out. */
function leaveNoOpenLink(share: PlannedShare | null) {
  if (!share) return {}
  return isMaybeOpen(share)
    ? { save: { ...nextTicket(share), stop: 'waiting' as const } }
    : { remove: true }
}
