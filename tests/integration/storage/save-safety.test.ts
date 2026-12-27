// @vitest-environment node
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as SQLite from 'wa-sqlite'
import createModule from 'wa-sqlite/dist/wa-sqlite-async.mjs'
import { IDBAtomicVFS } from '@/shared/db/vfs/IDBAtomicVFS.js'
import {
  FakeIndexedDb,
  type FailCommit,
  type Snapshot,
} from '@test/helpers/fake-indexed-db'

// The real SQLite runs on a model of IndexedDB. Each test opens the database in
// the states that a page can leave behind when it dies.

interface Connection {
  query(sql: string): Promise<unknown[][]>
  close(): Promise<void>
}

interface SqliteApi {
  vfs_register(vfs: unknown, makeDefault: boolean): number
  open_v2(name: string): Promise<number>
  execWithParams(
    db: number,
    sql: string,
    params: unknown[],
  ): Promise<{ rows: unknown[][] }>
  close(db: number): Promise<number>
}

const ROW_BYTES = 3500
const SMALL_ROWS = 100
// SQLite keeps 2000 KiB of pages in memory. More rows than this need a journal.
const LARGE_ROWS = 600
const MAX_STATES = 25

const wasmBinary = readFileSync(
  'node_modules/wa-sqlite/dist/wa-sqlite-async.wasm',
)

async function connect(database: FakeIndexedDb): Promise<Connection> {
  for (const [name, value] of Object.entries(database.globals())) {
    vi.stubGlobal(name, value)
  }
  const loadModule = createModule as (options: object) => Promise<unknown>
  const factory = SQLite.Factory as (module: unknown) => unknown
  const sqlite = factory(await loadModule({ wasmBinary })) as SqliteApi
  sqlite.vfs_register(new IDBAtomicVFS('test'), true)
  const db = await sqlite.open_v2('trkip.db')
  return {
    query: async (sql) => (await sqlite.execWithParams(db, sql, [])).rows,
    close: async () => {
      await sqlite.close(db)
    },
  }
}

const insertRows = (count: number): string => `
  WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${count})
  INSERT INTO t SELECT i, 1, zeroblob(${ROW_BYTES}) FROM n`

async function createDatabase(rows: number): Promise<Snapshot> {
  const database = new FakeIndexedDb()
  const connection = await connect(database)
  await connection.query(
    'CREATE TABLE t(id INTEGER PRIMARY KEY, v INT, b BLOB)',
  )
  await connection.query(insertRows(rows))
  await connection.close()
  return database.state
}

/** Opens a state like the next page load does, and describes what it holds. */
async function describeState(state: Snapshot): Promise<string> {
  const connection = await connect(new FakeIndexedDb(state))
  try {
    const [[integrity]] = await connection.query('PRAGMA integrity_check')
    const [[count, low, high]] = await connection.query(
      'SELECT count(*), min(v), max(v) FROM t',
    )
    return `${String(integrity)}: ${String(count)} rows, v ${String(low)} to ${String(high)}`
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  } finally {
    await connection.close()
  }
}

async function describeAll(states: readonly Snapshot[]): Promise<Set<string>> {
  const step = Math.max(1, Math.ceil(states.length / MAX_STATES))
  const results = new Set<string>()
  for (const [index, state] of states.entries()) {
    if (index % step === 0 || index === states.length - 1) {
      results.add(await describeState(state))
    }
  }
  return results
}

/** Saves v = 2 in all rows and returns each state on the way. */
async function saveAll(
  start: Snapshot,
  failCommit: FailCommit = () => false,
): Promise<{ states: Snapshot[]; error: unknown }> {
  const database = new FakeIndexedDb(start)
  const connection = await connect(database)
  database.commits = []
  database.failCommit = failCommit
  let error: unknown = null
  try {
    await connection.query('UPDATE t SET v = 2')
  } catch (caught) {
    error = caught
  }
  const states = [...database.commits, database.state]
  database.failCommit = () => false
  await connection.close()
  return { states, error }
}

describe('save safety of the SQLite file system', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('opens after a stop at any point of the first start', async () => {
    const database = new FakeIndexedDb()
    const connection = await connect(database)
    await connection.query(
      'CREATE TABLE t(id INTEGER PRIMARY KEY, v INT, b BLOB)',
    )
    await connection.close()

    expect(database.commits.length).toBeGreaterThan(5)
    expect(await describeAll(database.commits)).toEqual(
      new Set(['no such table: t', 'ok: 0 rows, v null to null']),
    )
  })

  it('writes a normal save in one transaction', async () => {
    const start = await createDatabase(SMALL_ROWS)
    const { states, error } = await saveAll(start)

    expect(error).toBeNull()
    // One commit, and the final state that saveAll adds.
    expect(states).toHaveLength(2)
    expect(await describeAll(states)).toEqual(
      new Set([`ok: ${SMALL_ROWS} rows, v 2 to 2`]),
    )
  })

  it('keeps all or nothing of a save that needs a journal', async () => {
    const start = await createDatabase(LARGE_ROWS)
    const { states, error } = await saveAll(start)

    expect(error).toBeNull()
    expect(states.length).toBeGreaterThan(100)
    expect(await describeAll(states)).toEqual(
      new Set([
        `ok: ${LARGE_ROWS} rows, v 1 to 1`,
        `ok: ${LARGE_ROWS} rows, v 2 to 2`,
      ]),
    )
  }, 60_000)

  it('changes nothing when the browser refuses a save', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const start = await createDatabase(SMALL_ROWS)
    let refused = 0
    const { states, error } = await saveAll(start, (written) => {
      if (refused > 0 || written.length < 2) return false
      refused += 1
      return true
    })

    expect(refused).toBe(1)
    expect(error).toBeInstanceOf(Error)
    expect(await describeAll(states)).toEqual(
      new Set([`ok: ${SMALL_ROWS} rows, v 1 to 1`]),
    )
  })
})
