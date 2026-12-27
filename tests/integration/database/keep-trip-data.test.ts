// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  ISqliteAdapter,
  SqliteAdapterRow,
} from '@/shared/db/SqliteAdapter'
import type { Day, TripFolder } from '@/lib/trkip-format'
import type { DayResolution } from '@/domains/trip-data/types/import-types'
import {
  applyMergePlan,
  computeMergePlan,
} from '@/domains/trip-data/services/merge-service'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { openAppDatabase, type AppDatabase } from '@test/helpers/app-database'
import {
  readSampleFolder,
  saveFullSampleTrip,
  TRIP,
} from '@test/helpers/full-sample-trip'

type Tables = Record<string, SqliteAdapterRow[]>

const DAY_1 = '2027-05-10'

/** The tables that a file without bookings, budget, map and tags leaves alone. */
const UNMENTIONED = [
  'bookings',
  'booking_item_links',
  'booking_attachments',
  'booking_budget_overrides',
  'budget_plans',
  'budget_categories',
  'pins',
  'routes',
  'trip_tags',
]

const pick = (tables: Tables, names: readonly string[]): Tables =>
  Object.fromEntries(names.map((name) => [name, tables[name]]))

const withoutBookings = (folder: TripFolder): TripFolder => ({
  ...folder,
  trip: { ...folder.trip, bookings: undefined },
})

const changeDay = (
  folder: TripFolder,
  date: string,
  change: (day: Day) => Day,
): TripFolder => ({
  ...folder,
  days: folder.days.map((day) => (day.date === date ? change(day) : day)),
})

async function merge(
  db: ISqliteAdapter,
  incoming: TripFolder,
  resolutions: Record<string, DayResolution> = {},
): Promise<void> {
  const existing = await new TripRepository(db).findWithEverything(TRIP)
  if (!existing) throw new Error('The trip is gone.')
  await applyMergePlan(
    computeMergePlan(incoming, existing),
    new Map(Object.entries(resolutions)),
    db,
  )
}

describe('A merge keeps what the incoming file does not mention', () => {
  let app: AppDatabase
  let before: Tables

  beforeEach(async () => {
    app = await openAppDatabase()
    await saveFullSampleTrip(app.db)
    before = await app.tables()
  })

  afterEach(() => vi.unstubAllGlobals())

  it('keeps the bookings when the file has none', async () => {
    await merge(app.db, withoutBookings(readSampleFolder()))

    const after = await app.tables()
    expect(pick(after, UNMENTIONED)).toEqual(pick(before, UNMENTIONED))
  })

  it('keeps links, routes and day pins when the user takes the incoming day', async () => {
    const incoming = changeDay(
      withoutBookings(readSampleFolder()),
      DAY_1,
      (day) => ({ ...day, title: 'A new title' }),
    )
    await merge(app.db, incoming, { [DAY_1]: 'take-incoming' })

    const after = await app.tables()
    expect(after['days'].map((day) => day['title'])).toContain('A new title')
    expect(pick(after, UNMENTIONED)).toEqual(pick(before, UNMENTIONED))
  })
})
