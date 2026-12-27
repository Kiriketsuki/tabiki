// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SqliteAdapterRow } from '@/shared/db/SqliteAdapter'
import { migrations } from '@/shared/db/migrations'
import { openAppDatabase } from '@test/helpers/app-database'
import type { Snapshot } from '@test/helpers/fake-indexed-db'
import { saveFullSampleTrip } from '@test/helpers/full-sample-trip'

type Tables = Record<string, SqliteAdapterRow[]>

const VERSION = 7
const oldMigrations = migrations.filter(({ version }) => version < VERSION)
const NOW = '2027-01-01'

/**
 * Rows that an old version of the app left behind. At least one for each rule of
 * the schema, and also rows whose parent goes in the same migration.
 */
const LEFT_BEHIND = [
  `INSERT INTO destinations VALUES ('x-place', 'gone', 'X', 0, 0, NULL, 0, NULL)`,
  `INSERT INTO trip_tags VALUES ('gone', 'x')`,
  `INSERT INTO days VALUES ('x-day', 'gone', '1.0', '2027-01-01', 1, NULL, NULL, '', NULL)`,
  `INSERT INTO items (id, day_id, type, name, sort_order) VALUES ('x-stop', 'x-day', 'stay', 'X', 0)`,
  `INSERT INTO items (id, day_id, type, name, sort_order) VALUES ('x-stop-2', 'gone', 'stay', 'X', 0)`,
  `INSERT INTO bookings (id, trip_id, type, name, created_at, updated_at)
     VALUES ('x-booking', 'gone', 'generic', 'X', '${NOW}', '${NOW}')`,
  `INSERT INTO booking_item_links VALUES ('x-booking', 'arrive-lisbon')`,
  `INSERT INTO booking_item_links VALUES ('sample-flight-out', 'gone')`,
  `INSERT INTO booking_item_links VALUES ('sample-flight-out', 'x-stop')`,
  `INSERT INTO booking_attachments VALUES ('x-file', 'gone', 'photo', 'x', 'x', 'x', NULL, 1, '${NOW}')`,
  `INSERT INTO booking_budget_overrides VALUES ('gone', 1, NULL, '${NOW}')`,
  `INSERT INTO budget_plans VALUES ('x-plan', 'gone', 'SGD', 1, '${NOW}', '${NOW}')`,
  `INSERT INTO budget_categories VALUES ('x-food', 'x-plan', 'food', 1, 'SGD')`,
  `INSERT INTO budget_categories VALUES ('x-misc', 'gone', 'misc', 1, 'SGD')`,
  ...[
    ['x-route-1', 'gone', 'castle', 'aquarium'],
    ['x-route-2', 'portugal-sample', 'gone', 'castle'],
    ['x-route-3', 'portugal-sample', 'castle', 'gone'],
  ].map(
    ([id, trip, from, to]) =>
      `INSERT INTO routes VALUES ('${id}', '${trip}', '${from}', '${to}', 'd', 'd', 'walk', 0, 1, 1,
         NULL, 'ors', 0, 0, '${NOW}', '${NOW}')`,
  ),
  `INSERT INTO pins VALUES ('x-pin', 'gone', 'user', NULL, NULL, 0, 0, NULL, NULL, NULL, NULL, '${NOW}', '${NOW}')`,
]

/** A pin of a live trip keeps its place on the map and loses the old day. */
const PIN_OF_AN_OLD_DAY = `INSERT INTO pins VALUES ('old-day-pin', 'portugal-sample', 'user', 'gone', NULL,
  5, 6, 'Keep me', NULL, NULL, NULL, '${NOW}', '${NOW}')`

describe('The migration that removes rows without a parent', () => {
  let healthy: Tables
  let start: Snapshot

  beforeEach(async () => {
    const app = await openAppDatabase({ migrations: oldMigrations })
    await saveFullSampleTrip(app.db)
    healthy = await app.tables()
    await app.db.execute('PRAGMA foreign_keys = OFF')
    await app.db.executeBatch(
      [...LEFT_BEHIND, PIN_OF_AN_OLD_DAY].map((sql) => ({ sql })),
    )
    start = app.storage.state
  })

  afterEach(() => vi.unstubAllGlobals())

  const withPin = (tables: Tables): Tables => ({
    ...tables,
    pins: tables['pins'].filter((pin) => pin['id'] !== 'old-day-pin'),
  })

  it('removes those rows and nothing else', async () => {
    const app = await openAppDatabase({ state: start })

    const after = await app.tables()
    expect(withPin(after)).toEqual(healthy)
    expect(
      after['pins'].find((pin) => pin['id'] === 'old-day-pin'),
    ).toMatchObject({ day_id: null, lat: 5, lng: 6, name: 'Keep me' })
    expect(await app.rowsWithoutParent()).toEqual({})
  })

  it('does the same when SQLite ignores the rules', async () => {
    const app = await openAppDatabase({
      state: start,
      migrations: oldMigrations,
    })
    await app.db.execute('PRAGMA foreign_keys = OFF')
    await migrations[VERSION - 1].up(app.db)

    expect(withPin(await app.tables())).toEqual(healthy)
  })

  it('runs once', async () => {
    const first = await openAppDatabase({ state: start })
    const applied = `SELECT * FROM _migrations WHERE version = ${VERSION}`
    const row = await first.db.execute(applied)

    const up = vi.spyOn(migrations[VERSION - 1], 'up')
    const second = await openAppDatabase({ state: first.storage.state })
    expect(up).not.toHaveBeenCalled()
    expect(await second.db.execute(applied)).toEqual(row)
    up.mockRestore()
  })

  it('gives the same result when the page dies at any point', async () => {
    const done = await openAppDatabase({ state: start })
    const states = [start, ...done.storage.commits]
    const expected = await done.tables()

    // One commit for the rows, and one for the list of migrations.
    expect(states).toHaveLength(3)
    for (const state of states) {
      const next = await openAppDatabase({ state })
      expect(await next.tables()).toEqual(expected)
    }
  })
})
