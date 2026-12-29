/** A complete Apple crash has a 309 header followed by its own JSON object. */
export function isIphoneCrash(
  report: string,
  app: string,
  pid: number,
): boolean {
  const end = report.indexOf('\n')
  if (end < 0) return false
  try {
    const header = JSON.parse(report.slice(0, end)) as {
      bug_type?: string
      bundleID?: string
    }
    if (header.bug_type !== '309') return false
    const crash = JSON.parse(report.slice(end)) as {
      pid?: number
      bundleInfo?: { CFBundleIdentifier?: string }
      threads?: unknown[]
    }
    return (
      crash.pid === pid &&
      (crash.bundleInfo?.CFBundleIdentifier ?? header.bundleID) === app &&
      Array.isArray(crash.threads) &&
      crash.threads.length > 0
    )
  } catch {
    // ReportCrash may still be writing.
    return false
  }
}

/** The chat knows only a numbered, non-secret fragment of the same length. */
export function testSignal(tap: number) {
  if (!Number.isInteger(tap) || tap < 1 || tap > 9)
    throw new Error('Unexpected tap')
  return (
    'tabiki-check://example.invalid/s#' +
    'harmless-simulator-marker_'.padEnd(42, 'x') +
    tap
  )
}

/** Check the two debug messages emitted by the sender and receiver for each tap. */
export class TapLog {
  readonly #markers = new Set<string>()
  lost = false
  reports = 0

  read(line: string) {
    const mark = /Tabiki link (before|after) ([1-9])\b/.exec(line)
    if (mark) this.#markers.add(mark[1] + mark[2])
    if (/ReportCrash\[/.test(line)) this.reports++
    if (
      /\b(?:dropped|lost)\s+(?:[1-9]\d*\s+)?(?:log )?(?:messages|events)\b|\b[1-9]\d* (?:messages|events) (?:dropped|lost)\b|message buffer overrun/i.test(
        line,
      )
    )
      this.lost = true
  }

  summary(taps: number): string {
    let seen = 0
    for (let n = 1; n <= taps; n++) {
      if (this.#markers.has('before' + n)) seen++
      if (this.#markers.has('after' + n)) seen++
    }
    const total = 2 * taps
    const count = `Debug markers in the saved iPhone log: ${seen} of ${total}.`
    if (total && seen === total && !this.lost) return count
    return '::warning::' + count + ' The simulator log is incomplete.'
  }
}

export function crashProof(app: boolean, control: boolean, candidate: boolean) {
  if (app) return 'checked'
  if (candidate) throw new Error('No matching crash report for the app.')
  // The control runs on the Mac. Its report says nothing about the simulator.
  return control ? 'host-only' : 'unavailable'
}
