// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AttachmentService } from '@/domains/booking/services/AttachmentService'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { BackupService } from '@/domains/trip-data/services/backup-service'
import { ExportService } from '@/domains/trip-data/services/export-service'
import {
  applyMergePlan,
  computeMergePlan,
} from '@/domains/trip-data/services/merge-service'
import { openAppDatabase, type AppDatabase } from '@test/helpers/app-database'
import {
  importService,
  saveFullSampleTrip,
  TRIP,
} from '@test/helpers/full-sample-trip'

// A trip file brings only the names of the attached files. A copy of a trip can
// therefore have rows without files, and the files of the old trip come later.

const COPY = 'lisbon-again'
const FLIGHT = 'sample-flight-out'
const COPY_FLIGHT = `${FLIGHT}--${COPY}`

/** Bytes that are no text, so a wrong conversion shows. */
const CONTENT: Record<string, number[]> = {
  'ticket.pdf': [0, 128, 255],
  'thumb.png': [137, 80, 78, 71, 0],
  'seat.pdf': [37, 80, 68, 70, 254],
  'hotel.jpg': [255, 216, 255, 224],
}
const FILES: Array<[booking: string, name: string]> = [
  [FLIGHT, 'ticket.pdf'],
  [FLIGHT, 'thumb.png'],
  [FLIGHT, 'seat.pdf'],
  ['sample-hotel-lisbon', 'hotel.jpg'],
]

type Store = Map<string, Uint8Array>

/** The files of one device. Each part of the app uses them. */
function useFiles(store: Store): void {
  const service = AttachmentService.prototype
  vi.spyOn(service, 'listAttachmentPaths').mockImplementation(() =>
    Promise.resolve([...store.keys()]),
  )
  vi.spyOn(service, 'readAttachment').mockImplementation((path) => {
    const bytes = store.get(path)
    return bytes
      ? Promise.resolve(new Blob([new Uint8Array(bytes)]))
      : Promise.reject(new DOMException('No file', 'NotFoundError'))
  })
  vi.spyOn(service, 'writeAttachment').mockImplementation(
    async (path, blob) => {
      if (store.has(path)) throw new DOMException('Exists', 'ConstraintError')
      store.set(path, new Uint8Array(await blob.arrayBuffer()))
    },
  )
  vi.spyOn(service, 'deleteAttachment').mockImplementation((path) => {
    store.delete(path)
    return Promise.resolve()
  })
}

/** A restore puts a unique text in front of the name of each file. */
const nameOf = (path: string): string =>
  path.split('/')[1].replace(/^[0-9a-f-]{36}-/, '')

const contentOf = (store: Store, slug: string): Record<string, number[]> =>
  Object.fromEntries(
    [...store]
      .filter(([path]) => path.includes(`--${COPY}/`) === (slug === COPY))
      .map(([path, bytes]) => [nameOf(path), [...bytes]]),
  )

const renameTrip = (files: Map<string, string>): Map<string, string> =>
  new Map(
    [...files].map(([name, text]) => [
      name,
      text
        .replace(/^slug: .*$/m, `slug: ${COPY}`)
        .replace(/^trip: .*$/m, `trip: ${COPY}`),
    ]),
  )

async function exportTrip({ db }: AppDatabase): Promise<Map<string, string>> {
  const trips = new TripRepository(db)
  const { files } = await new ExportService((slug) =>
    trips.findWithEverything(slug),
  ).exportTrip(TRIP)
  return new Map(files)
}

async function importNew(app: AppDatabase, files: Map<string, string>) {
  const result = await importService(app.db).importTrip(files)
  if (result.status !== 'success') throw new Error(JSON.stringify(result))
  return result.warnings.map((warning) => warning.message)
}

async function importAgain(
  app: AppDatabase,
  files: Map<string, string>,
  way: 'merge' | 'replace',
): Promise<void> {
  const service = importService(app.db)
  const result = await service.importTrip(files)
  if (result.status !== 'conflict') throw new Error(JSON.stringify(result))
  const { incoming, existing, fileCopies } = result
  if (way === 'replace') {
    await service.replaceTrip(COPY, incoming, fileCopies)
    return
  }
  const plan = computeMergePlan(incoming, existing)
  await applyMergePlan(plan, new Map(), app.db, { fileCopies })
}

