// Each call names one place in the build. Vite finds the file and line there.
// The writer never takes an exception, a message, a stack or a file name.
export const faultNames = Object.freeze({
  database: 'Storage failed to open',
  frame: 'Page failed to open',
  page: 'Page file failed to load',
  import: 'Import failed to read a trip',
  merge: 'Import failed to save the changes',
  save: 'Save failed to write a change',
  map: 'Map failed to open',
  mapSave: 'Map failed to save',
  ticket: 'Ticket failed to open',
  ticketSave: 'Ticket failed to save',
  share: 'Share failed to send a trip',
  shareOpen: 'Share failed to open a trip',
  backup: 'Backup failed to save',
  restore: 'Backup failed to open',
})

type Code = keyof typeof faultNames
type Step = 'start' | 'save' | 'map'
interface Fault {
  code: Code
  when: number
  place: string
}
interface Log extends Record<Step, number[]> {
  faults: Fault[]
}

const KEY = 'tabiki:report'
const empty = (): Log => ({ faults: [], start: [], save: [], map: [] })
const MAX_FAULTS = 20
const MAX_TIMES = 3
let pending = empty()
let timer: ReturnType<typeof setTimeout> | undefined
let unavailable = false

function known(code: unknown): code is Code {
  return typeof code === 'string' && Object.hasOwn(faultNames, code)
}

function placeOf(code: Code): string {
  const place = document.head.querySelector<HTMLMetaElement>(
    `meta[name="tabiki-fault-${code}"]`,
  )?.content
  return place && /^[\w.-]+\.js:\d+$/.test(place) ? place : ''
}

function times(value: unknown): number[] {
  return Array.isArray(value)
    ? value.slice(-MAX_TIMES).filter((n) => Number.isSafeInteger(n) && n >= 0)
    : []
}

// Rebuild each entry. An older or damaged list must never add words to a report.
function read(): Log | null {
  const text = localStorage.getItem(KEY)
  if (!text) return empty()
  let data: Log
  try {
    data = JSON.parse(text) as Log
  } catch {
    // Show that the list is unavailable. The next write can start a fresh list.
    return null
  }
  const faults: Fault[] = []
  if (Array.isArray(data?.faults)) {
    for (const fault of data.faults.slice(-MAX_FAULTS)) {
      if (!known(fault?.code)) continue
      const { code, when } = fault
      if (!Number.isSafeInteger(when) || when < 0 || when > 8.64e15) continue
      const place = placeOf(code)
      faults.push({ code, when, place: fault.place === place ? place : '' })
    }
  }
  return {
    faults,
    start: times(data?.start),
    save: times(data?.save),
    map: times(data?.map),
  }
}

/** Discard any times that still wait for a write when the person deletes all trips. */
export function forgetReport(): void {
  clearTimeout(timer)
  timer = undefined
  pending = empty()
  unavailable = false
}

function flush(): void {
  if (!timer && !pending.faults.length) return
  try {
    const log = read() ?? empty()
    log.faults = log.faults.concat(pending.faults).slice(-MAX_FAULTS)
    for (const step of ['start', 'save', 'map'] as const) {
      log[step] = log[step].concat(pending[step]).slice(-MAX_TIMES)
    }
    localStorage.setItem(KEY, JSON.stringify(log))
    forgetReport()
  } catch {
    forgetReport()
    unavailable = true
  }
}

export function recordFault(site: `fault:${Code}`): void {
  if (typeof site !== 'string' || !site.startsWith('fault:')) return
  const code = site.slice('fault:'.length)
  if (!known(code) || typeof document === 'undefined') return
  pending.faults.push({ code, when: Date.now(), place: placeOf(code) })
  // A missing page file can cause a reload at once.
  flush()
}

export function recordTime(step: Step, ms: number): void {
  if (typeof window === 'undefined' || !Number.isFinite(ms) || ms < 0) return
  if (step !== 'start' && step !== 'save' && step !== 'map') return
  pending[step].push(Math.round(ms))
  if (pending[step].length > MAX_TIMES) pending[step].shift()
  // A burst of saves needs only one small write, outside the database queue.
  timer ??= setTimeout(flush, 1000)
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flush)
  window.addEventListener('storage', ({ key, newValue }) => {
    if (key === KEY && newValue === null) forgetReport()
  })
}

export function reportLog(): Log | null {
  flush()
  if (unavailable) return null
  try {
    return read()
  } catch {
    return null
  }
}
