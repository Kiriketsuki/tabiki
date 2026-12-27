// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import {
  addTripDay,
  removeEmptyDays,
} from '@/domains/itinerary/services/day-actions'
import { DayRepository } from '@/domains/trip/repositories/DayRepository'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { openAppDatabase } from '@test/helpers/app-database'

const TRIP = 'made-in-the-app'

let db: ISqliteAdapter

async function makeTrip(start: string, end: string): Promise<void> {
  await new TripRepository(db).create({
    id: TRIP,
    slug: TRIP,
    format_version: '1.0',
    name: 'Made in the app',
    start_date: start,
    end_date: end,
    home_currency: 'SGD',
    status: 'planning',
    body: '',
    created_at: '',
    updated_at: '',
  })
}

async function makeDay(id: string, date: string, number: number, title = '') {
  await new DayRepository(db).create({
    id,
    trip_id: TRIP,
    format_version: '1.0',
    date,
    day_number: number,
    title,
    body: '',
  })
}

const addStop = (day: string, over: ISqliteAdapter = db) =>
  over.execute(
    `INSERT INTO items (id, day_id, type, name, sort_order, booked)
     VALUES (?, ?, 'meal', 'Lunch', 0, 0)`,
    [`stop-${day}`, day],
  )

const dayList = async () =>
  (await new DayRepository(db).findByTripId(TRIP)).map(
    (day) => `${day.day_number} ${day.date || 'no date'} ${day.title ?? ''}`,
  )

const endDate = async () =>
  (await new TripRepository(db).findById(TRIP))?.end_date

describe('addTripDay', () => {
  beforeEach(async () => {
    ;({ db } = await openAppDatabase())
  })

  it('makes the trip one day longer and adds that day', async () => {
    await makeTrip('2027-05-10', '2027-05-10')
    await makeDay('a', '2027-05-10', 1)

    expect((await addTripDay(db, TRIP))?.end_date).toBe('2027-05-11')
    expect((await addTripDay(db, TRIP))?.end_date).toBe('2027-05-12')

    expect(await endDate()).toBe('2027-05-12')
    expect((await dayList()).map((line) => line.trim())).toEqual([
      '1 2027-05-10',
      '2 2027-05-11',
      '3 2027-05-12',
    ])
  })

  it('writes nothing for a trip without dates', async () => {
    await makeTrip('', '')

    expect(await addTripDay(db, TRIP)).toBeNull()
    expect(await dayList()).toEqual([])
  })
})

describe('removeEmptyDays', () => {
  beforeEach(async () => {
    ;({ db } = await openAppDatabase())
    await makeTrip('2027-05-10', '2027-05-10')
    await makeDay('inside', '2027-05-10', 1)
  })

  it('removes the empty days outside the dates and numbers the rest', async () => {
    await makeDay('empty', '2027-05-11', 2)
    await makeDay('titled', '2027-05-12', 3, 'Sintra')
    await makeDay('old', '', 4)

    expect(await removeEmptyDays(db, TRIP)).toBe(2)

    expect((await dayList()).map((line) => line.trim())).toEqual([
      '1 2027-05-10',
      '2 2027-05-12 Sintra',
    ])
  })

  it('keeps a day outside the dates that holds a stop or a pin', async () => {
    await makeDay('stop', '2027-05-11', 2)
    await makeDay('pin', '2027-05-12', 3)
    await addStop('stop')
    await db.execute(
      `INSERT INTO pins (id, trip_id, day_id, name, lat, lng, source, created_at, updated_at)
       VALUES ('p', ?, 'pin', 'Pin', 38.7, -9.1, 'user', '', '')`,
      [TRIP],
    )

    expect(await removeEmptyDays(db, TRIP)).toBe(0)
    expect(await dayList()).toHaveLength(3)
  })

  it('keeps a stop that another window adds just before the save', async () => {
    await makeDay('empty', '2027-05-11', 2)
    const busy: ISqliteAdapter = {
      init: () => db.init(),
      execute: (sql, params) => db.execute(sql, params),
      executeBatch: async (statements, check) => {
        await addStop('empty')
        return db.executeBatch(statements, check)
      },
    } as ISqliteAdapter

    await expect(removeEmptyDays(busy, TRIP)).rejects.toThrow(
      'This trip changed',
    )

    expect(await dayList()).toHaveLength(2)
    expect(await db.execute(`SELECT id FROM items`)).toHaveLength(1)
  })
})
