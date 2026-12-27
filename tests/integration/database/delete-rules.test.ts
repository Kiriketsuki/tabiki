// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import type {
  ISqliteAdapter,
  SqliteAdapterRow,
} from '@/shared/db/SqliteAdapter'
import { ItemRepository } from '@/domains/itinerary/repositories/ItemRepository'
import { DayRepository } from '@/domains/trip/repositories/DayRepository'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { DestinationRepository } from '@/domains/trip/repositories/DestinationRepository'
import { TripTagRepository } from '@/domains/trip/repositories/TripTagRepository'
import { BookingRepository } from '@/domains/booking/repositories/BookingRepository'
import { BookingAttachmentRepository } from '@/domains/booking/repositories/BookingAttachmentRepository'
import { BookingItemLinkRepository } from '@/domains/booking/repositories/BookingItemLinkRepository'
import { BookingBudgetOverrideRepository } from '@/domains/budget/repositories/BookingBudgetOverrideRepository'
import { BudgetCategoryRepository } from '@/domains/budget/repositories/BudgetCategoryRepository'
import { BudgetPlanRepository } from '@/domains/budget/repositories/BudgetPlanRepository'
import { PinRepository } from '@/domains/map/repositories/PinRepository'
import { RouteRepository } from '@/domains/route/repositories/RouteRepository'
import { mapTripFolder } from '@/domains/trip-data/mappers/type-mapper'
import { buildReplaceStatements } from '@/domains/trip-data/builders/statement-builder'
import { openAppDatabase } from '@test/helpers/app-database'
import {
  readSampleFolder,
  saveFullSampleTrip,
  TRIP,
} from '@test/helpers/full-sample-trip'

type RowCounts = Record<string, number>

interface DeletePlace {
  readonly name: string
  readonly run: (db: ISqliteAdapter) => Promise<unknown>
  /** Rows that the place deletes when SQLite ignores the rules. */
  readonly deletes: RowCounts
  /** Rows without a parent that stay behind then. */
  readonly leaves?: RowCounts
  /** Rows that the rules delete in addition. */
  readonly rulesAlsoDelete?: RowCounts
}

const wholeTrip: RowCounts = {
  booking_attachments: 1,
  booking_budget_overrides: 1,
  booking_item_links: 5,
  bookings: 3,
  budget_categories: 2,
  budget_plans: 1,
  days: 7,
  destinations: 2,
  items: 40,
  pins: 2,
  routes: 2,
  trip_tags: 1,
}

