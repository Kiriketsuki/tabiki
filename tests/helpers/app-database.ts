import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { vi } from 'vitest'
import type {
  ISqliteAdapter,
  SqliteAdapterRow,
} from '@/shared/db/SqliteAdapter'
import { MigrationRunner, type Migration } from '@/shared/db/MigrationRunner'
import { migrations } from '@/shared/db/migrations'
import { FakeIndexedDb, type Snapshot } from './fake-indexed-db'

/**
 * Opens the database of the app in Node: the real SqliteAdapter and the real
 * SQLite, on a model of IndexedDB. A test then has the same settings as the app.
 * A test that uses this helper needs the "node" environment.
 */

const WASM_PATH = 'node_modules/wa-sqlite/dist/wa-sqlite-async.wasm'
const SQLITE_MODULE = 'wa-sqlite/dist/wa-sqlite-async.mjs'
const SAMPLE_DIR = 'tests/fixtures/portugal-sample'

type ModuleFactory = (options?: object) => Promise<unknown>

export interface AppDatabase {
  readonly db: ISqliteAdapter
  readonly storage: FakeIndexedDb
  /** Returns the rows of each table, without the migration list. */
  tables(): Promise<Record<string, SqliteAdapterRow[]>>
  /** Returns "table: number of rows" for each row without its parent. */
  rowsWithoutParent(): Promise<Record<string, number>>
}

interface OpenOptions {
  readonly state?: Snapshot
  readonly migrations?: readonly Migration[]
}

export async function openAppDatabase(
  options: OpenOptions = {},
): Promise<AppDatabase> {
  const storage = new FakeIndexedDb(options.state)
  for (const [name, value] of Object.entries(storage.globals())) {
    vi.stubGlobal(name, value)
  }
  vi.doMock(SQLITE_MODULE, async () => {
    const actual = await vi.importActual<{ default: ModuleFactory }>(
      SQLITE_MODULE,
    )
    const wasmBinary = readFileSync(WASM_PATH)
    return { default: () => actual.default({ wasmBinary }) }
  })
  const { SqliteAdapter } = await import('@/shared/db/SqliteAdapter')

  const db = new SqliteAdapter()
  await db.init()
  await new MigrationRunner(db).run(options.migrations ?? migrations)

  return {
    db,
    storage,
    async tables() {
      const names = await db.execute(
        `SELECT name FROM sqlite_master
         WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name != '_migrations'
         ORDER BY name`,
      )
      const result: Record<string, SqliteAdapterRow[]> = {}
      for (const { name } of names) {
        const table = String(name)
        result[table] = await db.execute(`SELECT * FROM ${table} ORDER BY 1, 2`)
      }
      return result
    },
    async rowsWithoutParent() {
      const rows = await db.execute('PRAGMA foreign_key_check')
      const result: Record<string, number> = {}
      for (const row of rows) {
        const table = String(row['table'])
        result[table] = (result[table] ?? 0) + 1
      }
      return result
    },
  }
}

export function readSampleFiles(): Map<string, string> {
  return new Map(
    readdirSync(SAMPLE_DIR).map((name) => [
      name,
      readFileSync(join(SAMPLE_DIR, name), 'utf8'),
    ]),
  )
}
