import { version } from 'pdfjs-dist/package.json'
import { addDaysISO } from '@/domains/itinerary/utils/date-iso'
import { cacheKey } from '@/shared/cache-key'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { localDate, phoneTimeZone } from '@/shared/clock'
import { logger } from '@/shared/logger'
import { requestLock } from '@/shared/page-away'
import type { PersistedBookingAttachment } from '../models/persisted'
import { BookingAttachmentRepository } from '../repositories/BookingAttachmentRepository'
import { AttachmentService, isPdf } from './AttachmentService'
import { keepViewer } from './pdf-viewer'

const DAYS_BEFORE_A_TRIP = 14
const PAUSE_MS = 1000
/** The first pages of the app get the signal and the processor first. */
const START_AFTER_MS = 10_000
const MARKS = 'tabiki-pdf-ready-'
const TRIES = 'Tabiki-Tries'
const MAX_TRIES = 2
/** The person waits for something while the page shows one of these. */
const BUSY = 'progress, [aria-busy="true"]'

export interface Marks {
  has(file: PersistedBookingAttachment): Promise<boolean>
  begin(file: PersistedBookingAttachment): Promise<boolean>
  add(file: PersistedBookingAttachment): Promise<void>
}

export interface PreparationTools {
  readonly tickets: () => Promise<readonly PersistedBookingAttachment[]>
  readonly read: (path: string) => Promise<Blob>
  /** Gets the font maps of a PDF and says whether the phone has all of them. */
  readonly prepare: (ticket: Blob) => Promise<boolean>
  readonly marks: Marks
  /** Resolves when nobody waits for the app. */
  readonly freeMoment: () => Promise<void>
  readonly isOnline: () => boolean
}

/**
 * Gets the font maps of PDF tickets before a trip, one file at a time. It shows
 * nothing. The panel of the saved map names a ticket that is not ready.
 */
export async function prepareTickets({
  tickets,
  read,
  prepare,
  marks,
  freeMoment,
  isOnline,
}: PreparationTools): Promise<void> {
  for (const file of await tickets()) {
    if (!isPdf(file) || (await marks.has(file))) continue
    await freeMoment()
    if (!isOnline()) return
    await prepareSavedTicket(
      file,
      () =>
        read(file.file_path)
          .then(prepare)
          .catch(() => false),
      marks,
    )
  }
}

/** Count the try before the first read, even if the phone then ends the page. */
export async function prepareSavedTicket(
  file: PersistedBookingAttachment,
  prepare: () => Promise<boolean>,
  marks = savedMarks(),
): Promise<boolean> {
  if (!(await marks.begin(file))) return marks.has(file)
  const ready = await prepare()
  if (ready) await marks.add(file)
  return ready
}

/** A new version of the viewer can need other maps, so each has its own marks. */
export function savedMarks(viewer: string = version): Marks {
  const name = MARKS + viewer
  const keyOf = ({ id, size_bytes }: PersistedBookingAttachment) =>
    cacheKey(`/${encodeURIComponent(id)}/${size_bytes}`)
  const store = caches
    .keys()
    .then((names) =>
      names.filter((other) => other.startsWith(MARKS) && other !== name),
    )
    .then((old) => Promise.all(old.map((other) => caches.delete(other))))
    .then(() => caches.open(name))

  // Two windows can prepare the same ticket. Only the mark needs the lock.
  function write<T>(work: (cache: Cache) => Promise<T>): Promise<T> {
    const run = () => store.then(work)
    return globalThis.navigator?.locks
      ? requestLock('tabiki-pdf-marks', {}, run)
      : run()
  }
  return {
    async has(file) {
      const mark = await (await store).match(keyOf(file))
      // A mark without a count means success, also in an older version.
      return mark?.headers.has(TRIES) === false
    },
    begin(file) {
      return write(async (cache) => {
        const key = keyOf(file)
        const mark = await cache.match(key)
        const tries = mark ? Number(mark.headers.get(TRIES) ?? MAX_TRIES) : 0
        if (tries >= MAX_TRIES) return false
        await cache.put(
          key,
          new Response(null, { headers: { [TRIES]: String(tries + 1) } }),
        )
        return true
      })
    },
    add(file) {
      return write((cache) => cache.put(keyOf(file), new Response()))
    },
  }
}

async function freeMoment(): Promise<void> {
  do {
    await new Promise((resolve) => setTimeout(resolve, PAUSE_MS))
    if ('requestIdleCallback' in window) {
      await new Promise((resolve) => requestIdleCallback(resolve))
    }
  } while (
    document.visibilityState !== 'visible' ||
    document.querySelector(BUSY) !== null
  )
}

/**
 * Prepares the tickets of the open trip and of each trip that runs or starts soon.
 * It starts again when a page opens and when the signal comes back. The returned
 * function tells it that another page is open.
 */
export function keepTicketsReady(
  db: ISqliteAdapter,
  openTripId: () => string | undefined,
): () => void {
  const attachments = new AttachmentService()
  const repository = new BookingAttachmentRepository(db)
  let marks: Marks | undefined
  let running = false
  let isAskedAgain = false

  async function run(): Promise<void> {
    isAskedAgain = true
    if (running || !navigator.onLine) return
    running = true
    try {
      // Each ticket needs the viewer, also one of a trip that is far away.
      if ((await repository.hasPdf()) && !(await keepViewer())) return
      marks ??= savedMarks()
      while (isAskedAgain) {
        isAskedAgain = false
        await prepareTickets({
          tickets: () => {
            // The real date counts here, because a test day is no flight.
            const today = localDate(new Date(), phoneTimeZone())
            const until = addDaysISO(today, DAYS_BEFORE_A_TRIP)
            return repository.findForTravel(today, until, openTripId())
          },
          read: (path) => attachments.readAttachment(path),
          prepare: async (ticket) =>
            (await import('./pdf-ticket')).prepareTicket(ticket),
          marks,
          freeMoment,
          isOnline: () => navigator.onLine,
        })
      }
    } catch (error) {
      // The tickets still open with a signal, and the next page tries again.
      logger.error('[tickets] the app could not prepare the tickets', error)
    } finally {
      running = false
    }
  }

  const start = () => void run()
  setTimeout(start, START_AFTER_MS)
  window.addEventListener('online', start)
  return start
}
