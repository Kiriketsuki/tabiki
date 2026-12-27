// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SqliteAdapterRow } from '@/shared/db/SqliteAdapter'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { BudgetService } from '@/domains/budget/services/BudgetService'
import { ExportService } from '@/domains/trip-data/services/export-service'
import {
  applyMergePlan,
  computeMergePlan,
} from '@/domains/trip-data/services/merge-service'
import { openAppDatabase, type AppDatabase } from '@test/helpers/app-database'
import {
  importService,
  OTHER_TRIP,
  saveFullSampleTrip,
  TRIP,
} from '@test/helpers/full-sample-trip'

type Tables = Record<string, SqliteAdapterRow[]>

const FLIGHT = 'sample-flight-out'
const HOTEL = 'sample-hotel-lisbon'

/** Tables that a trip file leaves out on purpose. A new table is in the test. */
const NOT_IN_THE_FILE: Record<string, string> = {
  routes: 'The app asks for each route again.',
  exchange_rate_cache: 'The app loads the rates again. They are of no trip.',
  plan_snapshots: 'The undo of a quick change belongs to one device.',
  followed_trips:
    'This link holds a secret too. The planner gives it to each person.',
  shares: 'The link holds a secret. A person with the file must not get it.',
}

/** Columns that differ although the content is the same. */
const DIFFERENT_COLUMNS: Record<string, readonly string[]> = {
  // The import is the moment when these rows start on the new device.
  trips: ['created_at', 'updated_at'],
  budget_plans: ['created_at', 'updated_at'],
  booking_budget_overrides: ['updated_at'],
}

/** The import makes new IDs for these rows. This gives each one a fixed name. */
const NAMES: Record<string, (row: SqliteAdapterRow) => unknown> = {
  days: (row) => row['date'],
  destinations: (row) => row['name'],
  budget_plans: (row) => row['trip_id'],
  budget_categories: (row) => row['category'],
}

function comparable(tables: Tables): Tables {
  const names = new Map(
    Object.entries(NAMES).flatMap(([table, nameOf]) =>
      tables[table].map((row) => [
        row['id'],
        `${table}: ${String(nameOf(row))}`,
      ]),
    ),
  )
  return Object.fromEntries(
    Object.entries(tables)
      .filter(([table]) => !(table in NOT_IN_THE_FILE))
      .map(([table, rows]) => [
        table,
        rows
          .map((row) =>
            Object.fromEntries(
              Object.entries(row)
                .filter(([key]) => !DIFFERENT_COLUMNS[table]?.includes(key))
                .map(([key, value]) => [key, names.get(value) ?? value]),
            ),
          )
          .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
      ]),
  )
}

