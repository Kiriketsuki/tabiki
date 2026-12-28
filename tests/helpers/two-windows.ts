import { AsyncLocalStorage } from 'node:async_hooks'
import type { FullTrip } from '@/domains/trip/models/persisted'
import {
  isFromOther,
  isUnsure,
  type PlannedShare,
} from '@/domains/sharing/models/planned-share'
import type {
  ShareTable,
  TripReader,
} from '@/domains/sharing/repositories/ShareRepository'
import {
  NOTHING_EXTRA,
  PublishService,
  type PublishResult,
} from '@/domains/sharing/services/publish-service'
import {
  ActsClosedError,
  gateInMemory,
} from '@/domains/sharing/services/act-gate'
import type { ShareSwitches } from '@/domains/sharing/services/shared-copy'
import { markOf, type Sealing } from '@/domains/sharing/services/sealing'
import {
  ShareStoreError,
  type PlannerSession,
  type PutGuard,
  type Share,
  type ShareStore,
} from '@/domains/sharing/services/share-store'
import { ShareServer } from './share-server'

// Two windows of one phone, one server and one planner who does random things. Each
// wait of the app stops at `pause`, and the seed picks which wait goes on next.

export const TRIP = 'trip'
/** Each text may leave only when its switch was on at the tap. */
export const SECRETS: Readonly<
  Record<Exclude<keyof ShareSwitches, 'plannerName'>, string>
> = {
  bookingCodes: 'EXAMPLE1',
  costs: '4321',
  notes: 'A note for us only',
}
const SWITCHES = Object.keys(SECRETS) as (keyof typeof SECRETS)[]
const MAX_ACTS = 12
/** After a stop, the planner often wants a new link and goes on with it. */
const GOES_ON = { chance: 0.8, acts: 4 }
/** How often the next act comes before the next wait ends. */
const PACES = [0, 0.02, 0.05, 0.1, 0.3]
const SLOW = { chance: 0.1, most: 15 }
/** Bytes can take a long way, and the phone does not know if they arrive. */
const SLOW_BYTES = { chance: 0.4, most: 80 }
/** With these answers, an act changes nothing. */
const REFUSALS = [
  'other-planner',
  'other-sign-in',
  'sign-in-needed',
  'replaced',
]

const ACTS = [
  ...['publish', 'publish', 'publish', 'publish'],
  ...['publish', 'publish', 'publish', 'publish', 'switch', 'switch'],
  ...['edit', 'edit', 'stop', 'keep', 'sign-out', 'sign-in', 'sign-in'],
  'new-link',
  ...['delete', 'direct-delete', 'delete-all'],
  ...['reload', 'retry', 'come-back', 'come-back', 'other-phone'],
] as const
type ActName = (typeof ACTS)[number]
/** After these acts, a sequence often has nothing more to send. */
const ENDS: readonly ActName[] = [
  'stop',
  'delete',
  'direct-delete',
  'delete-all',
  'sign-out',
]

/** What the planner chose with one act, written down by the test and not by the app. */
interface Act {
  readonly name: ActName
  readonly shown: ShareSwitches
  /** The planner on the screen of the tap. */
  readonly planner?: string
  /** The trip and the link at the moment of the act. */
  edit?: number
  linkSecret?: string
  /** The app asked a question and did not take the tap. */
  isHeld?: boolean
}

export interface TripTable {
  readonly table: ShareTable
  read(): Promise<FullTrip | null>
  /** Saves the trip again when it is gone. */
  edit(edit: number): Promise<void>
  /** Deletes the trip with no word to the sharing. */
  removeTrip(): Promise<void>
  /** Deletes the trips and the shares. */
  erase(): Promise<void>
}