const PLACES: readonly DeletePlace[] = [
  {
    name: 'delete a stop',
    run: (db) => new ItemRepository(db).delete('metro-to-hotel'),
    deletes: { items: 1 },
    leaves: { routes: 2 },
    rulesAlsoDelete: { routes: 2 },
  },
  {
    name: 'delete a stop with a booking',
    run: (db) => new ItemRepository(db).delete('arrive-lisbon'),
    deletes: { items: 1 },
    leaves: { booking_item_links: 1, routes: 1 },
    rulesAlsoDelete: { booking_item_links: 1, routes: 1 },
  },
  {
    name: 'delete a booking',
    run: (db) => new BookingRepository(db).delete('sample-flight-out'),
    deletes: { bookings: 1 },
    leaves: {
      booking_attachments: 1,
      booking_budget_overrides: 1,
      booking_item_links: 1,
    },
    rulesAlsoDelete: {
      booking_attachments: 1,
      booking_budget_overrides: 1,
      booking_item_links: 1,
    },
  },
  {
    name: 'delete a budget',
    run: (db) => new BudgetPlanRepository(db).delete('plan'),
    deletes: { budget_plans: 1 },
    leaves: { budget_categories: 2 },
    rulesAlsoDelete: { budget_categories: 2 },
  },
  {
    name: 'delete a day (no screen does this yet)',
    run: async (db) => {
      const [day] = await new DayRepository(db).findByTripId(TRIP)
      await new DayRepository(db).delete(day.id)
    },
    deletes: { days: 1 },
    // The pin stays and loses its day, so it does not count as deleted.
    leaves: { items: 6, pins: 1 },
    rulesAlsoDelete: { booking_item_links: 2, items: 6, routes: 2 },
  },
  {
    name: 'delete a trip (no screen does this yet)',
    run: (db) => new TripRepository(db).delete(TRIP),
    deletes: { trips: 1 },
    leaves: {
      bookings: 3,
      budget_plans: 1,
      days: 7,
      destinations: 2,
      pins: 2,
      routes: 2,
      trip_tags: 1,
    },
    rulesAlsoDelete: wholeTrip,
  },
  {
    name: 'restore a backup over a trip (buildReplaceStatements)',
    // The backup adds its routes and overrides after these statements. The links
    // of the sample trip come back with its bookings.
    run: (db) => {
      const now = new Date().toISOString()
      const trip = mapTripFolder(readSampleFolder(), now)
      return db.executeBatch(buildReplaceStatements(TRIP, trip))
    },
    deletes: {
      booking_attachments: 1,
      budget_plans: 1,
      pins: 2,
      trip_tags: 1,
    },
    leaves: { budget_categories: 2 },
    rulesAlsoDelete: {
      booking_budget_overrides: 1,
      budget_categories: 2,
      routes: 2,
    },
  },

  // The tables below have no children, so the rules change nothing.
  {
    name: 'replace the links of a booking',
    run: (db) =>
      new BookingItemLinkRepository(db).replaceLinks('sample-flight-out', []),
    deletes: { booking_item_links: 1 },
  },
  {
    name: 'delete an attachment',
    run: (db) => new BookingAttachmentRepository(db).delete('ticket'),
    deletes: { booking_attachments: 1 },
  },
  {
    name: 'replace the destinations of a trip',
    run: (db) => new DestinationRepository(db).replaceForTrip(TRIP, []),
    deletes: { destinations: 2 },
  },
  {
    name: 'replace the tags of a trip',
    run: (db) => new TripTagRepository(db).replaceForTrip(TRIP, []),
    deletes: { trip_tags: 1 },
  },
  {
    name: 'delete the pins of a trip',
    run: (db) => new PinRepository(db).deleteByTripId(TRIP),
    deletes: { pins: 2 },
  },
  {
    name: 'delete routes that are out of date',
    run: (db) => new RouteRepository(db).deleteMany(['route-1', 'route-2']),
    deletes: { routes: 2 },
  },
  {
    name: 'change an allocation of a budget (INSERT OR REPLACE)',
    run: (db) =>
      new BudgetCategoryRepository(db).upsert({
        id: 'plan-food',
        plan_id: 'plan',
        category: 'food',
        allocated_amount: 1,
        currency: 'SGD',
      }),
    deletes: {},
  },
  {
    name: 'change the budget setting of a booking (INSERT OR REPLACE)',
    run: (db) =>
      new BookingBudgetOverrideRepository(db).upsert({
        booking_id: 'sample-flight-out',
        excluded: 0,
        override_category: null,
        updated_at: '',
      }),
    deletes: {},
  },
]

function countDeleted(
  before: Record<string, SqliteAdapterRow[]>,
  after: Record<string, SqliteAdapterRow[]>,
): RowCounts {
  return Object.fromEntries(
    Object.keys(before)
      .map((name): [string, number] => [
        name,
        before[name].length - after[name].length,
      ])
      .filter(([, count]) => count !== 0),
  )
}

const add = (a: RowCounts, b: RowCounts): RowCounts =>
  Object.fromEntries(
    [...new Set([...Object.keys(a), ...Object.keys(b)])].map((name) => [
      name,
      (a[name] ?? 0) + (b[name] ?? 0),
    ]),
  )

describe('What each delete removes', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('runs with the rules on in the app', async () => {
    const { db } = await openAppDatabase()
    expect(await db.execute('PRAGMA foreign_keys')).toEqual([
      { foreign_keys: 1 },
    ])
  })

  it.each(PLACES)(
    '$name',
    async ({ run, deletes, leaves, rulesAlsoDelete }) => {
      for (const rules of ['off', 'on']) {
        const { db, tables, rowsWithoutParent } = await openAppDatabase()
        await db.execute(`PRAGMA foreign_keys = ${rules}`)
        await saveFullSampleTrip(db)
        const before = await tables()

        await run(db)

        const expected =
          rules === 'on' ? add(deletes, rulesAlsoDelete ?? {}) : deletes
        expect(countDeleted(before, await tables()), `rules ${rules}`).toEqual(
          expected,
        )
        expect(await rowsWithoutParent(), `rules ${rules}`).toEqual(
          rules === 'on' ? {} : (leaves ?? {}),
        )
      }
    },
  )
})
