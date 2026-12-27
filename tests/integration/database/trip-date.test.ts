// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { changeTrip } from '@/domains/itinerary/services/change-trip'
import { scaffoldDays } from '@/domains/itinerary/services/scaffoldDays'
import { ItemRepository } from '@/domains/itinerary/repositories/ItemRepository'
import { RouteRepository } from '@/domains/route/repositories/RouteRepository'
import { DayRepository } from '@/domains/trip/repositories/DayRepository'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import type { Migration } from '@/shared/db/MigrationRunner'
import { migrations } from '@/shared/db/migrations'
import { tripDateMigration } from '@/shared/db/migrations/011-trip-date'
import { openAppDatabase, type AppDatabase } from '@test/helpers/app-database'
import {
  OTHER_TRIP,
  saveFullSampleTrip,
  TRIP,
} from '@test/helpers/full-sample-trip'

const OLD_DATE = '2020-01-01T00:00:00.000Z'

/** Tables of a trip that a person does not edit. A new table is in the test. */
const NO_EDIT: Record<string, string> = {
  routes: 'The app makes the routes by itself.',
  plan_snapshots: 'A row always comes with a change of the stops.',
}

describe('The date of a trip', () => {
  let app: AppDatabase
  let start: number

  beforeEach(async () => {
    app = await openAppDatabase()
    await saveFullSampleTrip(app.db)
    await setOldDates()
    start = Date.now()
  })

  afterEach(() => vi.unstubAllGlobals())

  const setOldDates = () =>
    app.db.execute(`UPDATE trips SET updated_at = '${OLD_DATE}'`)

  async function dates(): Promise<Record<string, string>> {
    const rows = await app.db.execute('SELECT id, updated_at FROM trips')
    return Object.fromEntries(
      rows.map((row) => [String(row['id']), String(row['updated_at'])]),
    )
  }

  /** Only the sample trip has a new date, in the form that the app uses. */
  async function expectNewDate(what: string): Promise<void> {
    const { [TRIP]: date, [OTHER_TRIP]: other } = await dates()
    expect(new Date(date).toISOString(), what).toBe(date)
    expect(Date.parse(date), what).toBeGreaterThanOrEqual(start)
    expect(Date.parse(date), what).toBeLessThanOrEqual(Date.now())
    expect(other, what).toBe(OLD_DATE)
    await setOldDates()
  }

  /** Each table whose rows belong to a trip, with the way to that trip. */
  async function tablesOfATrip(): Promise<Map<string, string>> {
    const links = await app.db.execute(
      `SELECT tables.name AS name, links."from" AS source,
              links."table" AS parent, links."to" AS target
       FROM sqlite_master AS tables
       JOIN pragma_foreign_key_list(tables.name) AS links
       WHERE tables.type = 'table'`,
    )
    const conditions = new Map([['trips', `id = '${TRIP}'`]])
    // A table can point to a table that points to the trip.
    for (let round = 0; round < links.length; round += 1) {
      for (const { name, source, parent, target } of links) {
        const condition = conditions.get(String(parent))
        if (!condition || conditions.has(String(name))) continue
        conditions.set(
          String(name),
          `${String(source)} IN (SELECT ${String(target)} FROM ${String(parent)} WHERE ${condition})`,
        )
      }
    }
    conditions.delete('trips')
    return conditions
  }

  it('changes with each edit in each table of a trip', async () => {
    const tables = await tablesOfATrip()
    expect(tables.size).toBeGreaterThanOrEqual(13)
    for (const [table, condition] of tables) {
      if (table in NO_EDIT) continue
      const rows = await app.db.execute(
        `SELECT rowid AS number, * FROM ${table} WHERE ${condition} LIMIT 1`,
      )
      expect(rows, table).toHaveLength(1)
      const { number, ...row } = rows[0]
      const [column] = Object.keys(row)

      await app.db.execute(
        `UPDATE ${table} SET ${column} = ${column} WHERE rowid = ?`,
        [number],
      )
      await expectNewDate(`${table}: update`)
      // The delete takes other rows along. The rollback brings them back.
      await app.db.execute('BEGIN')
      await app.db.execute(`DELETE FROM ${table} WHERE rowid = ?`, [number])
      await expectNewDate(`${table}: delete`)
      await app.db.execute(
        `INSERT INTO ${table} (${Object.keys(row).join(', ')})
         VALUES (${Object.keys(row)
           .map(() => '?')
           .join(', ')})`,
        Object.values(row),
      )
      await expectNewDate(`${table}: insert`)
      await app.db.execute('ROLLBACK')
    }
  })

  it.each(Object.entries(NO_EDIT))(
    'stays after a change in %s. %s',
    async (table) => {
      if (table === 'plan_snapshots') {
        await app.db.execute(
          `INSERT INTO plan_snapshots VALUES ('${TRIP}', 'undo', '', '', '', '')`,
        )
      } else {
        await app.db.execute(`UPDATE ${table} SET stale = 1`)
      }
      await app.db.execute(`DELETE FROM ${table}`)
      expect((await dates())[TRIP]).toBe(OLD_DATE)
    },
  )

  it('changes when a person edits a stop in the app', async () => {
    const items = new ItemRepository(app.db)
    const stop = await items.findById('metro-to-hotel')
    if (!stop) throw new Error('The stop is gone.')
    await items.update({ ...stop, name: 'Tram to the hotel' })
    await expectNewDate('stop')
  })

  it('stays when the app repairs the days by itself', async () => {
    await app.db.execute(
      `DELETE FROM days WHERE trip_id = '${TRIP}' AND day_number = 7`,
    )
    await setOldDates()
    const range = { startDate: '2027-05-10', endDate: '2027-05-16' }
    const days = new DayRepository(app.db)
    const { changed } = await scaffoldDays({ tripId: TRIP, ...range }, days)
    expect(changed).toBe(true)
    expect((await dates())[TRIP]).toBe(OLD_DATE)
  })

  it('stays when a route lookup finds the coordinates of a stop', async () => {
    const items = new ItemRepository(app.db)
    const stops = await Promise.all(
      ['arrive-lisbon', 'metro-to-hotel'].map(async (id) => {
        const stop = await items.findById(id)
        if (!stop) throw new Error('The stop is gone.')
        return stop
      }),
    )
    const found = {
      ...stops[1],
      location: { name: 'Hotel', lat: 38.7, lng: -9.1 },
    }
    const routes = new RouteRepository(app.db)
    const route = await routes.findById('route-1')
    await routes.saveComputed('route-1', route, stops, [found])
    expect((await items.findById('metro-to-hotel'))?.location?.lat).toBe(38.7)
    expect((await dates())[TRIP]).toBe(OLD_DATE)

    await routes.saveComputed('route-1', null, [stops[0], found], [found])
    expect(await routes.findById('route-1')).toBeNull()
    expect((await dates())[TRIP]).toBe(OLD_DATE)
  })

  it('a route alone never writes to the trip, because it can be read-only', async () => {
    await app.db.execute(
      `CREATE TRIGGER locked BEFORE UPDATE ON trips
       BEGIN SELECT RAISE(ABORT, 'This trip is read-only'); END`,
    )
    const items = new ItemRepository(app.db)
    const stop = await items.findById('arrive-lisbon')
    const routes = new RouteRepository(app.db)
    const route = await routes.findById('route-1')
    if (!stop || !route) throw new Error('The sample changed.')
    await routes.saveComputed('route-1', { ...route, stale: true }, [stop], [])
    expect((await routes.findById('route-1'))?.stale).toBe(true)
  })

  it('changes when the person changes the dates of the trip', async () => {
    const trip = await new TripRepository(app.db).findById(TRIP)
    if (!trip) throw new Error('The trip is gone.')
    await changeTrip(app.db, { ...trip, end_date: '2027-05-18' }, trip)
    await expectNewDate('dates')
  })

  it('does not stop the delete of a trip', async () => {
    await new TripRepository(app.db).delete(TRIP)
    expect(await dates()).toEqual({ [OTHER_TRIP]: OLD_DATE })
    expect(await app.rowsWithoutParent()).toEqual({})
  })

  it('can go back to the version before', async () => {
    await tripDateMigration.down(app.db)
    await app.db.execute(`DELETE FROM pins`)
    expect((await dates())[TRIP]).toBe(OLD_DATE)
  })
})

