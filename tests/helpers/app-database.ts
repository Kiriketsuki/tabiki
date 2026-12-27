import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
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
const DATABASE_DIR = 'tests/fixtures/databases'
const PAGE_SIZE = 4096

type ModuleFactory = (options?: object) => Promise<unknown>

export interface AppDatabase {
  readonly db: ISqliteAdapter
  readonly storage: FakeIndexedDb
  /** Returns the rows of each data table. An internal name starts with "_". */
  tables(): Promise<Record<string, SqliteAdapterRow[]>>
  /** Returns "table: number of rows" for each row without its parent. */
  rowsWithoutParent(): Promise<Record<string, number>>
}

interface OpenOptions {
  readonly state?: Snapshot
  /** Several pages can use one store. */
  readonly storage?: FakeIndexedDb
  readonly migrations?: readonly Migration[]
}

export async function openAppDatabase(
  options: OpenOptions = {},
): Promise<AppDatabase> {
  const storage = options.storage ?? new FakeIndexedDb(options.state)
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
         WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT GLOB '_*'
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

/** Turns a stored database file into the blocks that the browser would hold. */
export function readDatabaseFile(name: string): Snapshot {
  const bytes = gunzipSync(readFileSync(join(DATABASE_DIR, name)))
  const starts = Array.from(
    { length: bytes.length / PAGE_SIZE },
    (_, page) => page * PAGE_SIZE,
  )
  return new Map(
    starts.map((start) => [
      `/trkip.db|${0 - start}`,
      {
        path: '/trkip.db',
        offset: 0 - start,
        data: new Uint8Array(bytes.subarray(start, start + PAGE_SIZE)),
      },
    ]),
  )
}

export function readSampleFiles(): Map<string, string> {
  return new Map(
    readdirSync(SAMPLE_DIR).map((name) => [
      name,
      readFileSync(join(SAMPLE_DIR, name), 'utf8'),
    ]),
  )
}
