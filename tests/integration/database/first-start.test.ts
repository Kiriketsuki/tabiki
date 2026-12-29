// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { MigrationRunner } from '@/shared/db/MigrationRunner'
import { migrations } from '@/shared/db/migrations'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { openAppDatabase } from '@test/helpers/app-database'
import { FakeIndexedDb } from '@test/helpers/fake-indexed-db'
import { stepByStep } from '@test/helpers/step-by-step'
import { saveFullSampleTrip } from '@test/helpers/full-sample-trip'

/** Opens a database that never existed, as the first start of a new phone does. */
async function openEmpty() {
  // This call puts the real SQLite into the test. Its own database stays unused.
  await openAppDatabase({ migrations: [] })
  const storage = new FakeIndexedDb()
  for (const [name, value] of Object.entries(storage.globals())) {
    vi.stubGlobal(name, value)
  }
  const { SqliteAdapter } = await import('@/shared/db/SqliteAdapter')
  const db = new SqliteAdapter()
  await db.init()
  return { db, storage }
}

const everythingIn = async (db: ISqliteAdapter) => ({
  schema: await db.execute(
    `SELECT type, name, tbl_name, sql FROM sqlite_master ORDER BY type, name`,
  ),
  versions: await db.execute(
    `SELECT version, name FROM _migrations ORDER BY version`,
  ),
  removed: await db.execute(`SELECT * FROM _removed_rows`),
  protectsLinks: await db.execute(`PRAGMA foreign_keys`),
})

describe('The first start on a new phone', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('makes exactly the same database as one step after the other', async () => {
    const slow = await openEmpty()
    await new MigrationRunner(stepByStep(slow.db)).run(migrations)
    const old = await everythingIn(slow.db)
    expect(old.schema.length).toBeGreaterThan(50)

    const fast = await openEmpty()
    await new MigrationRunner(fast.db).run(migrations)
    expect(await everythingIn(fast.db)).toEqual(old)
    await saveFullSampleTrip(fast.db)
    expect(await fast.db.execute(`PRAGMA foreign_key_check`)).toEqual([])
  })

  it('needs few reads and one transaction, because WebKit is slow at each', async () => {
    const app = await openEmpty()
    app.storage.reads = 0
    const execute = vi.spyOn(app.db, 'execute')
    const transaction = vi.spyOn(app.db, 'transaction')
    await new MigrationRunner(app.db).run(migrations)
    expect(app.storage.reads).toBeLessThanOrEqual(20)
    expect(execute).not.toHaveBeenCalled()
    expect(transaction).toHaveBeenCalledTimes(1)
  })

  it('leaves nothing or everything when the page dies at any point', async () => {
    const app = await openEmpty()
    const before = app.storage.state
    app.storage.commits = []
    await new MigrationRunner(app.db).run(migrations)
    const full = await everythingIn(app.db)

    const { SqliteAdapter } = await import('@/shared/db/SqliteAdapter')
    for (const state of [before, ...app.storage.commits]) {
      const next = await openAppDatabase({ state, migrations: [] })
      // Without a migration to run, this opens the database and changes no table.
      const looked = await next.db.execute(`SELECT version FROM _migrations`)
      expect([0, migrations.length]).toContain(looked.length)

      // The real next start opens the same state and must end with everything.
      await openAppDatabase({ state })
      const db = new SqliteAdapter()
      await db.init()
      await new MigrationRunner(db).run(migrations)
      expect(await everythingIn(db)).toEqual(full)
    }
  }, 30_000)

  it('leaves an empty database when the phone is full, and works later', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const app = await openEmpty()
    app.storage.failCommit = (written) => written.length > 0
    await expect(new MigrationRunner(app.db).run(migrations)).rejects.toThrow()

    app.storage.failCommit = () => false
    expect(await app.db.execute(`SELECT name FROM sqlite_master`)).toEqual([])

    await new MigrationRunner(app.db).run(migrations)
    await saveFullSampleTrip(app.db)
    expect(await new TripRepository(app.db).findOverviews()).toHaveLength(2)
  })

  it('works when two windows start at the same moment', async () => {
    const app = await openEmpty()
    const { SqliteAdapter } = await import('@/shared/db/SqliteAdapter')
    const second = new SqliteAdapter()
    await second.init()
    const up = vi.fn()
    const counted = migrations.map((migration) => ({
      ...migration,
      up: (db: ISqliteAdapter) => {
        up(migration.version)
        return migration.up(db)
      },
    }))
    await Promise.all(
      [app.db, second].map((db) => new MigrationRunner(db).run(counted)),
    )
    expect(up).toHaveBeenCalledTimes(migrations.length)
    await saveFullSampleTrip(app.db)
    expect(await new TripRepository(second).findOverviews()).toHaveLength(2)
  })

  it('skips data-repair SQL on a brand-new empty database', async () => {
    const app = await openEmpty()
    const baseTx = app.db.transaction!.bind(app.db)
    const executed: string[] = []
    vi.spyOn(app.db, 'transaction').mockImplementation((run) =>
      baseTx((reader) =>
        run({
          execute: (sql, params) => {
            executed.push(sql)
            return reader.execute(sql, params)
          },
        }),
      ),
    )

    await new MigrationRunner(app.db).run(migrations)

    expect(
      executed.filter((sql) => sql.includes('PRAGMA table_info')),
    ).toHaveLength(0)
    expect(
      executed.filter((sql) => sql.includes('INSERT INTO _removed_rows')),
    ).toHaveLength(0)
    expect(
      executed.filter((sql) => sql.includes('WITH duplicate_days')),
    ).toHaveLength(0)
    expect(
      executed.filter((sql) => sql.includes('UPDATE routes SET stale = 1')),
    ).toHaveLength(0)
  })

  it('keeps the steps of today for a database that has a table', async () => {
    const app = await openEmpty()
    await new MigrationRunner(app.db).run(migrations.slice(0, 5))
    app.storage.commits = []
    await new MigrationRunner(app.db).run(migrations)
    // Each of the other migrations has a commit of its own for its record.
    expect(app.storage.commits.length).toBeGreaterThanOrEqual(
      migrations.length - 5,
    )
  })
})
