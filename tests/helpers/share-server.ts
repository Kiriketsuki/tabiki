import {
  ShareStoreError,
  type PlannerSession,
  type Share,
  type ShareHead,
  type ShareStore,
  type ShareStoreReason,
} from '@/domains/sharing/services/share-store'

/** A server in memory with the same answers as the Firestore rules. */
export class ShareServer {
  readonly shares = new Map<string, Share>()
  readonly writes: Share[] = []

  accept(id: string, share: Share): boolean {
    const old = this.shares.get(id)
    const isNext = share.version === (old?.version ?? 0) + 1
    if (!isNext || old?.state === 'stopped') return false
    this.shares.set(id, share)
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

  constructor(private readonly server: ShareServer) {}

  signIn(_email: string, _password: string): Promise<PlannerSession> {
    return this.#answer(() => ({
      plannerId: 'planner',
      refreshToken: 'refresh',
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
  ): Promise<PlannerSession> {
    return this.#answer(() => {
      if (!this.server.accept(shareId, share)) {
        throw new ShareStoreError('refused')
      }
      return session
    })
  }

  async #answer<T>(work: () => T): Promise<T> {
    await this.delay
    const fault = this.faults.shift() ?? (this.online ? null : 'no signal')
    if (fault === 'no signal') throw new ShareStoreError('offline')
    if (fault && fault !== 'lost answer') throw new ShareStoreError(fault)
    const result = work()
    if (fault === 'lost answer') throw new ShareStoreError('unconfirmed')
    return result
  }
}