/** A seeded random number from 0 up to 1. */
function randomFrom(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

const flush = () => new Promise<void>((resolve) => setImmediate(resolve))

let signIns = 0
/** Two sign-ins of one planner can get the same token, as on the Auth emulator. */
const plannerOf = (id: string): PlannerSession => {
  signIns += 1
  return {
    plannerId: id,
    email: `${id}@example.com`,
    refreshToken: id,
    signInId: `${id}-${signIns}`,
  }
}

/** Locks nothing, so that the server of the test can read each copy. */
function plainSealing(): Sealing {
  // The digits must not look like a cost.
  let nonce = 0
  return {
    shareId: (secret) => Promise.resolve(`id-${secret}`),
    digest: (files) => Promise.resolve(JSON.stringify([...files])),
    lock(_secret, files) {
      nonce += 1
      const start = String(nonce).padStart(13, '0')
      const text = start + JSON.stringify([...files])
      return Promise.resolve(new TextEncoder().encode(text))
    },
  }
}

const textOf = (share: Share): string =>
  share.state === 'live' ? new TextDecoder().decode(share.body) : ''
const editOf = (text: string): number =>
  Number(/name: Edit (\d+)/.exec(text)?.[1] ?? Number.NaN)

/** The copy holds exactly the parts that the switches allow. */
const fits = (text: string, switches: ShareSwitches): boolean =>
  SWITCHES.every((key) => text.includes(SECRETS[key]) === switches[key])

interface Window {
  readonly name: string
  /** A reload ends each wait of the old page. */
  life: number
  /** The switches and the planner as this screen shows them. */
  shown: ShareSwitches
  planner: string | undefined
  service: PublishService
}

interface Wait {
  readonly what: string
  readonly go: () => void
  readonly isAlive: () => boolean
  /** The seed must pick a slow wait more than once. */
  turns: number
}

export class Sequence {
  readonly steps: string[] = []
  readonly server = new ShareServer()
  readonly #random: () => number
  readonly #waits: Wait[] = []
  readonly #current = new AsyncLocalStorage<Act>()
  readonly #sealing = plainSealing()
  readonly #windows: Window[]
  /** Each link that ever had bytes on their way. */
  readonly #used = new Set<string>()
  /** How many sends of a live trip did not arrive yet. */
  readonly #underway = new Map<string, number>()
  /** The app said that these links are stopped. */
  readonly #stopped = new Set<string>()
  /** The person deleted all trips, and knew that these links stay open. */
  readonly #leftOpen = new Set<string>()
  /** The planner already thought about a new link for these. */
  readonly #offered = new Set<string>()
  readonly #gate = gateInMemory()
  /** The server refused these sign-ins. */
  readonly #refused = new Set<string>()
  #session: PlannerSession | null = plannerOf('anna')
  #lastAct: Act | null = null
  #edit = 1
  /** In some sequences, the server does not know the second planner. */
  readonly #refusesBen: boolean
  #broken: string | null = null
  #isCalm = false

  constructor(
    readonly seed: number,
    private readonly phone: TripTable,
  ) {
    this.#random = randomFrom(seed)
    this.#refusesBen = this.#random() < 0.3
    this.#windows = ['A', 'B'].map((name) => {
      const window = { name, life: 0, shown: NOTHING_EXTRA } as Window
      window.planner = this.#session?.plannerId
      window.service = this.#open(window)
      return window
    })
  }

  /** Returns null, or the first rule that broke. */
  async run(): Promise<string | null> {
    await this.phone.edit(this.#edit)
    // Some acts come after a quiet moment, and some come close together.
    let pace = 0
    const isLong = this.#random() < 0.6
    let left = 4 + Math.floor(this.#random() * (MAX_ACTS - 3))
    while (!this.#broken && (left > 0 || this.#waits.length > 0)) {
      if (await this.#wantsNewLink()) {
        left += GOES_ON.acts
        await this.#act('new-link', this.#pick(this.#windows))
      } else if (
        left > 0 &&
        (this.#waits.length === 0 || this.#random() < pace)
      ) {
        left -= 1
        pace = this.#pick(PACES)
        const acts =
          isLong && left > 2
            ? ACTS.filter((name) => !ENDS.includes(name))
            : ACTS
        await this.#act(this.#pick(acts), this.#pick(this.#windows))
      } else {
        this.#goOn()
      }
      await flush()
      await this.#checkClaims()
    }
    if (!this.#broken) await this.#checkEnd()
    return this.#broken
  }

  // ---- The planner ----------------------------------------------------------

  /** Asks once for each link that is stopped. */
  async #wantsNewLink(): Promise<boolean> {
    const share = await this.phone.table.find(TRIP)
    if (share?.stop !== 'done' || this.#offered.has(share.linkSecret)) {
      return false
    }
    this.#offered.add(share.linkSecret)
    return this.#random() < GOES_ON.chance
  }

  async #act(name: ActName, window: Window): Promise<void> {
    const { service } = window
    this.steps.push(`${window.name}: ${name}`)
    const { planner } = window
    const act: Act = { name, shown: window.shown, planner }
    const start = (work: () => Promise<unknown>) => {
      this.#current
        .run(act, work)
        .then((result) => this.#hear(act, result as PublishResult))
        .catch((error: Error) => {
          // A publish of a deleted trip, or an act while the app deletes all trips.
          const isFine =
            error instanceof ActsClosedError || /not found/.test(error.message)
          if (!isFine) this.#fail(String(error.stack))
        })
    }
    switch (name) {
      case 'publish': {
        const replace = this.#random() < 0.5
        const options = { switches: window.shown, planner, replace }
        // With nobody signed in, the screen has no button.
        if (!planner) return
        return start(() => service.publish(TRIP, options))
      }
      case 'switch': {
        const key = this.#pick(SWITCHES)
        const next = { ...window.shown, [key]: !window.shown[key] }
        window.shown = next
        return start(() => service.saveSwitches(TRIP, next))
      }
      case 'stop':
        return start(() => service.stop(TRIP, planner))
      case 'new-link':
        // A screen that is out of date can still show the button.
        return start(() => service.newLink(TRIP))
      case 'keep':
        return start(() => service.dropWaiting(TRIP, planner))
      case 'delete':
        await this.phone.removeTrip()
        this.#current.run(act, () => this.#commit(null))
        return start(() => service.endLinkOf(TRIP))
      case 'sign-out':
        return start(() => service.signOut(planner))
      case 'direct-delete':
        // The first transaction of the act counts it.
        await this.phone.removeTrip()
        return this.#current.run(act, () => this.#commit(null))
      case 'delete-all':
        return start(() => this.#deleteAll(window))
      case 'sign-in':
        this.#session = plannerOf(this.#random() < 0.8 ? 'anna' : 'ben')
        window.planner = this.#session.plannerId
        this.steps.push(`   as ${this.#session.plannerId}`)
        return start(() => service.resumeAll())
      case 'retry':
        return start(() => service.resumeAll())
      case 'come-back':
        await this.#read(window)
        return start(() => service.look(TRIP))
      case 'edit':
        this.#edit += 1
        return this.phone.edit(this.#edit)
      case 'reload':
        window.life += 1
        window.service = this.#open(window)
        await this.#read(window)
        this.#current.run(act, () => void window.service.resumeAll())
        return
      case 'other-phone':
        return this.#otherPhone()
    }
  }

  /** The screen shows what the phone holds now. */
  async #read(window: Window): Promise<void> {
    const share = await this.phone.table.find(TRIP)
    window.shown = share?.switches ?? NOTHING_EXTRA
    window.planner = this.#session?.plannerId
  }

  #deleteAll(window: Window): Promise<boolean> {
    const { life } = window
    const isAlive = () => window.life === life
    let isWarned = false
    return window.service.deleteAll(
      () => {
        isWarned = true
        return this.#random() < 0.5
      },
      async () => {
        // The browser needs time for it, and the other window goes on meanwhile.
        await this.#pause('delete the database', isAlive, SLOW_BYTES)
        for (const secret of this.#used) {
          if (this.#isClosed(secret) || this.#leftOpen.has(secret)) continue
          if (isWarned) this.#leftOpen.add(secret)
          else this.#fail('the delete of all trips leaves an open link')
        }
        await this.phone.erase()
        this.steps.push('   all trips are gone')
      },
    )
  }

  /** Nothing opens this link, and no bytes on their way can change that. */
  #isClosed(secret: string): boolean {
    const id = `id-${secret}`
    const isUnderway = (this.#underway.get(id) ?? 0) > 0
    const state = this.server.shares.get(id)?.state
    return state === 'stopped' || (!state && !isUnderway)
  }

  #otherPhone(): void {
    for (const [id, { version, state }] of this.server.shares) {
      if (state === 'stopped') continue
      const body = new TextEncoder().encode(`other phone ${version}`)
      this.server.accept(id, { version: version + 1, state: 'live', body })
    }
  }

  // ---- The app --------------------------------------------------------------

  #open(window: Window): PublishService {
    const pause = this.#pauseOf(window)
    return new PublishService({
      shares: this.#watch(window),
      store: this.#network(window),
      sessions: {
        load: () => this.#session,
        save: (session) => this.#saveSession(session),
      },
      gate: this.#gate,
      sealing: {
        ...this.#sealing,
        lock: async (...copy) => {
          const body = await this.#sealing.lock(...copy)
          await pause('lock the copy')
          return body
        },
      },
      now: () => new Date(0),
    })
  }

  /** Work can end only its own sign-in, and never bring an older one back. */
  #saveSession(next: PlannerSession | null): void {
    const now = this.#session
    if (!next) {
      const isSignOut = this.#current.getStore()?.name === 'sign-out'
      const isRefused = now !== null && this.#refused.has(now.signInId)
      if (!isSignOut && !isRefused) this.#fail('a good sign-in disappears')
    } else if (next.signInId !== now?.signInId) {
      this.#fail('an older sign-in comes back')
    }
    this.#session = next
  }

  /** The table of the phone, with a wait before and after each transaction. */
  #watch(window: Window): ShareTable {
    const { table } = this.phone
    const pause = this.#pauseOf(window)
    const slowly = async <T>(what: string, work: () => Promise<T>) => {
      await pause(what)
      const result = await work()
      await pause(`${what} done`)
      return result
    }
    return {
      find: (id) => slowly('find', () => table.find(id)),
      findAll: () => slowly('find all', () => table.findAll()),
      findOrphans: () => slowly('orphans', () => table.findOrphans()),
      withdrawAll: () =>
        slowly('withdraw', async () => {
          await table.withdrawAll()
          this.#commit(null)
        }),
      transact: (id, decide) =>
        slowly('transaction', () =>
          table.transact(id, async (share, trip) => {
            const step = await decide(share, trip)
            this.#checkRow(share, step.save ?? null)
            const { kind } = (step.result ?? {}) as { kind?: string }
            // The app refused this act, so nothing changed.
            const isNewLink = this.#current.getStore()?.name === 'new-link'
            if (isNewLink && step.save) this.steps.push('   a new link')
            const isRefused = isNewLink && !step.save
            if (!isRefused && !REFUSALS.includes(kind ?? '')) {
              const isHeld = kind === 'newer' || kind === 'check-lines'
              this.#commit(step.save ?? share, isHeld)
            }
            const isDone = step.save?.stop === 'done' || step.remove
            if (share && isDone) this.#stopped.add(share.linkSecret)
            return step
          }),
        ),
    }
  }

  /** The first transaction of an act is the moment when it counts. */
  #commit(share: PlannedShare | null, isHeld = false): void {
    const act = this.#current.getStore()
    const isAct =
      act !== undefined &&
      [
        ...['publish', 'switch', 'stop', 'keep', 'sign-out', 'new-link'],
        ...['delete', 'direct-delete', 'delete-all'],
      ].includes(act.name)
    if (!isAct || act.edit !== undefined) return
    act.edit = this.#edit
    act.linkSecret = share?.linkSecret
    act.isHeld = isHeld
    this.#lastAct = act
    this.steps.push(`   ${act.name} counts`)
  }

  #network(window: Window): ShareStore {
    const pause = this.#pauseOf(window)
    const isLost = () => !this.#isCalm && this.#random() < 0.15
    const read = async <T>(what: string, answer: () => T): Promise<T> => {
      await pause(what)
      if (isLost()) throw new ShareStoreError('offline')
      const result = answer()
      await pause(`${what} answer`)
      return result
    }
    return {
      signIn: (email) => Promise.resolve(plannerOf(email)),
      get: (id) => read('get', () => this.server.shares.get(id) ?? null),
      check: (id) => read('check', () => this.server.shares.get(id) ?? null),
      put: async (session, id, share, { leave }: PutGuard = {}) => {
        await pause('sign-in renewal')
        if (isLost()) throw new ShareStoreError('offline')
        if (!this.#isCalm && this.#random() < 0.05) {
          this.#refused.add(session.signInId)
          this.steps.push(`   the server refuses ${session.signInId}`)
          throw new ShareStoreError('sign-in-needed')
        }
        let arrival: Promise<boolean> = Promise.resolve(false)
        await leave!(() => {
          this.#checkLeaving(session, id, share)
          arrival = this.#travel(session, id, share)
        })
        // The phone can give up while the bytes are still on their way.
        if (isLost()) throw new ShareStoreError('unconfirmed')
        const isAccepted = await arrival
        await pause('put answer')
        if (isLost()) throw new ShareStoreError('unconfirmed')
        if (!isAccepted) {
          this.#refused.add(session.signInId)
          throw new ShareStoreError('refused')
        }
        return session
      },
    }
  }

  /** The bytes left the phone, so a reload does not stop them. */
  async #travel(
    { plannerId }: PlannerSession,
    id: string,
    share: Share,
  ): Promise<boolean> {
    const isLost = !this.#isCalm && this.#random() < 0.1
    const count = (change: number) => {
      if (share.state === 'stopped') return
      this.#underway.set(id, (this.#underway.get(id) ?? 0) + change)
    }
    count(1)
    await this.#pause('bytes on their way', () => true, SLOW_BYTES)
    count(-1)
    if (isLost) return false
    const isStranger = plannerId === 'ben' && this.#refusesBen
    const isAccepted = !isStranger && this.server.accept(id, share, plannerId)
    this.steps.push(
      `   server ${isAccepted ? 'takes' : 'refuses'} ${share.state} ${share.version}`,
    )
    if (isAccepted && share.state === 'live' && this.#isStopped(id)) {
      this.#fail('rule 3: a stopped link opens again')
    }
    return isAccepted
  }

  // ---- The rules ------------------------------------------------------------

  /** Rules 1 and 2, at the moment when bytes leave the phone. */
  #checkLeaving(session: PlannerSession, id: string, share: Share): void {
    const secret = id.slice('id-'.length)
    this.#used.add(secret)
    this.steps.push(`   ${share.state} ${share.version} leaves`)
    if (session.plannerId !== this.#session?.plannerId) {
      this.#fail('rule 2: another planner is signed in')
    }
    // A stop takes the trip away from the group, so it is always safe.
    if (share.state === 'stopped') return
    const act = this.#lastAct
    const isTap = act?.name === 'publish' && !act.isHeld
    if (!isTap || act.linkSecret !== secret) {
      return this.#fail(`rule 2: the last act was ${act?.name ?? 'nothing'}`)
    }
    if (act.planner !== session.plannerId) {
      this.#fail('rule 2: another planner tapped')
    }
    const text = textOf(share)
    if (editOf(text) !== act.edit || !fits(text, act.shown)) {
      this.#fail('rule 1: the bytes are not the copy of the last tap')
    }
  }

  #isStopped(id: string): boolean {
    return this.#stopped.has(id.slice('id-'.length))
  }

  #checkRow(before: PlannedShare | null, after: PlannedShare | null): void {
    if (!before || !after) return
    if (before.linkSecret !== after.linkSecret) {
      const { linkSecret } = before
      const old = this.server.shares.get(`id-${linkSecret}`)
      if (this.#used.has(linkSecret) && old?.state !== 'stopped') {
        this.#fail('a new link while the old one can still open')
      }
      this.#stopped.add(linkSecret)
      // A tap that waits goes out with the new link.
      const act = this.#lastAct
      if (after.queued && act?.linkSecret === linkSecret) {
        act.linkSecret = after.linkSecret
      }
      return
    }
    if (after.version < before.version) this.#fail('the version goes back')
    if (!before.stop && after.stop === 'done') {
      this.#fail('a stop that nobody asked for')
    }
    if (after.ticket < before.ticket) this.#fail('the ticket goes back')
    if (before.stop && !after.stop) this.#fail('a stop disappears')
  }

  /** "Stopped" must be true at once, and "published" must name what the group has. */
  #hear(act: Act, result?: PublishResult): void {
    this.steps.push(`   ${act.name} answers ${result?.kind ?? ''}`)
    if (act.name === 'stop' && result?.kind === 'stopped' && act.linkSecret) {
      this.#stopped.add(act.linkSecret)
      const server = this.server.shares.get(`id-${act.linkSecret}`)
      if (server?.state === 'live') this.#fail('rule 3: the link still opens')
    }
    const isTap = act.name === 'publish' && result?.kind === 'published'
    if (!isTap) return
    const isThere = this.server.writes.some((share) => {
      const text = textOf(share)
      return editOf(text) === act.edit && fits(text, act.shown)
    })
    if (!isThere) this.#fail('"published" for a copy that never arrived')
  }

  /** "Nothing to publish" is only allowed when the group has this trip. */
  async #checkClaims(): Promise<void> {
    const share = await this.phone.table.find(TRIP)
    if (!share || share.stop || share.version === 0) return
    if (isUnsure(share) || isFromOther(share)) return
    const server = this.server.shares.get(`id-${share.linkSecret}`)
    if (server?.state !== 'live') return
    // Another phone can publish at any time, and this phone learns it later.
    if (textOf(server).startsWith('other')) return
    if (markOf(server.body) !== share.serverMark) {
      this.#fail(
        'the phone is sure about a version that the server does not hold',
      )
    }
  }

  /** With a good signal and the right planner, all work ends as the last act says. */
  async #checkEnd(): Promise<void> {
    this.#isCalm = true
    const { table } = this.phone
    for (let round = 0; round < 4; round += 1) {
      const { planner } = (await table.find(TRIP)) ?? {}
      const isLocked = planner?.id === 'ben' && this.#refusesBen
      this.#session = plannerOf(isLocked ? 'anna' : (planner?.id ?? 'anna'))
      // The known planner must always get the trip free again.
      if (isLocked) void this.#windows[0].service.dropWaiting(TRIP)
      this.steps.push(`end: ${this.#session.plannerId} with a good signal`)
      for (const { service } of this.#windows) void service.resumeAll()
      do {
        await flush()
        this.#goOn()
        await flush()
      } while (this.#waits.length > 0 && !this.#broken)
    }
    if (this.#broken) return
    const share = await table.find(TRIP)
    if (share?.queued) this.#fail('a publish waits for ever')
    if (share?.stop === 'waiting') this.#fail('a stop waits for ever')
    const trip = await this.phone.read()
    if (share && !trip) this.#fail('a deleted trip keeps its link')
    for (const secret of this.#used) {
      const isOpen = this.server.shares.get(`id-${secret}`)?.state === 'live'
      if (this.#leftOpen.has(secret)) continue
      if (isOpen && (secret !== share?.linkSecret || share.stop)) {
        this.#fail('rule 3: an open link that the phone forgot')
      }
    }
    await this.#checkClaims()
  }

  #fail(rule: string): void {
    this.#broken ??= rule
  }

  // ---- The waits ------------------------------------------------------------

  #pauseOf(window: Window) {
    const { life } = window
    return (what: string) =>
      this.#pause(`${window.name} ${what}`, () => window.life === life)
  }

  #pause(
    what: string,
    isAlive: () => boolean,
    { chance, most } = SLOW,
  ): Promise<void> {
    const isSlow = this.#random() < chance
    const turns = isSlow ? 1 + Math.floor(this.#random() * most) : 1
    return new Promise((go) => this.#waits.push({ what, go, isAlive, turns }))
  }

  /** Lets one wait end. A wait of a closed page never ends. */
  #goOn(): void {
    const alive = this.#waits.filter(({ isAlive }) => isAlive())
    this.#waits.splice(0, this.#waits.length, ...alive)
    if (alive.length === 0) return
    const next = this.#pick(alive)
    next.turns -= 1
    if (next.turns > 0) return
    this.#waits.splice(this.#waits.indexOf(next), 1)
    this.steps.push(`   ${next.what}`)
    next.go()
  }

  #pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.#random() * items.length)]
  }
}

