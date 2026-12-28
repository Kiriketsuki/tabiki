import { requestLock } from '@/shared/page-away'

/** Another window deletes all trips, so no new act can start. */
export class ActsClosedError extends Error {
  constructor() {
    super(
      'Tabiki deletes all trips in another window now. Wait until it is done.',
    )
    this.name = 'ActsClosedError'
  }
}

/** Keeps new acts out while one window deletes all trips. */
export interface ActGate {
  /** Runs one act. Throws `ActsClosedError` while the gate is closed. */
  enter<T>(act: () => Promise<T>): Promise<T>
  /** Waits for the acts that run, and lets no new one in until the work ends. */
  close<T>(work: () => Promise<T>): Promise<T>
}

const LOCK = 'tabiki-share-acts'

/** One lock for all windows. The browser opens it again when a window dies. */
const browserGate: ActGate = {
  async enter(act) {
    const options = { mode: 'shared', ifAvailable: true } as const
    return await requestLock(LOCK, options, async (lock) => {
      if (!lock) throw new ActsClosedError()
      return act()
    })
  },
  async close(work) {
    return await requestLock(LOCK, {}, work)
  },
}

/** For a browser with no locks between windows, and for the tests. */
export function gateInMemory(): ActGate {
  let isClosed = false
  const running = new Set<Promise<unknown>>()
  return {
    async enter(act) {
      if (isClosed) throw new ActsClosedError()
      const work = act()
      running.add(work)
      try {
        return await work
      } finally {
        running.delete(work)
      }
    },
    async close(work) {
      if (isClosed) throw new ActsClosedError()
      isClosed = true
      try {
        await Promise.allSettled(running)
        return await work()
      } finally {
        isClosed = false
      }
    },
  }
}

export const newActGate = (): ActGate =>
  globalThis.navigator?.locks ? browserGate : gateInMemory()