describe('An export and an import', () => {
  let app: AppDatabase

  beforeEach(async () => {
    app = await openAppDatabase()
    await saveFullSampleTrip(app.db)
    await new TripRepository(app.db).delete(OTHER_TRIP)
  })

  afterEach(() => vi.unstubAllGlobals())

  async function exportTrip(from = app): Promise<Map<string, string>> {
    const trips = new TripRepository(from.db)
    const { files } = await new ExportService((slug) =>
      trips.findWithEverything(slug),
    ).exportTrip(TRIP)
    return new Map(files)
  }

  async function importOnNewDevice(files: Map<string, string>) {
    const target = await openAppDatabase()
    const result = await importService(target.db).importTrip(files)
    if (result.status !== 'success') throw new Error(JSON.stringify(result))
    return { target, warnings: result.warnings }
  }

  async function mergeInto(target: AppDatabase, files: Map<string, string>) {
    const result = await importService(target.db).importTrip(files)
    if (result.status !== 'conflict') throw new Error(JSON.stringify(result))
    const { incoming, existing } = result
    const plan = computeMergePlan(incoming, existing)
    await applyMergePlan(plan, new Map(), target.db)
  }

  const choices = async ({ db }: AppDatabase) =>
    db.execute(
      `SELECT booking_id, excluded, override_category
       FROM booking_budget_overrides ORDER BY booking_id`,
    )
  const saved = [{ booking_id: FLIGHT, excluded: 1, override_category: 'misc' }]

  /** Changes the line with the choice of the flight in the trip file. */
  const withChoice = async (choice: string): Promise<Map<string, string>> => {
    const files = await exportTrip()
    const text = files.get('trip.trkip') ?? ''
    const changed = text.replace(
      /^( +)budget:\n(?:\1 +.*\n)+/m,
      choice && `$1budget: ${choice}\n`,
    )
    expect(changed).not.toBe(text)
    return files.set('trip.trkip', changed)
  }

  it('keep the content of each table', async () => {
    const { target, warnings } = await importOnNewDevice(await exportTrip())
    const before = comparable(await app.tables())
    const after = comparable(await target.tables())
    expect(Object.keys(after)).toEqual(Object.keys(before))
    for (const [table, rows] of Object.entries(before)) {
      expect(rows.length, table).toBeGreaterThan(0)
      expect(after[table], table).toEqual(rows)
    }
    expect(warnings).toEqual([])
  })

  it('keep a choice that the person took back', async () => {
    await BudgetService.fromDb(app.db).setBookingOverride({ bookingId: FLIGHT })
    const { target } = await importOnNewDevice(await exportTrip())
    expect(await choices(target)).toEqual([
      { booking_id: FLIGHT, excluded: 0, override_category: null },
    ])
  })

  it.each([
    ['changes the choice', '{ excluded: false, category: food }', [0, 'food']],
    [
      'keeps the part that the file does not hold',
      '{ category: food }',
      [1, 'food'],
    ],
    ['takes back only the category', '{ category: null }', [1, null]],
    ['takes back only the exclusion', '{ excluded: false }', [0, 'misc']],
    ['clears the choice', 'null', undefined],
    ['keeps the saved choice for a file of an older version', '', [1, 'misc']],
  ] as const)('a merge %s', async (_name, choice, expected) => {
    await mergeInto(app, await withChoice(choice))
    expect(await choices(app)).toEqual(
      expected
        ? [
            {
              booking_id: FLIGHT,
              excluded: expected[0],
              override_category: expected[1],
            },
          ]
        : [],
    )
  })

  it('a merge brings a choice to a booking that had none', async () => {
    const { target } = await importOnNewDevice(await exportTrip())
    await BudgetService.fromDb(app.db).setBookingOverride({
      bookingId: HOTEL,
      overrideCategory: 'food',
    })
    await mergeInto(target, await exportTrip())
    expect(await choices(target)).toEqual([
      ...saved,
      { booking_id: HOTEL, excluded: 0, override_category: 'food' },
    ])
  })

  it('leaves out the old copy that an older version saved', async () => {
    await app.db.executeBatch([
      { sql: 'DELETE FROM booking_budget_overrides' },
      {
        sql: `UPDATE bookings SET extra_fields =
                json_set(extra_fields, '$.budget', json('{"excluded":true}'))
              WHERE id = '${FLIGHT}'`,
      },
    ])
    const files = await exportTrip()
    expect(files.get('trip.trkip')).not.toContain('excluded')

    // The next save of the booking also removes it from the database.
    await mergeInto(app, files)
    const rows = await app.db.execute(
      `SELECT extra_fields FROM bookings WHERE id = '${FLIGHT}'`,
    )
    expect(String(rows[0]['extra_fields'])).not.toContain('excluded')
  })

  it.each([
    'yes',
    '{}',
    '{ exclude: true }',
    '{ excluded: 1 }',
    '{ category: cars }',
    '[1]',
  ])('an unreadable choice stays out with a warning: %s', async (choice) => {
    const files = await withChoice(choice)
    const { target, warnings } = await importOnNewDevice(files)
    expect(await choices(target)).toEqual([])
    expect(warnings.map((warning) => warning.message)).toEqual([
      'Tabiki left out 1 entry of the budget that it cannot read.',
    ])
    await mergeInto(app, files)
    expect(await choices(app)).toEqual(saved)
  })
})
