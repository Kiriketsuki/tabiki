// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SqliteAdapterRow } from '@/shared/db/SqliteAdapter'
import type { PersistedTrip } from '@/domains/trip/models/persisted'
import { changeTrip } from '@/domains/itinerary/services/change-trip'
import { scaffoldDays } from '@/domains/itinerary/services/scaffoldDays'
import { ItemRepository } from '@/domains/itinerary/repositories/ItemRepository'
import { DayRepository } from '@/domains/trip/repositories/DayRepository'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import {
  applyMergePlan,
  computeMergePlan,
} from '@/domains/trip-data/services/merge-service'
import type { DayResolution } from '@/domains/trip-data/types/import-types'
import { parseFolder, type TripFolder } from '@/lib/trkip-format'
import { ExportService } from '@/domains/trip-data/services/export-service'
import { openAppDatabase, type AppDatabase } from '@test/helpers/app-database'
import {
  importService,
  OTHER_TRIP,
  saveFullSampleTrip,
  TRIP,
} from '@test/helpers/full-sample-trip'

type Tables = Record<string, SqliteAdapterRow[]>

// The sample trip goes from 10 to 16 May 2027, with stops on each day.
const may = (day: number): string => `2027-05-${String(day).padStart(2, '0')}`

describe('A change of the dates of a trip', () => {
  let app: AppDatabase
  let trip: PersistedTrip
  let before: Tables

  beforeEach(async () => {
    app = await openAppDatabase()
    await saveFullSampleTrip(app.db)
    trip = (await new TripRepository(app.db).findById(TRIP)) as PersistedTrip
    before = await app.tables()
  })

  afterEach(() => vi.unstubAllGlobals())

  /** Changes the dates in a form that shows the saved trip. */
  const change = async (start: number, end: number, moveBy = 0) => {
    const saved = await new TripRepository(app.db).findById(TRIP)
    if (!saved) throw new Error('The trip is gone.')
    const changed = { ...saved, start_date: may(start), end_date: may(end) }
    return changeTrip(app.db, changed, saved, moveBy)
  }

  const daysOf = (tables: Tables): SqliteAdapterRow[] =>
    tables['days']
      .filter((day) => day['trip_id'] === TRIP)
      .sort((a, b) => Number(a['day_number']) - Number(b['day_number']))

  /** The date of each stop. */
  const stopDates = (tables: Tables): Record<string, unknown> => {
    const dates = new Map(tables['days'].map((day) => [day['id'], day['date']]))
    return Object.fromEntries(
      tables['items'].map((item) => [
        String(item['id']),
        dates.get(item['day_id']),
      ]),
    )
  }

  async function expectGoodDays(first: number, last: number): Promise<Tables> {
    const after = await app.tables()
    const dates = Array.from({ length: last - first + 1 }, (_, index) =>
      may(first + index),
    )
    expect(daysOf(after).map((day) => day['date'])).toEqual(dates)
    expect(daysOf(after).map((day) => day['day_number'])).toEqual(
      dates.map((_, index) => index + 1),
    )
    // Everything that points to a stop stays, and the other trip too.
    for (const table of [
      'items',
      'pins',
      'routes',
      'bookings',
      'booking_item_links',
      'budget_plans',
    ]) {
      expect(after[table], table).toEqual(before[table])
    }
    const others = (tables: Tables) =>
      tables['days'].filter((day) => day['trip_id'] === OTHER_TRIP)
    expect(others(after)).toEqual(others(before))
    expect(await app.rowsWithoutParent()).toEqual({})
    return after
  }

  // A day with stops stays in the trip, also outside of the new dates.
  it.each([
    ['an earlier start', 8, 16, 8, 16],
    ['a later end', 10, 18, 10, 18],
    ['a later start', 12, 16, 10, 16],
    ['an earlier end', 10, 14, 10, 16],
    ['both ends wider', 8, 18, 8, 18],
    ['a move that leaves the stops', 13, 19, 10, 19],
  ])(
    'leaves each stop on its date for %s',
    async (_name, start, end, first, last) => {
      const { trip: saved } = await change(start, end)

      expect([saved.start_date, saved.end_date]).toEqual([may(start), may(end)])
      const after = await expectGoodDays(first, last)
      expect(stopDates(after)).toEqual(stopDates(before))
    },
  )

  it.each([
    ['later', 13, 19, 3],
    ['earlier, with an overlap', 9, 15, -1],
  ])('moves each stop with the trip, %s', async (_name, start, end, moveBy) => {
    await change(start, end, moveBy)

    const after = await expectGoodDays(start, end)
    const moved = Object.entries(stopDates(before))
      .filter(([id]) => !id.startsWith('other-'))
      .map(([id, date]) => [id, may(Number(String(date).slice(-2)) + moveBy)])
    expect(stopDates(after)).toMatchObject(Object.fromEntries(moved))
  })

  it('removes an empty day outside of the new dates, but no day with stops', async () => {
    await change(8, 18)
    await change(10, 14)
    await expectGoodDays(10, 16)
  })

  it('leaves the days alone when only the name changes', async () => {
    await app.db.execute(
      `INSERT INTO days (id, trip_id, format_version, date, day_number, body)
       VALUES ('extra', '${TRIP}', '1.0', '${may(17)}', 8, '')`,
    )
    const days = (await app.tables())['days']
    await changeTrip(app.db, { ...trip, name: 'New name' }, trip)
    const after = await app.tables()
    expect(after['days']).toEqual(days)
    expect(after['trips'].map((row) => row['name'])).toContain('New name')
  })

  it('keeps an empty day from "Add day" when the start moves', async () => {
    await app.db.execute(
      `INSERT INTO days (id, trip_id, format_version, date, day_number, body)
       VALUES ('extra', '${TRIP}', '1.0', '${may(17)}', 8, '')`,
    )
    await change(8, 16)
    await expectGoodDays(8, 17)
  })

  // Two windows show the form of the same trip. The first one saves.
  it.each([
    ['the name', { name: 'New name' }, 0],
    ['the end', { end_date: may(18) }, 0],
    [
      'the dates of a whole move',
      { start_date: may(18), end_date: may(24) },
      8,
    ],
  ])(
    'refuses %s from a form that another window made old',
    async (_name, changes, moveBy) => {
      await change(17, 23, 7)
      const saved = await app.tables()
      await expect(
        changeTrip(app.db, { ...trip, ...changes }, trip, moveBy),
      ).rejects.toThrow('This trip changed. Reload the page.')
      expect(await app.tables()).toEqual(saved)
    },
  )

  it.each([
    ['an empty name', { name: ' ' }],
    ['an empty start', { start_date: '' }],
    ['an empty end', { end_date: '' }],
    ['an end before the start', { end_date: may(9) }],
  ])('never saves %s', async (_name, changes) => {
    await expect(
      changeTrip(app.db, { ...trip, ...changes }, trip),
    ).rejects.toThrow('A trip needs a name, a start date and an end date.')
    expect(await app.tables()).toEqual(before)
  })

  it('refuses a form that never read the trip', async () => {
    const empty = { name: '', start_date: '', end_date: '' }
    await expect(
      changeTrip(app.db, { ...trip, name: 'New name' }, empty),
    ).rejects.toThrow('This trip changed. Reload the page.')
    expect(await app.tables()).toEqual(before)
  })

  it('keeps a new name from another window', async () => {
    await changeTrip(app.db, { ...trip, name: 'New name' }, trip)
    const saved = await app.tables()
    await expect(
      changeTrip(app.db, { ...trip, end_date: may(18) }, trip),
    ).rejects.toThrow('This trip changed. Reload the page.')
    expect(await app.tables()).toEqual(saved)
  })

  it('adds no days for old dates when a trip opens during a move', async () => {
    await change(17, 23, 7)
    const saved = await app.tables()
    await expect(
      scaffoldDays(
        { tripId: TRIP, startDate: may(10), endDate: may(16) },
        new DayRepository(app.db),
      ),
    ).rejects.toThrow('This trip changed. Reload the page.')
    expect(await app.tables()).toEqual(saved)
  })

  it('saves the trip and its days together, or nothing', async () => {
    app.storage.commits = []
    await change(8, 16)
    expect(app.storage.commits).toHaveLength(1)

    const saved = await app.tables()
    await app.db.execute(
      `CREATE TRIGGER fail BEFORE INSERT ON days
       BEGIN SELECT RAISE(ABORT, 'No space'); END`,
    )
    await expect(change(6, 16)).rejects.toThrow('No space')
    expect(await app.tables()).toEqual(saved)
  })

  it('changes nothing when another tab changed the days meanwhile', async () => {
    const repository = new DayRepository(app.db)
    const days = await repository.findByTripId(TRIP)
    await change(9, 16)
    const saved = await app.tables()
    await expect(
      repository.saveDays(
        TRIP,
        { trip, days },
        {
          create: [],
          change: [],
          removeIds: [days[0].id],
          movePins: [],
        },
      ),
    ).rejects.toThrow('This trip changed. Reload the page.')
    expect(await app.tables()).toEqual(saved)
  })

  it('opens a trip that holds a day without a date, and warns', async () => {
    await app.db.execute(
      `UPDATE days SET date = '' WHERE trip_id = '${TRIP}' AND day_number = 3`,
    )
    const range = { tripId: TRIP, startDate: may(10), endDate: may(16) }
    const repository = new DayRepository(app.db)
    const result = await scaffoldDays(range, repository)
    expect(result.outOfRangeDayNumbers).toEqual([8])

    const after = await app.tables()
    expect(daysOf(after).map((day) => day['date'])).toEqual([
      ...[10, 11, 12, 13, 14, 15, 16].map(may),
      '',
    ])
    expect(after['items']).toEqual(before['items'])
    expect((await scaffoldDays(range, repository)).changed).toBe(false)
  })

  // The other tab writes after this tab read the days, and before it saves them.
  it.each([
    ['a text', `UPDATE days SET body = 'Pack early'`],
    ['a title', `UPDATE days SET title = 'Last day'`],
    ['cities', `UPDATE days SET cities = '["Porto"]'`],
    ['an extra field', `UPDATE days SET extra_fields = '{"mood":"calm"}'`],
    [
      'a stop',
      `INSERT INTO items (id, day_id, type, name, sort_order)
       SELECT 'late', id, 'activity', 'Late stop', 0 FROM days`,
    ],
    ['a pin', `UPDATE pins SET day_id = (SELECT id FROM days`],
  ])(
    'keeps %s that another tab writes into the last day meanwhile',
    async (name, sql) => {
      await change(10, 17)
      const where = `WHERE trip_id = '${TRIP}' AND date = '${may(17)}'`
      const statement =
        name === 'a pin'
          ? `${sql} ${where}) WHERE id = 'trip-pin'`
          : `${sql} ${where}`

      let saved: Tables = {}
      const save = app.db.executeBatch.bind(app.db)
      vi.spyOn(app.db, 'executeBatch').mockImplementationOnce(
        async (...batch) => {
          await app.db.execute(statement)
          saved = await app.tables()
          return save(...batch)
        },
      )
      await expect(change(10, 16)).rejects.toThrow(
        'This trip changed. Reload the page.',
      )
      expect(await app.tables()).toEqual(saved)
      expect(daysOf(saved).map((day) => day['date'])).toContain(may(17))
    },
  )

  it('never removes a day that holds a stop', async () => {
    const repository = new DayRepository(app.db)
    const days = await repository.findByTripId(TRIP)
    await expect(
      repository.saveDays(
        TRIP,
        { trip, days },
        {
          create: [],
          change: [],
          removeIds: [days[0].id],
          movePins: [],
        },
      ),
    ).rejects.toThrow('This trip changed. Reload the page.')
    expect((await app.tables())['days']).toEqual(before['days'])
  })

  describe('repairs a trip that an older version changed', () => {
    const openTrip = () =>
      scaffoldDays(
        { tripId: TRIP, startDate: may(8), endDate: may(16) },
        new DayRepository(app.db),
      )

    beforeEach(async () => {
      // An older version moved the start to 8 May and added these two days.
      await app.db.executeBatch([
        {
          sql: `UPDATE trips SET start_date = '${may(8)}' WHERE id = '${TRIP}'`,
        },
        ...[8, 9].map((number) => ({
          sql: `INSERT INTO days (id, trip_id, format_version, date, day_number, body)
                VALUES ('second-${number}', '${TRIP}', '1.0', '${may(7 + number)}', ${number}, '')`,
        })),
      ])
    })

    it('without a question when the second days are empty', async () => {
      await openTrip()
      const after = await expectGoodDays(8, 16)
      expect(stopDates(after)).toEqual(stopDates(before))

      app.storage.commits = []
      await openTrip()
      expect(app.storage.commits).toHaveLength(0)
    })

    it('keeps both days when both hold stops, and repairs them later', async () => {
      const items = new ItemRepository(app.db)
      await items.create({
        id: 'added-later',
        day_id: 'second-8',
        type: 'activity',
        name: 'Added later',
        sort_order: 0,
      })
      await openTrip()
      const dates = daysOf(await app.tables()).map((day) => day['date'])
      expect(dates).toEqual([8, 9, 10, 11, 12, 13, 14, 15, 15, 16].map(may))

      // Such a trip still exports, and it imports again on another device.
      const trips = new TripRepository(app.db)
      const { files } = await new ExportService((slug) =>
        trips.findWithEverything(slug),
      ).exportTrip(TRIP)
      const target = await openAppDatabase()
      const result = await importService(target.db).importTrip(new Map(files))
      expect(result.status).toBe('success')
      expect(result.warnings.map((warning) => warning.message)).toContain(
        `Two days have the date ${may(15)}.`,
      )
      const copy = await target.tables()
      expect(copy['days']).toHaveLength(10)
      expect(copy['items']).toHaveLength(41)
      vi.unstubAllGlobals()
    })

    it('gives a pin to the other day of the same date', async () => {
      await app.db.execute(`UPDATE pins SET day_id = 'second-9' WHERE id = ?`, [
        'trip-pin',
      ])
      await openTrip()
      const after = await app.tables()
      expect(daysOf(after)).toHaveLength(9)
      const pin = after['pins'].find((row) => row['id'] === 'trip-pin')
      const day = after['days'].find((row) => row['id'] === pin?.['day_id'])
      expect(day?.['date']).toBe(may(16))
    })

    it('after the person moved the stops to one day', async () => {
      const items = new ItemRepository(app.db)
      const stop = await items.create({
        id: 'added-later',
        day_id: 'second-8',
        type: 'activity',
        name: 'Added later',
        sort_order: 0,
      })
      await openTrip()
      const [target] = await app.db.execute(
        `SELECT id FROM days WHERE trip_id = ? AND date = ? AND id != 'second-8'`,
        [TRIP, may(15)],
      )
      await items.moveToDay(stop.id, String(target['id']))
      await openTrip()
      expect(daysOf(await app.tables())).toHaveLength(9)
    })
  })
})

