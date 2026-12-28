// A browser can keep a page in memory when the person goes to another one. Nothing in
// that page runs any more, but the browser can still wait for its answer. In Safari,
// each later page of Tabiki then waited for ever. So a page that the browser keeps
// gives back all that other pages need, and it loads anew when the person comes back.

let isAway = false
const waiting = new AbortController()
const listeners = new Set<() => void>()

export const isPageAway = (): boolean => isAway

/**
 * For work that must not go on. The page lost its locks while it was away, and another
 * page can have changed the trips. An error would show for a moment before the reload.
 */
export const never = <T>(): Promise<T> => new Promise<T>(() => undefined)

/** Runs when the browser keeps the page. Returns the way to end that. */
export function onPageAway(run: () => void): () => void {
  listeners.add(run)
  return () => listeners.delete(run)
}

/** The browser gives no more time after this, so nothing here may wait. */
export function leavePage(): void {
  isAway = true
  waiting.abort()
  for (const run of listeners) run()
}

const LOST = Symbol('lost')

/**
 * Waits for the work or for the end of the page. Each call makes its own promise. One
 * common promise for all calls would keep every result in memory, such as a backup.
 */
async function untilDoneOrAway<T>(work: T | Promise<T>) {
  let stop: () => void = () => undefined
  const gone = new Promise<typeof LOST>((resolve) => {
    if (isAway) resolve(LOST)
    else stop = onPageAway(() => resolve(LOST))
  })
  try {
    return await Promise.race([work, gone])
  } finally {
    stop()
  }
}

/**
 * Holds a lock between the windows of the app, but never while the page is away. Use
 * it in place of `navigator.locks.request`.
 */
export async function requestLock<T>(
  name: string,
  options: LockOptions,
  work: (lock: Lock | null) => T | Promise<T>,
): Promise<T> {
  // The browser refuses a signal together with ifAvailable, which never waits.
  const signal = options.ifAvailable ? undefined : waiting.signal
  try {
    const result = await navigator.locks.request(
      name,
      signal ? { ...options, signal } : options,
      async (lock) => untilDoneOrAway(work(lock)),
    )
    return result === LOST ? never<T>() : (result as T)
  } catch (error) {
    if (isAway) return never<T>()
    throw error
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', ({ persisted }) => {
    if (persisted) leavePage()
  })
  window.addEventListener('pageshow', () => {
    if (isAway) location.reload()
  })
}
