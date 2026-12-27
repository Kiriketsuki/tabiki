import {
  ShareStoreError,
  type PlannerSession,
  type PutGuard,
  type Share,
  type ShareHead,
  type ShareStore,
  type ShareStoreReason,
} from '@/domains/sharing/services/share-store'

/** A server in memory with the same answers as the Firestore rules. */
export class ShareServer {
  readonly shares = new Map<string, Share>()
  readonly writes: Share[] = []
  /** The planner who made each share. The rules refuse each other planner. */
  readonly owners = new Map<string, string>()

  /** With no planner, the write comes from another phone of the same person. */
  accept(id: string, share: Share, planner = this.owners.get(id)): boolean {
    const old = this.shares.get(id)
    if (planner !== (this.owners.get(id) ?? planner)) return false
    const isNext = share.version === (old?.version ?? 0) + 1
    if (!isNext || old?.state === 'stopped') return false
    this.shares.set(id, share)
    if (planner) this.owners.set(id, planner)
    this.writes.push(share)
    return true
  }
}

type Fault = 'no signal' | 'lost answer' | ShareStoreReason

/** One phone with its own signal. */
export class FakeShareStore implements ShareStore {
  /** Each entry spoils one request. Null lets the request pass. */
  faults: (Fault | null)[] = []
  online = true
  /** A slow network holds each answer until this ends. */
  delay: Promise<void> = Promise.resolve()
  /** A write first waits for its token. The bytes are still on the phone then. */
  tokenDelay: Promise<void> = Promise.resolve()
  /** The server refuses the next renewal of the sign-in, after `tokenDelay`. */
  refusesToken = false
  /** The server has the bytes, and its answer takes this long. */
  answerDelay: Promise<void> = Promise.resolve()
  /** With true, the phone gives up while the bytes are still on their way. */
  givesUp = false
  /** Lets these bytes arrive. Each one returns false when the server refuses them. */
  readonly underway: (() => boolean)[] = []
  lastSignal: AbortSignal | undefined

  constructor(private readonly server: ShareServer) {}

  /** The part before the @ is the planner id. */
  signIn(email: string, _password: string): Promise<PlannerSession> {
    return this.#answer(() => ({
      plannerId: email.split('@')[0],
      email,
      refreshToken: 'refresh',
      signInId: crypto.randomUUID(),
    }))
  }

  check(shareId: string): Promise<ShareHead | null> {
    return this.#answer(() => {
      const share = this.server.shares.get(shareId)
      return share ? { version: share.version, state: share.state } : null
    })
  }

  get(shareId: string): Promise<Share | null> {
    return this.#answer(() => this.server.shares.get(shareId) ?? null)
  }

  put(
    session: PlannerSession,
    shareId: string,
    share: Share,
    { signal, leave }: PutGuard = {},
  ): Promise<PlannerSession> {
    this.lastSignal = signal
    return this.#answer(async () => {
      const isRefused = this.refusesToken
      this.refusesToken = false
      await this.tokenDelay
      if (isRefused) throw new ShareStoreError('sign-in-needed')
      let isAccepted = false
      const send = () => {
        if (signal?.aborted) throw new ShareStoreError('cancelled')
        const arrive = () =>
          this.server.accept(shareId, share, session.plannerId)
        if (this.givesUp) this.underway.push(arrive)
        else isAccepted = arrive()
      }
      if (leave) await leave(send)
      else send()
      if (this.givesUp) throw new ShareStoreError('unconfirmed')
      await this.answerDelay
      if (!isAccepted) throw new ShareStoreError('refused')
      return session
    })
  }

  /** How many requests began. */
  requests = 0

  async #answer<T>(work: () => T | Promise<T>): Promise<T> {
    this.requests += 1
    await this.delay
    const fault = this.faults.shift() ?? (this.online ? null : 'no signal')
    if (fault === 'no signal') throw new ShareStoreError('offline')
    if (fault && fault !== 'lost answer') throw new ShareStoreError(fault)
    const result = await work()
    if (fault === 'lost answer') throw new ShareStoreError('unconfirmed')
    return result
  }
}