describe('A merge after the dates of a trip changed', () => {
  afterEach(() => vi.unstubAllGlobals())

  async function exportTrip(app: AppDatabase): Promise<TripFolder> {
    const trips = new TripRepository(app.db)
    const { files } = await new ExportService((slug) =>
      trips.findWithEverything(slug),
    ).exportTrip(TRIP)
    const { data } = parseFolder(new Map(files))
    if (!data) throw new Error('The export does not parse.')
    return data
  }

  const load = async (app: AppDatabase) => {
    const trip = await new TripRepository(app.db).findWithEverything(TRIP)
    if (!trip) throw new Error('The trip is gone.')
    return trip
  }

  /** Two phones with the same trip. Phone A then moves the start to 8 May. */
  async function twoPhones() {
    const phoneA = await openAppDatabase()
    await saveFullSampleTrip(phoneA.db)
    const oldFile = await exportTrip(phoneA)
    const { trip } = await load(phoneA)
    await changeTrip(phoneA.db, { ...trip, start_date: may(8) }, trip)
    const newFile = await exportTrip(phoneA)
    const phoneB = await openAppDatabase()
    await saveFullSampleTrip(phoneB.db)
    return { phoneA, phoneB, oldFile, newFile }
  }

  const numbers = async (app: AppDatabase) =>
    (await load(app)).days.map((day) => `${day.day_number}:${day.date}`)
  const eightToSixteen = [8, 9, 10, 11, 12, 13, 14, 15, 16].map(
    (date, index) => `${index + 1}:${may(date)}`,
  )

  it('adds the new days, and the other days are no conflict', async () => {
    const { phoneB, newFile } = await twoPhones()
    const plan = computeMergePlan(newFile, await load(phoneB))
    expect(plan.conflictingDays).toEqual([])
    expect(plan.newDays).toHaveLength(2)

    await applyMergePlan(plan, new Map(), phoneB.db)
    expect(await numbers(phoneB)).toEqual(eightToSixteen)
  })

  it('takes a day of an old file under its right number', async () => {
    const { phoneA, oldFile } = await twoPhones()
    const changed = {
      ...oldFile,
      days: oldFile.days.map((day) => ({ ...day, title: 'Old file' })),
    }
    const plan = computeMergePlan(changed, await load(phoneA))
    const takeAll = plan.conflictingDays.map((day): [string, DayResolution] => [
      day.date,
      'take-incoming',
    ])
    expect(takeAll).toHaveLength(7)

    await applyMergePlan(plan, new Map(takeAll), phoneA.db)
    expect(await numbers(phoneA)).toEqual(eightToSixteen)
  })
})
