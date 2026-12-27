// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SqliteAdapterRow } from '@/shared/db/SqliteAdapter'
import { withAttachmentAccess } from '@/domains/booking/services/attachment-cleanup'
import { OldStoreRefusedError } from '@/domains/booking/services/AttachmentService'
import { isStorageFull } from '@/shared/db/storage-full'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { ExportService } from '@/domains/trip-data/services/export-service'
import {
  findMissingFiles,
  type AttachmentFiles,
} from '@/domains/trip-data/services/file-copies'
import { ImportService } from '@/domains/trip-data/services/import-service'
import {
  applyMergePlan,
  computeMergePlan,
} from '@/domains/trip-data/services/merge-service'
import { openAppDatabase, type AppDatabase } from '@test/helpers/app-database'
import { saveFullSampleTrip, TRIP } from '@test/helpers/full-sample-trip'

const COPY = 'lisbon-again'
const copyId = (id: unknown): string => `${String(id)}--${COPY}`

type Tables = Record<string, SqliteAdapterRow[]>

/** The attached files of the device: path and content. */
function fakeFiles(start: Record<string, string>) {
  const saved = new Map(Object.entries(start))
  const files: AttachmentFiles = {
    readAttachment: (path) => {
      const text = saved.get(path)
      return text === undefined
        ? Promise.reject(new DOMException('No file', 'NotFoundError'))
        : Promise.resolve(new Blob([text]))
    },
    writeAttachment: async (path, blob) => {
      if (saved.has(path)) throw new DOMException('Exists', 'ConstraintError')
      saved.set(path, await blob.text())
    },
    deleteAttachment: (path) => {
      saved.delete(path)
      return Promise.resolve()
    },
  }
  return { saved, files }
}

