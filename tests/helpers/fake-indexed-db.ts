/**
 * A small model of IndexedDB with one object store, for tests without a browser.
 *
 * Transactions run one after the other, and each one commits completely or not
 * at all. The model keeps the state after every commit. Those are exactly the
 * states that a page can leave behind when it dies.
 *
 * Safari can also freeze a page and keep it. The page then gets no answer any more, and
 * a transaction without a commit() stays open and blocks all later ones.
 */

export interface Block {
  readonly path: string
  readonly offset: number
  readonly data: Uint8Array
}

export type Snapshot = ReadonlyMap<string, Block>

type Key = readonly [path: string, offset: number]

interface KeyRange {
  readonly lower: Key
  readonly upper: Key
}

interface FakeRequest {
  result?: Block
  onsuccess?: () => void
}

/** One page that uses the store. */
interface Page {
  isFrozen: boolean
}

/** Decides whether the commit of a transaction with these new blocks fails. */
export type FailCommit = (written: readonly Block[]) => boolean

const compareKeys = (a: Key, b: Key): number => {
  if (a[0] !== b[0]) return a[0] < b[0] ? -1 : 1
  return a[1] - b[1]
}

const keyOf = (block: Block): Key => [block.path, block.offset]

const isInRange = (range: KeyRange, block: Block): boolean =>
  compareKeys(keyOf(block), range.lower) >= 0 &&
  compareKeys(keyOf(block), range.upper) <= 0

// "+ 0" turns -0 into 0, because IndexedDB treats them as one key.
const idOf = ([path, offset]: Key): string => `${path}|${offset + 0}`

function firstInRange(
  blocks: ReadonlyMap<string, Block>,
  range: KeyRange,
): Block | undefined {
  // Most reads start at an exact key, and that key is then the first match.
  const exact = blocks.get(idOf(range.lower))
  if (exact) return exact

  let first: Block | undefined
  for (const block of blocks.values()) {
    if (!isInRange(range, block)) continue
    if (!first || compareKeys(keyOf(block), keyOf(first)) < 0) first = block
  }
  return first
}

export class FakeIndexedDb {
  commits: Snapshot[] = []
  failCommit: FailCommit = () => false
  /** The number of read requests. In Safari, each one takes several milliseconds. */
  reads = 0
  /** Gets the number of each transaction, before the store runs it. */
  onTransaction: (count: number) => void = () => undefined
  #transactions = 0
  #pages: Page[] = []
  #state: Snapshot
  #queue: Promise<void> = Promise.resolve()

  constructor(state: Snapshot = new Map()) {
    this.#state = state
  }

  get state(): Snapshot {
    return this.#state
  }

  /** Freezes each page that is open now. */
  freeze(): void {
    for (const page of this.#pages) page.isFrozen = true
  }

  /**
   * Opens a new page. The result replaces the IndexedDB globals of the current test
   * environment.
   */
  globals(): Record<string, unknown> {
    const page: Page = { isFrozen: false }
    this.#pages = [...this.#pages, page]
    const connection = {
      transaction: (_store: string, mode: IDBTransactionMode) =>
        this.#transaction(mode, page),
      close: () => undefined,
    }
    return {
      IDBKeyRange: {
        bound: (lower: Key, upper: Key): KeyRange => ({ lower, upper }),
      },
      indexedDB: {
        open: () => {
          const request: { result: unknown; onsuccess?: () => void } = {
            result: connection,
          }
          setImmediate(() => {
            if (!page.isFrozen) request.onsuccess?.()
          })
          return request
        },
      },
    }
  }

  #transaction(mode: IDBTransactionMode, page: Page) {
    this.#transactions += 1
    this.onTransaction(this.#transactions)
    let isCommitted = false
    const steps: Array<(draft: Map<string, Block>) => void> = []
    const written: Block[] = []
    const transaction = {
      error: null as Error | null,
      oncomplete: undefined as (() => void) | undefined,
      onabort: undefined as (() => void) | undefined,
      commit: () => {
        isCommitted = true
      },
      objectStore: () => ({
        get: (range: KeyRange): FakeRequest => {
          const request: FakeRequest = {}
          this.reads += 1
          steps.push((draft) => {
            request.result = firstInRange(draft, range)
            if (!page.isFrozen) request.onsuccess?.()
          })
          return request
        },
        put: (block: Block) => {
          written.push(block)
          steps.push((draft) => {
            draft.set(idOf(keyOf(block)), block)
          })
        },
        delete: (range: KeyRange) => {
          steps.push((draft) => {
            for (const [key, block] of draft) {
              if (isInRange(range, block)) draft.delete(key)
            }
          })
        },
      }),
    }

    const run = () => {
      const draft = new Map(this.#state)
      for (const step of steps) step(draft)
      if (mode === 'readwrite') {
        if (this.failCommit(written)) {
          transaction.error = new Error('QuotaExceededError')
          if (!page.isFrozen) transaction.onabort?.()
          return
        }
        this.#state = draft
        this.commits = [...this.commits, draft]
      }
      if (!page.isFrozen) transaction.oncomplete?.()
    }
    this.#queue = this.#queue.then(
      () =>
        new Promise((resolve) => {
          setImmediate(() => {
            // The browser waits for the page, and the page never answers.
            if (page.isFrozen && !isCommitted) return
            run()
            resolve()
          })
        }),
    )
    return transaction
  }
}
