// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  ISqliteAdapter,
  SqliteAdapterRow,
} from '@/shared/db/SqliteAdapter'
import { migrations } from '@/shared/db/migrations'
import { openAppDatabase, readDatabaseFile } from '@test/helpers/app-database'
import type { Snapshot } from '@test/helpers/fake-indexed-db'
import { saveFullSampleTrip } from '@test/helpers/full-sample-trip'

type Tables = Record<string, SqliteAdapterRow[]>

const VERSION = 7
const oldMigrations = migrations.filter(({ version }) => version < VERSION)
const NOW = '2027-01-01'

/** Stops after this migration, so that later ones do not change the result. */
const openMigrated = ({ state }: { state: Snapshot }) =>
  openAppDatabase({
    state,
    migrations: migrations.filter(({ version }) => version <= VERSION),
  })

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

interface Copy {
  readonly table: string
  readonly row: SqliteAdapterRow
}

async function readCopies(db: ISqliteAdapter): Promise<Copy[]> {
  const rows = await db.execute('SELECT * FROM _removed_rows ORDER BY id')
  return rows.map((copy) => ({
    table: String(copy['table_name']),
    row: JSON.parse(String(copy['row'])) as SqliteAdapterRow,
  }))
}

const countRows = (tables: Tables): Record<string, number> =>
  Object.fromEntries(
    Object.entries(tables).map(([name, rows]) => [name, rows.length]),
  )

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
    const app = await openMigrated({ state: start })

    const after = await app.tables()
    expect(withPin(after)).toEqual(healthy)
    expect(
      after['pins'].find((pin) => pin['id'] === 'old-day-pin'),
    ).toMatchObject({ day_id: null, lat: 5, lng: 6, name: 'Keep me' })
    expect(await app.rowsWithoutParent()).toEqual({})
  })

  it('copies each removed row first', async () => {
    const old = await openAppDatabase({
      state: start,
      migrations: oldMigrations,
    })
    const before = await old.tables()
    const app = await openMigrated({ state: start })
    const after = await app.tables()

    const copies = await readCopies(app.db)
    for (const [table, rows] of Object.entries(before)) {
      const kept = new Set(after[table].map((row) => JSON.stringify(row)))
      const gone = rows.filter((row) => !kept.has(JSON.stringify(row)))
      const copied = copies.filter((copy) => copy.table === table)
      expect(copied.map((copy) => copy.row)).toEqual(
        expect.arrayContaining(gone),
      )
      expect(copied, table).toHaveLength(gone.length)
    }
    expect(copies).toHaveLength(LEFT_BEHIND.length + 1)
  })

  it('leaves the rules on', async () => {
    const app = await openMigrated({ state: start })
    expect(await app.db.execute('PRAGMA foreign_keys')).toEqual([
      { foreign_keys: 1 },
    ])
  })

  it('runs once', async () => {
    const first = await openMigrated({ state: start })
    const applied = `SELECT * FROM _migrations WHERE version = ${VERSION}`
    const row = await first.db.execute(applied)

    const up = vi.spyOn(migrations[VERSION - 1], 'up')
    const second = await openMigrated({ state: first.storage.state })
    expect(up).not.toHaveBeenCalled()
    expect(await second.db.execute(applied)).toEqual(row)
    up.mockRestore()
  })

  it('gives the same result when the page dies at any point', async () => {
    const done = await openMigrated({ state: start })
    const states = [start, ...done.storage.commits]
    const expected = await done.tables()

    // One commit for the rows, and one for the list of migrations.
    expect(states).toHaveLength(3)
    for (const state of states) {
      const next = await openMigrated({ state })
      expect(await next.tables()).toEqual(expected)
    }
  })
})

/**
 * The file is from the version before foreign keys (commit 8fe753f). That version
 * imported the made-up trip, merged a changed first day, and then deleted a stop,
 * two bookings and a budget. The test did not add any row without a parent.
 */