describe('A copy whose files come later', () => {
  let device: AppDatabase
  let store: Store
  let archive: Uint8Array

  /** Device B has the trip and a copy of it. Both have rows and no files. */
  beforeEach(async () => {
    const source = await openAppDatabase()
    await saveFullSampleTrip(source.db)
    await source.db.executeBatch([
      {
        sql: `UPDATE booking_attachments SET thumbnail_path = '${FLIGHT}/thumb.png'
              WHERE id = 'ticket'`,
      },
      ...[
        ['seat', FLIGHT, 'seat.pdf'],
        ['hotel', 'sample-hotel-lisbon', 'hotel.jpg'],
      ].map(([id, booking, name]) => ({
        sql: `INSERT INTO booking_attachments
              VALUES (?, ?, 'document', ?, 'application/pdf', ?, NULL, ?, '')`,
        params: [id, booking, name, `${booking}/${name}`, CONTENT[name].length],
      })),
    ])
    useFiles(
      new Map(
        FILES.map(([booking, name]) => [
          `${booking}/${name}`,
          new Uint8Array(CONTENT[name]),
        ]),
      ).set('other-booking/a.png', new Uint8Array([1, 2, 3])),
    )
    archive = await new BackupService(source.db).create()
    const files = await exportTrip(source)

    vi.restoreAllMocks()
    store = new Map()
    useFiles(store)
    device = await openAppDatabase()
    await importNew(device, files)
    const warnings = await importNew(device, renameTrip(files))
    expect(warnings.sort()).toEqual(
      ['hotel.jpg', 'seat.pdf', 'ticket.pdf', 'ticket.pdf'].map(
        (name) => `The file "${name}" is not on this device`,
      ),
    )
    expect(store.size).toBe(0)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  const restore = () =>
    new BackupService(device.db).restore(archive, () => true)

  it.each(['merge', 'replace'] as const)(
    'gets them in a second import with %s, and keeps them without the old trip',
    async (way) => {
      await restore()
      expect(contentOf(store, TRIP)).toMatchObject(CONTENT)
      expect(contentOf(store, COPY)).toEqual({})

      await importAgain(device, renameTrip(await exportTrip(device)), way)
      expect(contentOf(store, COPY)).toEqual(CONTENT)
      expect(contentOf(store, TRIP)).toMatchObject(CONTENT)

      await new TripRepository(device.db).delete(TRIP)
      expect(contentOf(store, COPY)).toEqual(CONTENT)
      const copy = await new TripRepository(device.db).findWithEverything(COPY)
      const paths = (copy?.booking_attachments ?? []).flatMap((file) =>
        [file.file_path, file.thumbnail_path].filter(Boolean),
      )
      expect(paths.sort()).toEqual(
        [...store.keys()].filter((path) => path.includes(COPY)).sort(),
      )
      expect(paths).toHaveLength(4)
    },
  )

  it.each(['merge', 'replace'] as const)(
    'keeps the file that it already has, with %s',
    async (way) => {
      await restore()
      const path = `${COPY_FLIGHT}/ticket.pdf`
      store.set(path, new Uint8Array([7, 7]))
      await importAgain(device, renameTrip(await exportTrip(device)), way)
      expect(contentOf(store, COPY)).toEqual({
        ...CONTENT,
        'ticket.pdf': [7, 7],
      })
    },
  )

  it.each(['merge', 'replace'] as const)(
    'keeps its rows when no file is on the device, with %s',
    async (way) => {
      const rows = () =>
        device.db.execute('SELECT * FROM booking_attachments ORDER BY id')
      const before = await rows()
      await importAgain(device, renameTrip(await exportTrip(device)), way)
      expect(await rows()).toEqual(before)
      expect(store.size).toBe(0)
    },
  )
})
