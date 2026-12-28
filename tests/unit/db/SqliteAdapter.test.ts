import { describe, it, expect, vi, beforeEach } from 'vitest'
import { SqliteAdapter, type SqliteReader } from '@/shared/db/SqliteAdapter'

// ---- Mock dynamic imports -----------------------------------------------
// These must be declared before any imports that might trigger them.
// Vitest hoists vi.mock() calls automatically.

vi.mock('wa-sqlite', () => ({
  Factory: vi.fn(),
}))

vi.mock('wa-sqlite/dist/wa-sqlite-async.mjs', () => ({
  default: vi.fn(),
}))

vi.mock('@/shared/db/vfs/IDBAtomicVFS.js', () => ({
  IDBAtomicVFS: vi.fn(),
}))

// ---- Shared mock sqlite3 handle -----------------------------------------

const mockSqlite3 = {
  vfs_register: vi.fn(),
  open_v2: vi.fn(),
  execWithParams: vi.fn(),
  exec: vi.fn(),
}

// ---- Tests --------------------------------------------------------------

describe('SqliteAdapter', () => {
  beforeEach(async () => {
    vi.clearAllMocks()

    // Reset mock sqlite3 return values for happy path
    mockSqlite3.vfs_register.mockResolvedValue(undefined)
    mockSqlite3.open_v2.mockResolvedValue(1)
    mockSqlite3.execWithParams.mockResolvedValue({ rows: [], columns: [] })
    mockSqlite3.exec.mockResolvedValue(undefined)

    // Configure dynamic import mocks
    const waModule = await import('wa-sqlite')
    vi.mocked(waModule.Factory).mockReturnValue(mockSqlite3 as never)

    const waFactory = await import('wa-sqlite/dist/wa-sqlite-async.mjs')
    vi.mocked(waFactory.default).mockResolvedValue({})

    const { IDBAtomicVFS } = await import('@/shared/db/vfs/IDBAtomicVFS.js')
    vi.mocked(IDBAtomicVFS).mockImplementation(() => ({}) as never)
  })

  // ---- init() -----------------------------------------------------------

  describe('init()', () => {
    it('resolves on happy path', async () => {
      const adapter = new SqliteAdapter()
      await expect(adapter.init()).resolves.toBeUndefined()
    })

    it('is a no-op when called a second time (double-init guard)', async () => {
      const adapter = new SqliteAdapter()
      await adapter.init()
      await adapter.init()

      const waModule = await import('wa-sqlite')
      // Factory is called once during the first init(); the second is skipped
      expect(vi.mocked(waModule.Factory)).toHaveBeenCalledTimes(1)
    })

    it.each([
      ['the engine that boot.js got', Promise.resolve(new ArrayBuffer(8)), 1],
      ['its own engine after a lost signal', Promise.resolve(undefined), 0],
      ['its own engine without boot.js', undefined, 0],
    ])('starts with %s', async (_name, early, count) => {
      const page = globalThis as { tabikiEngine?: Promise<unknown> }
      if (early) page.tabikiEngine = early
      await new SqliteAdapter().init()
      const { default: start } =
        await import('wa-sqlite/dist/wa-sqlite-async.mjs')
      const given = vi.mocked(start).mock.calls.flat().filter(Boolean)
      expect(given).toHaveLength(count)
      // The page does not keep a megabyte that nobody needs again.
      expect(page.tabikiEngine).toBeUndefined()
    })

    it('calls vfs_register and open_v2 during init', async () => {
      const adapter = new SqliteAdapter()
      await adapter.init()

      expect(mockSqlite3.vfs_register).toHaveBeenCalledTimes(1)
      expect(mockSqlite3.open_v2).toHaveBeenCalledWith('trkip.db')
    })

    it('turns the foreign keys of the connection on', async () => {
      const adapter = new SqliteAdapter()
      await adapter.init()

      expect(mockSqlite3.exec).toHaveBeenCalledWith(
        1,
        'PRAGMA foreign_keys = ON',
      )
    })
  })

  // ---- pre-init guards --------------------------------------------------

  describe('pre-init guards', () => {
    it('execute() throws before init()', async () => {
      const adapter = new SqliteAdapter()

      await expect(adapter.execute('SELECT 1')).rejects.toThrow(
        'SqliteAdapter.init() must be awaited before querying.',
      )
    })

    it('executeBatch() throws before init()', async () => {
      const adapter = new SqliteAdapter()

      await expect(adapter.executeBatch([{ sql: 'SELECT 1' }])).rejects.toThrow(
        'SqliteAdapter.init() must be awaited before querying.',
      )
    })

    it('getDatabase() throws before init()', () => {
      const adapter = new SqliteAdapter()

      expect(() => adapter.getDatabase()).toThrow(
        'SqliteAdapter.init() must be awaited before querying.',
      )
    })
  })

  // ---- execute() --------------------------------------------------------

  describe('execute()', () => {
    let adapter: SqliteAdapter

    beforeEach(async () => {
      adapter = new SqliteAdapter()
      await adapter.init()
    })

    it('returns formatted row objects keyed by column name', async () => {
      mockSqlite3.execWithParams.mockResolvedValue({
        rows: [
          ['Alice', 30],
          ['Bob', 25],
        ],
        columns: ['name', 'age'],
      })

      const rows = await adapter.execute('SELECT name, age FROM users')

      expect(rows).toEqual([
        { name: 'Alice', age: 30 },
        { name: 'Bob', age: 25 },
      ])
    })

    it('returns an empty array when no rows match', async () => {
      mockSqlite3.execWithParams.mockResolvedValue({ rows: [], columns: [] })

      const rows = await adapter.execute('SELECT * FROM empty')

      expect(rows).toEqual([])
    })

    it('passes sql and params through to execWithParams', async () => {
      const sql = 'SELECT * FROM trips WHERE id = ?'
      const params = ['trip-42']

      await adapter.execute(sql, params)

      expect(mockSqlite3.execWithParams).toHaveBeenCalledWith(1, sql, params)
    })

    it('passes an empty params array when none are provided', async () => {
      await adapter.execute('SELECT 1')

      const [, , passedParams] = mockSqlite3.execWithParams.mock.calls[0]
      expect(passedParams).toEqual([])
    })
  })

  // ---- executeBatch() ---------------------------------------------------

  describe('executeBatch()', () => {
    let adapter: SqliteAdapter

    beforeEach(async () => {
      adapter = new SqliteAdapter()
      await adapter.init()
      mockSqlite3.exec.mockClear()
    })

    it('wraps statements in BEGIN … COMMIT', async () => {
      await adapter.executeBatch([
        { sql: 'INSERT INTO a VALUES (?)', params: [1] },
        { sql: 'INSERT INTO b VALUES (?)', params: [2] },
      ])

      const execArgs = mockSqlite3.exec.mock.calls.map((c) => c[1])
      expect(execArgs[0]).toBe('BEGIN')
      expect(execArgs[execArgs.length - 1]).toBe('COMMIT')
    })

    it('calls execWithParams for each statement with correct args', async () => {
      const statements = [
        { sql: 'INSERT INTO a VALUES (?)', params: [10] },
        { sql: 'INSERT INTO b VALUES (?)', params: [20] },
      ]

      await adapter.executeBatch(statements)

      expect(mockSqlite3.execWithParams).toHaveBeenCalledTimes(2)
      expect(mockSqlite3.execWithParams).toHaveBeenNthCalledWith(
        1,
        1,
        statements[0].sql,
        [10],
      )
      expect(mockSqlite3.execWithParams).toHaveBeenNthCalledWith(
        2,
        1,
        statements[1].sql,
        [20],
      )
    })

    it('rolls back and rethrows when a statement fails', async () => {
      mockSqlite3.execWithParams.mockRejectedValueOnce(
        new Error('constraint violation'),
      )

      await expect(
        adapter.executeBatch([
          { sql: 'INSERT INTO x VALUES (?)', params: [1] },
        ]),
      ).rejects.toThrow('constraint violation')

      const execArgs = mockSqlite3.exec.mock.calls.map((c) => c[1])
      expect(execArgs).toContain('ROLLBACK')
    })

    it('reports the error of the save when the rollback also fails', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      mockSqlite3.exec.mockImplementation((_db: number, sql: string) => {
        if (sql === 'COMMIT') {
          return Promise.reject(new Error('database or disk is full'))
        }
        if (sql === 'ROLLBACK') {
          return Promise.reject(new Error('no transaction is active'))
        }
        return Promise.resolve()
      })

      await expect(
        adapter.executeBatch([{ sql: 'DELETE FROM old' }]),
      ).rejects.toThrow('database or disk is full')
    })

    it('runs the check inside the transaction and stops when it fails', async () => {
      mockSqlite3.execWithParams.mockResolvedValue({
        rows: [[1]],
        columns: ['n'],
      })
      const check = vi.fn(async (db: SqliteReader) => {
        expect(mockSqlite3.exec).toHaveBeenLastCalledWith(1, 'BEGIN')
        expect(await db.execute('SELECT 1 AS n')).toEqual([{ n: 1 }])
        throw new Error('changed')
      })

      await expect(
        adapter.executeBatch([{ sql: 'DELETE FROM old' }], check),
      ).rejects.toThrow('changed')

      expect(mockSqlite3.execWithParams).toHaveBeenCalledTimes(1)
      expect(mockSqlite3.exec).toHaveBeenLastCalledWith(1, 'ROLLBACK')
    })

    it('does not call COMMIT on error', async () => {
      mockSqlite3.execWithParams.mockRejectedValueOnce(new Error('fail'))

      await expect(
        adapter.executeBatch([{ sql: 'INSERT INTO x VALUES (1)' }]),
      ).rejects.toThrow()

      const execArgs = mockSqlite3.exec.mock.calls.map((c) => c[1])
      expect(execArgs).not.toContain('COMMIT')
    })

    it('uses an empty params array when statement params are omitted', async () => {
      await adapter.executeBatch([{ sql: 'DELETE FROM old' }])

      expect(mockSqlite3.execWithParams).toHaveBeenCalledWith(
        1,
        'DELETE FROM old',
        [],
      )
    })
  })

  // ---- getDatabase() ----------------------------------------------------

  describe('getDatabase()', () => {
    it('returns the raw db handle after init', async () => {
      const adapter = new SqliteAdapter()
      await adapter.init()

      expect(adapter.getDatabase()).toBe(1)
    })
  })
})
