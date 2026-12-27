// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { MigrationRunner } from '@/shared/db/MigrationRunner'
import { migrations } from '@/shared/db/migrations'
import { findNearTrips } from '@/domains/today/active-trip'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { openAppDatabase, type AppDatabase } from '@test/helpers/app-database'
import { stepByStep } from '@test/helpers/step-by-step'
import {
  OTHER_TRIP,
  saveFullSampleTrip,
  TRIP,
} from '@test/helpers/full-sample-trip'

describe('The start of the app with a saved trip', () => {
  let app: AppDatabase

  beforeEach(async () => {
    app = await openAppDatabase()
    await saveFullSampleTrip(app.db)
  })
  afterEach(() => vi.unstubAllGlobals())

  /** Copies the first trip. A real phone can have many trips. */
  async function addTrips(count: number) {
    for (let index = 0; index < count; index++) {
      const id = `copy-${index}`
      await app.db.executeBatch([
        {
          sql: `INSERT INTO trips SELECT ?, format_version, name, start_date, end_date,
                  home_currency, status, body, extra_fields, created_at, updated_at
                FROM trips WHERE id = '${TRIP}'`,
          params: [id],
        },
        {
          sql: `INSERT INTO destinations SELECT id || ?, ?, name, lat, lng, country,
                  sort_order, extra_fields
                FROM destinations WHERE trip_id = '${TRIP}'`,
          params: [id, id],
        },
      ])
    }
  }

  /** Does the steps of main.ts and of the page with the trips. */
  async function countReads() {
    const next = await openAppDatabase({ state: app.storage.state })
    await findNearTrips(next.db, new Date('2026-01-01'), 'Asia/Singapore')
    const trips = await new TripRepository(next.db).findOverviews()
    return { reads: next.storage.reads, trips }
  }

  it('needs few requests, because each one is slow in Safari', async () => {
    const { reads, trips } = await countReads()
    expect(trips).toHaveLength(2)
    // The lock of the shared trips is text in the schema, and it costs three reads.
    expect(reads).toBeLessThanOrEqual(32)
  })

  it('needs hardly more requests for 20 more trips', async () => {
    const few = await countReads()
    await addTrips(20)
    const many = await countReads()
    expect(many.trips).toHaveLength(22)
    expect(many.reads - few.reads).toBeLessThanOrEqual(10)
  })

  it('writes nothing when no migration is new', async () => {
    const before = app.storage.commits.length
    await new MigrationRunner(app.db).run(migrations)
    expect(app.storage.commits).toHaveLength(before)
  })

  it('takes the migrations of a window that is faster at the first start', async () => {
    const empty = await openAppDatabase({ migrations: [] })
    await empty.db.execute(`DROP TABLE _migrations`)
    // An empty database takes one transaction, and nobody can come between.
    await empty.db.execute(`CREATE TABLE leftover (id TEXT)`)
    const { SqliteAdapter } = await import('@/shared/db/SqliteAdapter')
    const second = new SqliteAdapter()
    await second.init()

    // The second window does its whole start after the first one saw no table.
    const execute = empty.db.execute.bind(empty.db)
    vi.spyOn(empty.db, 'execute').mockImplementationOnce(
      async (sql, params) => {
        expect(sql).toContain('CREATE TABLE')
        await new MigrationRunner(second).run(migrations)
        return execute(sql, params)
      },
    )
    const steps = migrations.map((migration) => ({
      ...migration,
      up: vi.fn(migration.up.bind(migration)),
    }))
    await new MigrationRunner(empty.db).run(steps)

    expect(steps.filter(({ up }) => up.mock.calls.length > 0)).toEqual([])
    await saveFullSampleTrip(empty.db)
    expect(await new TripRepository(second).findOverviews()).toHaveLength(2)
  })

  it('continues after a page that died in the middle of the first start', async () => {
    // Only an older version makes a database in steps.
    const died = await openAppDatabase({ migrations: [] })
    await new MigrationRunner(stepByStep(died.db)).run(migrations.slice(0, 4))
    for (const state of died.storage.commits) {
      const next = await openAppDatabase({ state })
      await saveFullSampleTrip(next.db)
      expect(await new TripRepository(next.db).findOverviews()).toHaveLength(2)
      expect(await next.rowsWithoutParent()).toEqual({})
    }
  })

  describe('the list of trips', () => {
    const overviews = (db: ISqliteAdapter = app.db) =>
      new TripRepository(db).findOverviews()

    it('has the same data as each full trip, in the same order', async () => {
      const repository = new TripRepository(app.db)
      const trips = await repository.findAll()
      const full = await Promise.all(
        trips.map(({ slug }) => repository.findWithEverything(slug)),
      )
      expect(await overviews()).toEqual(
        full.map((trip) => ({
          trip: trip?.trip,
          destinations: trip?.destinations,
          tags: trip?.tags,
        })),
      )
      expect(trips.map(({ id }) => id).sort()).toEqual(
        [OTHER_TRIP, TRIP].sort(),
      )
    })

    it('is empty without a trip', async () => {
      await app.db.execute(`DELETE FROM trips`)
      expect(await overviews()).toEqual([])
    })

    it('sees a change that another window saved', async () => {
      const { SqliteAdapter } = await import('@/shared/db/SqliteAdapter')
      const second = new SqliteAdapter()
      await second.init()
      await overviews()
      await second.execute(`UPDATE trips SET name = 'New' WHERE id = '${TRIP}'`)
      await second.execute(
        `INSERT INTO trip_tags (trip_id, tag) VALUES ('${TRIP}', 'new tag')`,
      )
      const changed = (await overviews()).find(({ trip }) => trip.id === TRIP)
      expect(changed?.trip.name).toBe('New')
      expect(changed?.tags).toContain('new tag')
    })
  })
})
