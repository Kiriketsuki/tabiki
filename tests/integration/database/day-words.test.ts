// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { findCodesToCheck } from '@/domains/sharing/services/code-check'
import { buildSharedCopy } from '@/domains/sharing/services/shared-copy'
import { PlanSnapshotRepository } from '@/domains/today/repositories/PlanSnapshotRepository'
import { TestPlanService } from '@/domains/today/services/TestPlanService'
import { ExportService } from '@/domains/trip-data/services/export-service'
import { PlainError } from '@/domains/trip-data/services/plain-error'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import { DayRepository } from '@/domains/trip/repositories/DayRepository'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { BackupService } from '@/domains/trip-data/services/backup-service'
import { openAppDatabase } from '@test/helpers/app-database'
import {
  importService,
  saveFullSampleTrip,
  TRIP,
} from '@test/helpers/full-sample-trip'

// Issue 363: the trip page writes the name and the note of a day.

const TABLES = ['trips', 'days', 'items', 'bookings', 'booking_item_links']
const NOTHING = { bookingCodes: false, costs: false, notes: false }

let db: ISqliteAdapter

const firstDay = async (from: ISqliteAdapter = db): Promise<PersistedDay> => {
  const [day] = await new DayRepository(from).findByTripId(TRIP)
  return day
}

async function write(body: string, title = 'A good day'): Promise<void> {
  await new DayRepository(db).saveWords(await firstDay(), { title, body })
}

const wholeTrip = async (from: ISqliteAdapter = db) => {
  const trip = await new TripRepository(from).findWithEverything(TRIP)
  if (!trip) throw new Error('The trip is not there.')
  return trip
}

beforeEach(async () => {
  ;({ db } = await openAppDatabase())
  await saveFullSampleTrip(db)
})

describe('the save of the notes of a day', () => {
  it('changes the name and the note of one day and nothing else', async () => {
    const read = async () =>
      Object.fromEntries(
        await Promise.all(
          TABLES.map(async (table) => [
            table,
            await db.execute(`SELECT * FROM ${table} ORDER BY rowid`),
          ]),
        ),
      ) as Record<string, Record<string, unknown>[]>
    const before = await read()
    const { id } = await firstDay()
    await db.execute(
      `UPDATE trips SET updated_at = '2020-01-01T00:00:00.000Z' WHERE id = '${TRIP}'`,
    )
    await write('Buy a ticket for the tram', 'Trams')

    const after = await read()
    // The new date of the trip tells a backup that the person changed something.
    const trip = after.trips.find((row) => row.id === TRIP)
    expect(String(trip?.updated_at) > '2020-01-02').toBe(true)
    const withoutDate = (rows: Record<string, unknown>[]) =>
      rows.map((row) => ({ ...row, updated_at: null }))
    expect(withoutDate(after.trips)).toEqual(withoutDate(before.trips))
    expect(after.days).toEqual(
      before.days.map((day) =>
        day.id === id
          ? { ...day, title: 'Trams', body: 'Buy a ticket for the tram' }
          : day,
      ),
    )
    for (const table of ['items', 'bookings', 'booking_item_links'])
      expect(after[table]).toEqual(before[table])
  })

  it.each([
    ['name', { title: 'From the other window', body: 'Note' }],
    ['note', { title: 'Name', body: 'From the other window' }],
  ] as const)(
    'keeps the %s of another window and says so',
    async (_field, other) => {
      await write('Note', 'Name')
      const seen = await firstDay()
      await write(other.body, other.title)

      const mine = { title: 'Mine', body: 'Mine' }
      const late = new DayRepository(db).saveWords(seen, mine)
      await expect(late).rejects.toThrow(PlainError)
      await expect(late).rejects.toThrow('changed in another window')
      expect(await firstDay()).toMatchObject(other)
    },
  )

  it('leaves a day without a name when the person removes it', async () => {
    await write('Note', '')
    const [row] = await db.execute(
      `SELECT title FROM days WHERE id = '${(await firstDay()).id}'`,
    )
    expect(row.title).toBeNull()
  })

  it('writes nothing for a day that is gone', async () => {
    const gone = { ...(await firstDay()), id: 'gone' }
    const save = new DayRepository(db).saveWords(gone, {
      title: 'Lost',
      body: 'Lost',
    })
    await expect(save).rejects.toThrow('no longer in the trip')
    expect(JSON.stringify(await wholeTrip())).not.toContain('Lost')
  })
})

describe('the notes of a day in the rest of the app', () => {
  it.each(['putBack', 'keepChanges'] as const)(
    'a note from a test day stays after %s',
    async (answer) => {
      const testDay = new TestPlanService(new PlanSnapshotRepository(db))
      await testDay.start(TRIP, 'Portugal', '2027-05-10')
      await db.execute(
        `UPDATE items SET time_start = '23:11' WHERE id = 'arrive-lisbon'`,
      )
      await write('Written during the test')
      await testDay[answer](TRIP)
      expect((await firstDay()).body).toBe('Written during the test')
    },
  )

  it('the group gets them only with the switch for notes', async () => {
    await write('Meet at the fountain')
    const trip = await wholeTrip()
    const copyWith = (notes: boolean) =>
      JSON.stringify(buildSharedCopy(trip, { ...NOTHING, notes }))
    expect(copyWith(false)).not.toContain('Meet at the fountain')
    expect(copyWith(true)).toContain('Meet at the fountain')
  })

  it('the check for codes reads the name too', async () => {
    await write('', 'Order number 99887766')
    const copy = buildSharedCopy(await wholeTrip(), NOTHING)
    expect(findCodesToCheck(copy)).toContainEqual({
      place: 'Title of day 1',
      text: 'Order number 99887766',
    })
  })

  it('the check for codes reads them before the group gets them', async () => {
    await write('Order number 99887766')
    const copy = buildSharedCopy(await wholeTrip(), { ...NOTHING, notes: true })
    expect(findCodesToCheck(copy)).toContainEqual({
      place: 'Note of day 1',
      text: 'Order number 99887766',
    })
  })

  it('a backup brings them back after a later change', async () => {
    const backup = new BackupService(db, {
      readAttachment: () => Promise.resolve(new Blob(['abc'])),
      writeAttachment: () => Promise.resolve(),
      deleteAttachment: () => Promise.resolve(),
      listAttachmentPaths: () => Promise.resolve([]),
    })
    await write('In the backup')
    const archive = await backup.create()
    await write('After the backup')
    await backup.restore(archive, () => true)
    expect((await firstDay()).body).toBe('In the backup')
  })

  it.each([
    ['two lines', 'Bring water\nBuy stamps'],
    ['a line of dashes', 'Morning\n\n---\n\nEvening'],
    ['a first line that looks like a field', 'title: not a title\n# Plan'],
    ['another script', 'เที่ยว 上野 مرحبا 🚋'],
    ['an empty note', ''],
  ])('a file keeps %s', async (_name, text) => {
    await write(text)
    const trips = new TripRepository(db)
    const { files } = await new ExportService((id) =>
      trips.findWithEverything(id),
    ).exportTrip(TRIP)

    const other = await openAppDatabase()
    const result = await importService(other.db).importTrip(new Map(files))
    expect(result.status).toBe('success')
    expect(await firstDay(other.db)).toMatchObject({
      title: 'A good day',
      body: text,
    })
  })
})
