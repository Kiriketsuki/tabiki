// @vitest-environment node
import { expect, it } from 'vitest'
import { MigrationRunner } from '@/shared/db/MigrationRunner'
import { migrations } from '@/shared/db/migrations'
import { device, sampleDevice } from '@test/helpers/backup-device'

const SHARE_OBJECTS = `SELECT name FROM sqlite_master WHERE name LIKE 'shares%' ORDER BY name`

// Migration 11 was on the live app before migration 9.
it('adds the shares to a phone that already has a later migration', async () => {
  const { db, sql } = await device()
  const names = await db.execute(SHARE_OBJECTS)
  expect(names).toHaveLength(2)
  sql.exec(`
    DROP TRIGGER shares_after_trip_delete;
    DROP TABLE shares;
    DELETE FROM _migrations WHERE version = 9;
  `)
  await new MigrationRunner(db).run(migrations)
  expect(await db.execute(SHARE_OBJECTS)).toEqual(names)
})

// Migration 11 writes to the trip for each stop that the delete takes away.
it.each(['before', 'after'])(
  'takes one ticket for a deleted trip when migration 9 ran %s migration 11',
  async (order) => {
    const { db, sql } = await sampleDevice()
    if (order === 'after') {
      sql.exec(`
        DROP TRIGGER shares_after_trip_delete;
        DROP TABLE shares;
        DELETE FROM _migrations WHERE version = 9;
      `)
      await new MigrationRunner(db).run(migrations)
    }
    for (const id of ['portugal-sample', 'second']) {
      sql
        .prepare(
          `INSERT INTO shares (id, link_secret, ticket, version, switches, checked_lines, sent, queued, pending)
           VALUES (?, 's', 7, 1, '{}', '[]', '[]', '{}', '{}')`,
        )
        .run(id)
    }
    await db.execute(`DELETE FROM trips WHERE id = 'portugal-sample'`)
    expect(
      await db.execute(
        `SELECT id, ticket, version, queued, pending FROM shares ORDER BY id`,
      ),
    ).toEqual([
      {
        id: 'portugal-sample',
        ticket: 8,
        version: 1,
        queued: null,
        pending: null,
      },
      { id: 'second', ticket: 7, version: 1, queued: '{}', pending: '{}' },
    ])
    expect(await db.execute(`SELECT id FROM trips`)).toEqual([{ id: 'second' }])
    expect(await db.execute(`PRAGMA foreign_key_check`)).toEqual([])
  },
)
