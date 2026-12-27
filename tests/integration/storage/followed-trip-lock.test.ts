// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import * as SQLite from 'wa-sqlite'
import createModule from 'wa-sqlite/dist/wa-sqlite-async.mjs'
import { MigrationRunner } from '@/shared/db/MigrationRunner'
import { migrations } from '@/shared/db/migrations'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'

// The unit tests of the lock use the SQLite of Node. This one uses the SQLite that
// runs in the browser, because the lock depends on triggers.

interface SqliteApi {
  open_v2(name: string): Promise<number>
  execWithParams(
    db: number,
    sql: string,
    params: unknown[],
  ): Promise<{ rows: unknown[][]; columns: string[] }>
}

async function openDatabase(): Promise<ISqliteAdapter> {
  const wasmBinary = readFileSync(
    'node_modules/wa-sqlite/dist/wa-sqlite-async.wasm',
  )
  const loadModule = createModule as (options: object) => Promise<unknown>
  const factory = SQLite.Factory as (module: unknown) => unknown
  const sqlite = factory(await loadModule({ wasmBinary })) as SqliteApi
  const db = await sqlite.open_v2(':memory:')
  const execute: ISqliteAdapter['execute'] = async (sql, params = []) => {
    const { rows, columns } = await sqlite.execWithParams(db, sql, params)
    return rows.map((row) =>
      Object.fromEntries(columns.map((name, index) => [name, row[index]])),
    )
  }
  return {
    init: () => Promise.resolve(),
    getDatabase: () => db,
    execute,
    async executeBatch(statements) {
      await execute('BEGIN')
      try {
        for (const { sql, params } of statements) await execute(sql, params)
        await execute('COMMIT')
      } catch (error) {
        await execute('ROLLBACK')
        throw error
      }
    },
  }
}

describe('the lock of a followed trip in the SQLite of the browser', () => {
  it('refuses a change and leaves the own trips alone', async () => {
    const db = await openDatabase()
    await new MigrationRunner(db).run(migrations)
    const insert = (id: string) =>
      db.execute(
        `INSERT INTO trips (id, format_version, name, start_date, end_date, home_currency, created_at, updated_at)
         VALUES (?, '1.0', 'Trip', '2027-05-10', '2027-05-16', 'EUR', '', '')`,
        [id],
      )
    await insert('own')
    await insert('followed')
    await db.execute(
      `INSERT INTO followed_trips (id, link_secret, version, checked_at) VALUES ('followed', 's', 1, '')`,
    )
    for (const sql of [
      `UPDATE trips SET name = 'x' WHERE id = 'followed'`,
      `DELETE FROM trips WHERE id = 'followed'`,
      `INSERT INTO days (id, trip_id, format_version, date, day_number) VALUES ('d', 'followed', '1.0', '2027-05-10', 1)`,
    ]) {
      await expect(db.execute(sql)).rejects.toThrow('read-only')
    }
    await db.execute(`UPDATE trips SET name = 'Mine' WHERE id = 'own'`)
    expect(await db.execute(`SELECT id, name FROM trips ORDER BY id`)).toEqual([
      { id: 'followed', name: 'Trip' },
      { id: 'own', name: 'Mine' },
    ])
  })
})
