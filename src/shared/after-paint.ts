/**
 * Runs a slow job after the browser shows the current state of the page.
 *
 * A frame callback runs before its own frame is painted, so a slow job in it
 * holds that frame back. The timer lets the paint go first.
 * The answer stops a job that did not start yet.
 */
export function afterPaint(job: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  let frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(() => {
      timer = setTimeout(job)
    })
  })
  return () => {
    cancelAnimationFrame(frame)
    clearTimeout(timer)
  }
}