describe('The migration on a database of an older version', () => {
  const start = readDatabaseFile('version-6-rows-left-behind.db.gz')

  afterEach(() => vi.unstubAllGlobals())

  const openOld = () =>
    openAppDatabase({ state: start, migrations: oldMigrations })

  it('counts each table before and after', async () => {
    const old = await openOld()
    expect(countRows(await old.tables())).toEqual({
      booking_attachments: 2,
      booking_budget_overrides: 2,
      booking_item_links: 3,
      bookings: 2,
      budget_categories: 3,
      budget_plans: 1,
      days: 8,
      destinations: 3,
      exchange_rate_cache: 1,
      items: 41,
      pins: 3,
      routes: 3,
      trip_tags: 1,
      trips: 2,
    })

    const app = await openMigrated({ state: start })
    expect(countRows(await app.tables())).toEqual({
      booking_attachments: 0,
      booking_budget_overrides: 1,
      booking_item_links: 0,
      bookings: 2,
      budget_categories: 1,
      budget_plans: 1,
      days: 8,
      destinations: 3,
      exchange_rate_cache: 1,
      items: 41,
      pins: 3,
      routes: 2,
      trip_tags: 1,
      trips: 2,
    })
  })

  it('removes only rows whose parent does not exist', async () => {
    const old = await openOld()
    const before = await old.tables()
    const app = await openMigrated({ state: start })
    const after = await app.tables()
    const parents: Record<string, ReadonlyArray<[string, string]>> = {
      booking_attachments: [['booking_id', 'bookings']],
      booking_budget_overrides: [['booking_id', 'bookings']],
      booking_item_links: [
        ['booking_id', 'bookings'],
        ['item_id', 'items'],
      ],
      budget_categories: [['plan_id', 'budget_plans']],
      routes: [
        ['trip_id', 'trips'],
        ['from_item_id', 'items'],
        ['to_item_id', 'items'],
      ],
    }

    for (const [table, rows] of Object.entries(before)) {
      if (table === 'pins') continue
      // The migration also repairs the days of a route. A test below covers that.
      const describeRow = ({ ...row }: SqliteAdapterRow) =>
        JSON.stringify(
          table === 'routes'
            ? { ...row, from_day_id: 0, to_day_id: 0, stale: 0 }
            : row,
        )
      const kept = new Set(after[table].map(describeRow))
      const hasParents = (row: SqliteAdapterRow) =>
        (parents[table] ?? []).every(([column, parent]) =>
          before[parent].some((other) => other['id'] === row[column]),
        )
      for (const row of rows) {
        expect(kept.has(describeRow(row)), JSON.stringify(row)).toBe(
          hasParents(row),
        )
      }
    }
    expect(await app.rowsWithoutParent()).toEqual({})
  })

  it('gives the pin of a replaced day its day back', async () => {
    const old = await openOld()
    const pinBefore = (await old.tables())['pins'].find(
      (pin) => pin['id'] === 'day-pin',
    )
    const app = await openMigrated({ state: start })
    const after = await app.tables()
    const day = after['days'].find((row) => row['date'] === '2027-05-10')

    expect(pinBefore?.['day_id']).not.toBe(day?.['id'])
    expect(after['pins'].find((pin) => pin['id'] === 'day-pin')).toEqual({
      ...pinBefore,
      day_id: day?.['id'],
    })
  })

  it('gives a route the days of its stops and asks for a new one', async () => {
    const old = await openOld()
    const before = (await old.tables())['routes']
    const app = await openMigrated({ state: start })
    const after = await app.tables()
    const find = (rows: SqliteAdapterRow[], id: string) =>
      rows.find((row) => row['id'] === id)
    const day = after['days'].find((row) => row['date'] === '2027-05-10')

    expect(find(after['routes'], 'route-2')).toEqual({
      ...find(before, 'route-2'),
      from_day_id: day?.['id'],
      to_day_id: day?.['id'],
      stale: 1,
    })
    // This route is right, so it stays as it is.
    expect(find(after['routes'], 'other-route')).toEqual(
      find(before, 'other-route'),
    )
  })

  it('loses nothing when the page dies at any point', async () => {
    const done = await openMigrated({ state: start })
    const expected = await done.tables()
    const old = await openOld()
    const untouched = await old.tables()

    for (const state of done.storage.commits) {
      const next = await openMigrated({ state })
      expect(await next.tables()).toEqual(expected)
      expect(await readCopies(next.db)).toHaveLength(10)
    }

    // The write itself fails: the old rows are all still there.
    const failing = await openAppDatabase({
      state: start,
      migrations: oldMigrations,
    })
    failing.storage.failCommit = () => true
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    await expect(migrations[VERSION - 1].up(failing.db)).rejects.toThrow()
    failing.storage.failCommit = () => false
    expect(await failing.tables()).toEqual(untouched)
  })
})
