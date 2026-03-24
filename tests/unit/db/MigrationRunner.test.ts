import { describe, it, expect, vi, beforeEach } from 'vitest'
import { MigrationRunner } from '@/shared/db/MigrationRunner'
import type { Migration } from '@/shared/db/MigrationRunner'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'

// ---- Mock adapter factory ----------------------------------------------

function makeMockAdapter(
  overrides: Partial<ISqliteAdapter> = {},
): ISqliteAdapter {
  return {
    init: vi.fn().mockResolvedValue(undefined),
    execute: vi.fn().mockResolvedValue([]),
    executeBatch: vi.fn().mockResolvedValue(undefined),
    getDatabase: vi.fn().mockReturnValue(1),
    ...overrides,
  }
}

// ---- Migration factory -------------------------------------------------

function makeMigration(
  version: number,
  name = `migration_${version}`,
): Migration & {
  up: ReturnType<typeof vi.fn>
  down: ReturnType<typeof vi.fn>
} {
  return {
    version,
    name,
    up: vi.fn().mockResolvedValue(undefined),
    down: vi.fn().mockResolvedValue(undefined),
  }
}

// ---- Tests -------------------------------------------------------------

describe('MigrationRunner', () => {
  let adapter: ISqliteAdapter
  let runner: MigrationRunner

  beforeEach(() => {
    adapter = makeMockAdapter()
    runner = new MigrationRunner(adapter)
  })

  describe('run — migrations table bootstrap', () => {
    it('creates the _migrations table on first run', async () => {
      await runner.run([])

      const firstCall = vi.mocked(adapter.execute).mock.calls[0]
      expect(firstCall[0]).toMatch(/CREATE TABLE IF NOT EXISTS _migrations/)
    })

    it('selects applied versions after ensuring the table exists', async () => {
      await runner.run([])

      const calls = vi
        .mocked(adapter.execute)
        .mock.calls.map(([sql]) => sql.trim())
      const versionQuery = calls.find((s) =>
        s.includes('SELECT version FROM _migrations'),
      )
      expect(versionQuery).toBeDefined()
    })
  })

  describe('run — applying migrations', () => {
    it('calls up() for each pending migration', async () => {
      const m1 = makeMigration(1)
      const m2 = makeMigration(2)

      await runner.run([m1, m2])

      expect(m1.up).toHaveBeenCalledOnce()
      expect(m2.up).toHaveBeenCalledOnce()
    })

    it('applies migrations in ascending version order regardless of input order', async () => {
      const order: number[] = []
      const m1 = {
        ...makeMigration(1),
        up: vi.fn().mockImplementation(() => {
          order.push(1)
        }),
      }
      const m3 = {
        ...makeMigration(3),
        up: vi.fn().mockImplementation(() => {
          order.push(3)
        }),
      }
      const m2 = {
        ...makeMigration(2),
        up: vi.fn().mockImplementation(() => {
          order.push(2)
        }),
      }

      await runner.run([m3, m1, m2])

      expect(order).toEqual([1, 2, 3])
    })

    it('does not call up() for already-applied migrations', async () => {
      // Simulate version 1 already recorded
      vi.mocked(adapter.execute)
        .mockResolvedValueOnce([]) // CREATE TABLE
        .mockResolvedValueOnce([{ version: 1 }]) // SELECT version
        // subsequent calls for recording etc.
        .mockResolvedValue([])

      const m1 = makeMigration(1)
      const m2 = makeMigration(2)

      await runner.run([m1, m2])

      expect(m1.up).not.toHaveBeenCalled()
      expect(m2.up).toHaveBeenCalledOnce()
    })

    it('records each applied migration with version, name, and applied_at', async () => {
      const m1 = makeMigration(1, 'initial_schema')

      await runner.run([m1])

      const recordCall = vi
        .mocked(adapter.execute)
        .mock.calls.find(([sql]) => sql.includes('INSERT INTO _migrations'))
      expect(recordCall).toBeDefined()

      const params = recordCall![1] as unknown[]
      expect(params[0]).toBe(1)
      expect(params[1]).toBe('initial_schema')
      // applied_at should be an ISO 8601 string
      expect(typeof params[2]).toBe('string')
      expect(params[2] as string).toMatch(/^\d{4}-\d{2}-\d{2}T/)
    })

    it("passes the adapter to each migration's up() function", async () => {
      const m1 = makeMigration(1)

      await runner.run([m1])

      expect(m1.up).toHaveBeenCalledWith(adapter)
    })
  })

  describe('run — empty migrations list', () => {
    it('does not throw when there are no migrations', async () => {
      await expect(runner.run([])).resolves.toBeUndefined()
    })

    it('does not insert into _migrations when list is empty', async () => {
      await runner.run([])

      const insertCall = vi
        .mocked(adapter.execute)
        .mock.calls.find(([sql]) => sql.includes('INSERT INTO _migrations'))
      expect(insertCall).toBeUndefined()
    })
  })

  describe('run — error handling', () => {
    it('propagates errors thrown by migration up()', async () => {
      const m1 = makeMigration(1)
      m1.up.mockRejectedValue(new Error('migration failed'))

      await expect(runner.run([m1])).rejects.toThrow('migration failed')
    })

    it('stops processing on first failure — does not run subsequent migrations', async () => {
      const m1 = makeMigration(1)
      const m2 = makeMigration(2)
      m1.up.mockRejectedValue(new Error('m1 failed'))

      await expect(runner.run([m1, m2])).rejects.toThrow('m1 failed')

      expect(m2.up).not.toHaveBeenCalled()
    })

    it('does not record a failed migration', async () => {
      const m1 = makeMigration(1)
      m1.up.mockRejectedValue(new Error('broken'))

      await expect(runner.run([m1])).rejects.toThrow('broken')

      const insertCall = vi
        .mocked(adapter.execute)
        .mock.calls.find(([sql]) => sql.includes('INSERT INTO _migrations'))
      expect(insertCall).toBeUndefined()
    })
  })

  describe('down() — not invoked automatically', () => {
    it('never calls down() during a normal run', async () => {
      const m1 = makeMigration(1)
      const m2 = makeMigration(2)

      await runner.run([m1, m2])

      expect(m1.down).not.toHaveBeenCalled()
      expect(m2.down).not.toHaveBeenCalled()
    })
  })
})