const withdrawn = (share: PlannedShare): PlannedShare => ({
  ...share,
  ticket: share.ticket + 1,
  queued: null,
  pending: null,
})

/** The trip and the shares in memory. It is fast enough for thousands of sequences. */
export function tableInMemory(makeTrip: (edit: number) => FullTrip): TripTable {
  let row: PlannedShare | null = null
  let trip: FullTrip | null = null
  const reader: TripReader = {
    exists: () => Promise.resolve(trip !== null),
    holdsTestPlan: () => Promise.resolve(false),
    read: () => Promise.resolve(trip),
  }
  return {
    read: reader.read,
    edit(edit) {
      trip = makeTrip(edit)
      return Promise.resolve()
    },
    removeTrip() {
      trip = null
      // The trigger of migration 9 does this in the database.
      row = row && withdrawn(row)
      return Promise.resolve()
    },
    erase() {
      trip = null
      row = null
      return Promise.resolve()
    },
    table: {
      find: () => Promise.resolve(row),
      findAll: () => Promise.resolve(row ? [row] : []),
      findOrphans: () => Promise.resolve(row && !trip ? [TRIP] : []),
      async transact(_tripId, decide) {
        const { result, save, remove } = await decide(row, reader)
        if (save) row = save
        if (remove) row = null
        return result
      },
      withdrawAll() {
        row = row && withdrawn(row)
        return Promise.resolve()
      },
    },
  }
}
