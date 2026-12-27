// @vitest-environment node
import { expect, it } from 'vitest'
import { MigrationRunner } from '@/shared/db/MigrationRunner'
import { migrations } from '@/shared/db/migrations'
import { device } from '@test/helpers/backup-device'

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