describe('A copy of a trip under a new name', () => {
  const TICKET = 'sample-flight-out/ticket.pdf'
  let app: AppDatabase
  let before: Tables
  let copy: Map<string, string>
  let device: ReturnType<typeof fakeFiles>

  beforeEach(async () => {
    app = await openAppDatabase()
    await saveFullSampleTrip(app.db)
    before = await app.tables()
    device = fakeFiles({ [TICKET]: 'pdf' })
    copy = renameTrip(await exportTrip(TRIP))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  async function exportTrip(slug: string): Promise<Map<string, string>> {
    const trips = new TripRepository(app.db)
    const { files } = await new ExportService((name) =>
      trips.findWithEverything(name),
    ).exportTrip(slug)
    return new Map(files)
  }

  /** Changes the name of the trip by hand. The other lines stay. */
  const renameTrip = (files: Map<string, string>): Map<string, string> =>
    new Map(
      [...files].map(([name, text]) => [
        name,
        text
          .replace(/^slug: .*$/m, `slug: ${COPY}`)
          .replace(/^name: .*$/m, 'name: Lisbon again')
          .replace(/^trip: .*$/m, `trip: ${COPY}`),
      ]),
    )

  const service = (): ImportService => {
    const trips = new TripRepository(app.db)
    return new ImportService(
      app.db,
      (slug) => trips.findWithEverything(slug),
      async (slug) => (await trips.findById(slug)) !== null,
      device.files,
    )
  }

  /** No file is in the new store, and the browser does not open the older one. */
  const refuseOldStore = () =>
    vi
      .spyOn(device.files, 'readAttachment')
      .mockRejectedValue(new OldStoreRefusedError('No store'))

  async function importCopy(files = copy) {
    const result = await service().importTrip(files)
    if (result.status !== 'success') throw new Error(JSON.stringify(result))
    return result
  }

  /** The rows of the old trip and of all other trips. */
  const withoutCopy = (tables: Tables): Tables =>
    Object.fromEntries(
      Object.entries(tables).map(([name, rows]) => [
        name,
        rows.filter((row) => !JSON.stringify(row).includes(COPY)),
      ]),
    )

  async function expectSameOldTrip(): Promise<Tables> {
    const after = await app.tables()
    expect(withoutCopy(after)).toEqual(before)
    expect(await app.rowsWithoutParent()).toEqual({})
    return after
  }

  const load = async (slug: string) => {
    const trip = await new TripRepository(app.db).findWithEverything(slug)
    if (!trip) throw new Error('The trip is gone.')
    return trip
  }

  it('imports next to the old trip, and all links fit', async () => {
    await importCopy()
    await expectSameOldTrip()

    const [old, added] = [await load(TRIP), await load(COPY)]
    const ids = (rows: readonly { id: string }[] = []) =>
      rows.map((row) => row.id).sort()
    for (const part of [
      'items',
      'bookings',
      'booking_attachments',
      'pins',
    ] as const) {
      expect(ids(old[part]).length, part).toBeGreaterThan(0)
      expect(ids(added[part]), part).toEqual(ids(old[part]).map(copyId).sort())
    }

    const links = (trip: typeof old) =>
      (trip.booking_links ?? []).map((link) => [link.booking_id, link.item_id])
    expect(links(added).sort()).toEqual(
      links(old)
        .map((pair) => pair.map(copyId))
        .sort(),
    )

    const pinDates = (trip: typeof old) => {
      const dates = new Map(trip.days.map((day) => [day.id, day.date]))
      return (trip.pins ?? []).map((pin) => dates.get(pin.day_id ?? '')).sort()
    }
    expect(pinDates(old)).toContain('2027-05-10')
    expect(pinDates(added)).toEqual(pinDates(old))
  })

  it('gets its own copy of each attached file', async () => {
    await importCopy()
    const path = `${copyId('sample-flight-out')}/ticket.pdf`
    expect((await load(COPY)).booking_attachments).toMatchObject([
      { file_path: path, booking_id: copyId('sample-flight-out') },
    ])
    expect(Object.fromEntries(device.saved)).toEqual({
      [TICKET]: 'pdf',
      [path]: 'pdf',
    })
  })

  it('holds the lock for files from the first copy until the rows are saved', async () => {
    const steps: string[] = []
    const { writeAttachment } = device.files
    const waiting: Array<Promise<void>> = []
    device.files.writeAttachment = (path, blob) => {
      // Another tab starts its cleanup at this moment.
      waiting.push(
        withAttachmentAccess(async () => {
          const paths = (await app.db.execute(
            `SELECT file_path FROM booking_attachments`,
          )) as Array<{ file_path: string }>
          steps.push(
            paths.some((row) => row.file_path === path) ? 'row' : 'no row',
          )
        }),
      )
      return writeAttachment(path, blob)
    }
    await importCopy()
    await Promise.all(waiting)
    expect(steps).toEqual(['row'])
  })

  it('imports without a file that is not on this device, and names it', async () => {
    device.saved.clear()
    const { missingFiles } = await importCopy()
    expect(missingFiles).toEqual(['ticket.pdf'])
    await expectSameOldTrip()
  })

  it('names a file that the browser cannot open', async () => {
    await importCopy()
    const refuse = () =>
      Promise.reject(new DOMException('No store', 'UnknownError'))
    expect(
      await findMissingFiles(app.db, COPY, {
        ...device.files,
        readAttachment: refuse,
      }),
    ).toEqual(['ticket.pdf'])
  })

  it('imports when the browser refuses the older file store, and names the file', async () => {
    refuseOldStore()
    const { missingFiles } = await importCopy()
    expect(missingFiles).toEqual(['ticket.pdf'])
    await expectSameOldTrip()

    // The older store opens again later, and the next import brings the file.
    vi.restoreAllMocks()
    await mergeAgain(copy)
    expect(device.saved.get(TICKET_COPY)).toBe('pdf')
  })

  it('imports again after the person deleted the copy', async () => {
    await importCopy()
    await new TripRepository(app.db).delete(COPY)
    const { missingFiles } = await importCopy()
    expect(missingFiles).toEqual([])
    await expectSameOldTrip()
  })

  it('leaves no file and no row when the save fails', async () => {
    await app.db.execute(
      `CREATE TRIGGER fail BEFORE INSERT ON pins
       BEGIN SELECT RAISE(ABORT, 'No space'); END`,
    )
    await expect(importCopy()).rejects.toThrow('No space')
    expect(await app.tables()).toEqual(before)
    expect([...device.saved.keys()]).toEqual([TICKET])
  })

  // The person changes the file of the copy and imports it again.
  async function importAgain(files: Map<string, string>) {
    const result = await service().importTrip(files)
    if (result.status !== 'conflict') throw new Error(JSON.stringify(result))
    return result
  }

  it('finds its stops again in a second import', async () => {
    await importCopy()
    const plan = computeMergePlan(
      (await importAgain(copy)).incoming,
      await load(COPY),
    )
    expect(plan.newDays).toEqual([])
    expect(plan.conflictingDays).toEqual([])
  })

  it('takes a change from a second import with a merge', async () => {
    await importCopy()
    const saved = await app.tables()
    const changed = new Map(
      [...copy].map(([name, text]) => [
        name,
        text.replace('Metro to the hotel', 'Tram to the hotel'),
      ]),
    )
    const { incoming } = await importAgain(changed)
    const plan = computeMergePlan(incoming, await load(COPY))
    expect(plan.conflictingDays).toHaveLength(1)
    const [{ date }] = plan.conflictingDays
    await applyMergePlan(plan, new Map([[date, 'take-incoming']]), app.db)

    const after = await expectSameOldTrip()
    expect(after['items'].map((row) => row['id'])).toEqual(
      saved['items'].map((row) => row['id']),
    )
    expect((await load(COPY)).items.map((item) => item.name)).toContain(
      'Tram to the hotel',
    )
  })

  it('still finds its stops after the old trip is gone', async () => {
    await importCopy()
    await new TripRepository(app.db).delete(TRIP)
    const plan = computeMergePlan(
      (await importAgain(copy)).incoming,
      await load(COPY),
    )
    expect(plan.conflictingDays).toEqual([])
  })

  it('leaves the IDs of the old trip alone in a merge', async () => {
    await importCopy()
    const files = await exportTrip(TRIP)
    const { incoming } = await importAgain(files)
    const itemIds = incoming.days.flatMap((day) =>
      day.items.map(({ id }) => id),
    )
    expect(itemIds.sort()).toEqual(
      (await load(TRIP)).items.map(({ id }) => id).sort(),
    )
  })

  const TICKET_COPY = `${copyId('sample-flight-out')}/ticket.pdf`
  const editTrip = (change: (text: string) => string) =>
    new Map(copy).set('trip.trkip', change(copy.get('trip.trkip') ?? ''))
  const attachments = async (slug: string) =>
    (await load(slug)).booking_attachments ?? []
  /** Merges the file into the copy as the page does it. */
  async function mergeAgain(files: Map<string, string>): Promise<void> {
    const { incoming, fileCopies } = await importAgain(files)
    const plan = computeMergePlan(incoming, await load(COPY))
    await applyMergePlan(plan, new Map(), app.db, {
      fileCopies,
      files: device.files,
    })
  }

  it('brings the file back when a second import adds the booking again', async () => {
    await importCopy()
    await app.db.execute(`DELETE FROM bookings WHERE id = ?`, [
      copyId('sample-flight-out'),
    ])
    device.saved.delete(TICKET_COPY)

    await mergeAgain(copy)
    expect(await attachments(COPY)).toMatchObject([{ file_path: TICKET_COPY }])
    expect([...device.saved.keys()].sort()).toEqual(
      [TICKET, TICKET_COPY].sort(),
    )
    await expectSameOldTrip()
  })

  it('puts each file in the folder of its booking for the backup', async () => {
    // The person gave the booking another ID, but the path stays.
    const files = editTrip((text) =>
      text.replace(/id: (['"]?)sample-flight-out\1$/m, 'id: my-flight'),
    )
    expect(files).not.toEqual(copy)
    await importCopy(files)
    expect(await attachments(COPY)).toMatchObject([
      { booking_id: 'my-flight', file_path: 'my-flight/ticket.pdf' },
    ])
    expect(device.saved.get('my-flight/ticket.pdf')).toBe('pdf')
    expect(await attachments(TRIP)).toMatchObject([{ file_path: TICKET }])
  })

  describe('never loses the only file of a person', () => {
    /** Merges a changed file into the trip that it comes from. */
    async function mergeIntoSameTrip(change: (text: string) => string) {
      const files = await exportTrip(TRIP)
      const text = files.get('trip.trkip') ?? ''
      expect(change(text)).not.toBe(text)
      const result = await service().importTrip(
        files.set('trip.trkip', change(text)),
      )
      if (result.status !== 'conflict') throw new Error(JSON.stringify(result))
      const plan = computeMergePlan(result.incoming, await load(TRIP))
      await applyMergePlan(plan, new Map(), app.db, {
        fileCopies: result.fileCopies,
        files: device.files,
      })
    }
    const moveToNewBooking = (text: string): string =>
      text.replace(/id: (['"]?)sample-flight-out\1$/m, 'id: my-flight')

    it('keeps the saved path when the trip file names another one', async () => {
      await mergeIntoSameTrip((text) =>
        text.replace(TICKET, 'sample-flight-out/other-name.pdf'),
      )
      expect(await attachments(TRIP)).toMatchObject([{ file_path: TICKET }])
    })

    it('copies the file when the attachment moves to another booking', async () => {
      await mergeIntoSameTrip(moveToNewBooking)
      expect(await attachments(TRIP)).toMatchObject([
        { booking_id: 'my-flight', file_path: 'my-flight/ticket.pdf' },
      ])
      expect(device.saved.get('my-flight/ticket.pdf')).toBe('pdf')
    })

    it('stops when the older store can have the file and does not open', async () => {
      refuseOldStore()
      await expect(mergeIntoSameTrip(moveToNewBooking)).rejects.toThrow(
        'could not copy the file "ticket.pdf"',
      )
      expect(await app.tables()).toEqual(before)
      expect([...device.saved.keys()]).toEqual([TICKET])
    })

    it.each([
      ['write', 'writeAttachment'],
      ['read', 'readAttachment'],
    ] as const)('stops when it cannot %s the file', async (_name, method) => {
      const works = device.files[method] as (path: string) => Promise<unknown>
      const fail = (path: string) =>
        method === 'readAttachment' && path !== TICKET
          ? works(path)
          : Promise.reject(new DOMException('Full', 'QuotaExceededError'))
      vi.spyOn(device.files, method).mockImplementation(fail as never)

      // A full phone then shows the same message as each other save.
      await expect(mergeIntoSameTrip(moveToNewBooking)).rejects.toSatisfy(
        isStorageFull,
      )
      expect(await app.tables()).toEqual(before)
      await expect(importCopy()).rejects.toThrow()
      expect(await app.tables()).toEqual(before)
      expect([...device.saved.keys()]).toEqual([TICKET])
    })
  })

  it('gives the same IDs again when an ID already has the new ending', async () => {
    const files = editTrip((text) =>
      text.replace(
        /id: (['"]?)sample-hotel-porto\1$/m,
        `id: ${copyId('sample-hotel-lisbon')}`,
      ),
    )
    expect(files).not.toEqual(copy)
    await importCopy(files)
    const saved = (await load(COPY)).bookings?.map((booking) => booking.id)
    expect(new Set(saved).size).toBe(3)
    const { incoming } = await importAgain(files)
    expect(incoming.trip.bookings?.map((booking) => booking.id).sort()).toEqual(
      saved?.sort(),
    )
  })

  it('imports a file whose attachments have a number as ID', async () => {
    await app.db.execute(
      `UPDATE booking_attachments SET id = '5' WHERE id = 'ticket'`,
    )
    copy = renameTrip(await exportTrip(TRIP))
    const files = editTrip((text) => text.replace(/id: (['"])5\1$/m, 'id: 5'))
    expect(files.get('trip.trkip')).toMatch(/id: 5$/m)
    await importCopy(files)
    expect((await attachments(COPY)).map((file) => file.id)).toEqual([
      copyId(5),
    ])
  })

  it('reads an attachment without a path in a second import', async () => {
    await importCopy()
    const files = editTrip((text) => text.replace(/^ +file_path: .*\n/m, ''))
    expect(files).not.toEqual(copy)
    await mergeAgain(files)
    expect(await attachments(COPY)).toMatchObject([{ file_path: TICKET_COPY }])
  })

  it('links a booking to a stop that is not in the second file', async () => {
    await importCopy()
    const links = (await load(COPY)).booking_links
    await app.db.execute(
      `DELETE FROM booking_item_links WHERE booking_id LIKE '%--${COPY}'`,
    )
    const files = new Map(copy)
    files.delete('day-1.trkip')
    expect(files.size).toBe(copy.size - 1)
    await mergeAgain(files)
    expect((await load(COPY)).booking_links).toEqual(links)
  })

  it('exports, and the export imports on an empty device', async () => {
    await importCopy()
    const files = await exportTrip(COPY)
    app = await openAppDatabase()
    await importCopy(files)
    expect((await load(COPY)).items).toHaveLength(before['items'].length - 2)
  })
})
