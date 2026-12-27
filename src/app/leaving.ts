// A page that goes away cancels its open requests, and Firefox reports each one as
// a failed file. Such a failure says nothing about the file. An answer to it, such
// as another load, would cancel the reload or the link that the person chose.

/** A link to another app or a download fires the event too, and the page stays. */
const GONE_AFTER_MS = 3_000

let leftAt = -Infinity
window.addEventListener('beforeunload', () => (leftAt = performance.now()))

const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Call this before the app reacts to a failed file. It answers at once in normal
 * use. While the page goes away, it answers only if the page stays after all.
 */
export async function untilPageStays(): Promise<void> {
  let left = leftAt + GONE_AFTER_MS - performance.now()
  while (left > 0) {
    await wait(left)
    left = leftAt + GONE_AFTER_MS - performance.now()
  }
}