describe('Migration 11 works before and after 9 and 10', () => {
  afterEach(() => vi.unstubAllGlobals())

  /** Stands for a migration of another feature that adds a table. */
  const other = (version: number): Migration => ({
    version,
    name: `other_${version}`,
    up: (db) =>
      db
        .execute(
          `CREATE TABLE IF NOT EXISTS other_${version} (
             trip_id TEXT PRIMARY KEY REFERENCES trips(id) ON DELETE CASCADE)`,
        )
        .then(() => undefined),
    down: () => Promise.resolve(),
  })
  const upTo8 = migrations.filter(({ version }) => version <= 8)
  const all = [...upTo8, other(9), other(10), tripDateMigration]

  it.each([
    ['a new phone runs 9, 10, 11', [all]],
    [
      'a phone that updates in between runs 11, 9, 10',
      [upTo8, [...upTo8, tripDateMigration], all],
    ],
  ])('%s', async (_name, updates) => {
    let app = await openAppDatabase({ migrations: updates[0] })
    for (const list of updates.slice(1)) {
      app = await openAppDatabase({
        state: app.storage.state,
        migrations: list,
      })
    }
    const applied = await app.db.execute(
      'SELECT version FROM _migrations ORDER BY version',
    )
    expect(applied.map((row) => row['version'])).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11,
    ])

    await saveFullSampleTrip(app.db)
    await app.db.execute(`UPDATE trips SET updated_at = '${OLD_DATE}'`)
    for (const table of ['other_9', 'other_10']) {
      await app.db.execute(`INSERT INTO ${table} VALUES ('${TRIP}')`)
    }
    const read = () =>
      app.db.execute(`SELECT updated_at FROM trips WHERE id = '${TRIP}'`)
    expect(await read()).toEqual([{ updated_at: OLD_DATE }])
    await app.db.execute(`DELETE FROM pins WHERE trip_id = '${TRIP}'`)
    expect(await read()).not.toEqual([{ updated_at: OLD_DATE }])
  })
})
