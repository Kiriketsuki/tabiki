import type { SqliteReader } from '@/shared/db/SqliteAdapter'
import { isPhoneApp } from '@/shared/phone-app'
import { appVersion } from '@/shared/app-version'
import { faultNames, reportLog } from '@/shared/report-log'
import { savedMapCount } from '@/domains/map/services/map-notes'

const UNKNOWN = 'unknown'
const MB = 1024 * 1024
export const NOTE_LIMIT = 500

function count(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
    ? value
    : undefined
}

// Only fixed words and a major version can come from the browser description.
function identify(patterns: Record<string, RegExp>): string {
  for (const [name, pattern] of Object.entries(patterns)) {
    const match = pattern.exec(navigator.userAgent)
    if (match) return match[1] ? name + ' ' + match[1] : name
  }
  return UNKNOWN
}

function language(): string {
  const code = /^[a-z]{2,3}\b/i.exec(navigator.language)?.[0]
  if (!code) return UNKNOWN
  try {
    return (
      new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' }).of(
        code,
      ) ?? UNKNOWN
    )
  } catch {
    return UNKNOWN
  }
}

function device(): string[] {
  const system = identify({
    iOS: /(?:iPhone|CPU) OS (\d{1,3})/,
    Android: /Android (\d{1,3})/,
    Windows: /Windows NT (\d{1,3})/,
    macOS: /Mac OS X (\d{1,3})/,
    Linux: /Linux/,
  })
  const browser = identify({
    Edge: /Edg(?:A|iOS)?\/(\d{1,3})/,
    Firefox: /(?:Firefox|FxiOS)\/(\d{1,3})/,
    Chrome: /(?:Chrome|CriOS)\/(\d{1,3})/,
    Safari: /Version\/(\d{1,3}).*Safari\//,
    WebKit: /AppleWebKit\/(\d{1,3})/,
  })
  const width = count(screen.width)
  const height = count(screen.height)
  return [
    'Version: ' + appVersion(),
    'Tabiki: ' + (isPhoneApp() ? 'App' : 'Web'),
    'System: ' + system,
    'Browser: ' + browser,
    'Screen: ' + (width && height ? `${width} × ${height}` : UNKNOWN),
    'Language: ' + language(),
  ]
}

/** A broken store must never stop a person from making a report. */
async function tryReading<T>(
  read: () => Promise<T> | T,
): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      read(),
      new Promise<undefined>((resolve) => {
        timer = setTimeout(() => resolve(undefined), 1500)
      }),
    ])
  } catch {
    return undefined
  } finally {
    clearTimeout(timer)
  }
}

async function counts(db: SqliteReader | null): Promise<string[]> {
  const [rows, maps, estimate, sizes] = await Promise.all([
    tryReading(() =>
      db?.execute(`SELECT
      (SELECT count(*) FROM trips) AS trips,
      (SELECT count(*) FROM items) AS stops,
      (SELECT count(*) FROM bookings) AS bookings,
      (SELECT count(*) FROM booking_attachments) AS files`),
    ),
    tryReading(savedMapCount),
    tryReading(() => navigator.storage?.estimate?.()),
    // The phone keeps the database and the tickets outside of its web view.
    isPhoneApp() && db
      ? tryReading(() =>
          db.execute(`SELECT
            (SELECT page_count FROM pragma_page_count) * (SELECT page_size FROM pragma_page_size)
            + coalesce(sum(size_bytes), 0) AS bytes FROM booking_attachments`),
        )
      : undefined,
  ])
  const totals = rows?.[0]
  let bytes = count(estimate?.usage)
  const native = count(sizes?.[0]?.bytes)
  if (native !== undefined) bytes = (bytes ?? 0) + native
  const space =
    bytes === undefined
      ? UNKNOWN
      : bytes < MB
        ? 'less than 1 MB'
        : 'about ' + Math.round(bytes / MB) + ' MB'
  return [
    'Trips: ' + (count(totals?.trips) ?? UNKNOWN),
    'Stops: ' + (count(totals?.stops) ?? UNKNOWN),
    'Bookings: ' + (count(totals?.bookings) ?? UNKNOWN),
    'Files: ' + (count(totals?.files) ?? UNKNOWN),
    'Saved maps: ' + (maps ?? UNKNOWN),
    'Space in use: ' + space,
  ]
}

function seconds(ms: number): string {
  if (!ms) return 'under 0.001 s'
  const digits = ms < 10 ? 3 : ms < 100 ? 2 : 1
  return (ms / 1000).toFixed(digits) + ' s'
}

function history(): string[] {
  const log = reportLog()
  if (!log) return ['The list of faults is not available.']
  const times = (values: number[]) =>
    values.length ? values.map(seconds).join(', ') : 'none yet'
  const lines = [
    'Starts: ' + times(log.start),
    'Saves: ' + times(log.save),
    'Maps: ' + times(log.map),
    '',
  ]
  if (!log.faults.length) return [...lines, 'No faults so far.']
  for (const { when, code, place } of log.faults) {
    const time = new Date(when).toISOString().slice(0, 16).replace('T', ' ')
    lines.push(time + ' UTC · ' + faultNames[code])
    if (place) lines.push(place.replace(':', ' line '))
  }
  return lines
}

/** Take one snapshot. The file must match what the person has read. */
export async function makeReport(db: SqliteReader | null): Promise<string> {
  return [...device(), '', ...(await counts(db)), '', ...history()].join('\n')
}

export function withNote(report: string, note: string): string {
  const words = note.slice(0, NOTE_LIMIT).trim()
  return words ? report + '\n\nWhat happened?\n' + words : report
}
