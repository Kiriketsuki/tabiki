import { describe, it, expect, vi, beforeEach } from 'vitest'
import { BaseRepository } from '@/shared/db/BaseRepository'
import type {
  ISqliteAdapter,
  SqliteAdapterRow,
} from '@/shared/db/SqliteAdapter'

// ---- Test entity --------------------------------------------------------

interface Todo {
  id: string
  title: string
  done: boolean
}

// ---- Concrete subclass under test --------------------------------------

class TodoRepository extends BaseRepository<Todo> {
  readonly tableName = 'todos'

  toRow(entity: Todo): Record<string, unknown> {
    return {
      id: entity.id,
      title: entity.title,
      done: entity.done ? 1 : 0,
    }
  }

  fromRow(row: SqliteAdapterRow): Todo {
    return {
      id: row['id'] as string,
      title: row['title'] as string,
      done: (row['done'] as number) === 1,
    }
  }
}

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

// ---- Tests -------------------------------------------------------------

describe('BaseRepository', () => {
  let adapter: ISqliteAdapter
  let repo: TodoRepository

  const sampleTodo: Todo = { id: 'abc-123', title: 'Write tests', done: false }
  const sampleRow: SqliteAdapterRow = {
    id: 'abc-123',
    title: 'Write tests',
    done: 0,
  }

  beforeEach(() => {
    adapter = makeMockAdapter()
    repo = new TodoRepository(adapter)
  })

  describe('findAll', () => {
    it('issues a SELECT * query for the correct table', async () => {
      vi.mocked(adapter.execute).mockResolvedValue([sampleRow])

      const result = await repo.findAll()

      expect(adapter.execute).toHaveBeenCalledWith('SELECT * FROM todos')
      expect(result).toHaveLength(1)
    })

    it('returns an empty array when the table is empty', async () => {
      vi.mocked(adapter.execute).mockResolvedValue([])

      const result = await repo.findAll()

      expect(result).toEqual([])
    })

    it('maps each row through fromRow', async () => {
      const rows: SqliteAdapterRow[] = [
        { id: '1', title: 'One', done: 1 },
        { id: '2', title: 'Two', done: 0 },
      ]
      vi.mocked(adapter.execute).mockResolvedValue(rows)

      const result = await repo.findAll()

      expect(result).toEqual([
        { id: '1', title: 'One', done: true },
        { id: '2', title: 'Two', done: false },
      ])
    })

    it('returns new objects — not the raw row references', async () => {
      vi.mocked(adapter.execute).mockResolvedValue([sampleRow])

      const [entity] = await repo.findAll()

      expect(entity).not.toBe(sampleRow)
    })
  })

  describe('findById', () => {
    it('queries with a parameterized WHERE clause', async () => {
      vi.mocked(adapter.execute).mockResolvedValue([sampleRow])

      await repo.findById('abc-123')

      expect(adapter.execute).toHaveBeenCalledWith(
        'SELECT * FROM todos WHERE id = ?',
        ['abc-123'],
      )
    })

    it('returns the entity when found', async () => {
      vi.mocked(adapter.execute).mockResolvedValue([sampleRow])

      const result = await repo.findById('abc-123')

      expect(result).toEqual(sampleTodo)
    })

    it('returns null when no row matches', async () => {
      vi.mocked(adapter.execute).mockResolvedValue([])

      const result = await repo.findById('nope')

      expect(result).toBeNull()
    })
  })

  describe('create', () => {
    it('inserts with parameterized values', async () => {
      // First call: INSERT; second call: SELECT by id
      vi.mocked(adapter.execute)
        .mockResolvedValueOnce([]) // INSERT returns no rows
        .mockResolvedValueOnce([sampleRow]) // findById after insert

      await repo.create(sampleTodo)

      const insertCall = vi.mocked(adapter.execute).mock.calls[0]
      const [sql, params] = insertCall
      expect(sql).toMatch(/^INSERT INTO todos/)
      expect(params).toContain('abc-123')
      expect(params).toContain('Write tests')
      expect(params).toContain(0) // done: false → 0
    })

    it('does not mutate the input entity', async () => {
      const original = { ...sampleTodo }
      vi.mocked(adapter.execute)
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([sampleRow])

      await repo.create(sampleTodo)

      expect(sampleTodo).toEqual(original)
    })

    it('returns the entity re-read from storage', async () => {
      const storedRow: SqliteAdapterRow = {
        id: 'abc-123',
        title: 'Write tests',
        done: 0,
      }
      vi.mocked(adapter.execute)
        .mockResolvedValueOnce([]) // INSERT
        .mockResolvedValueOnce([storedRow]) // findById

      const result = await repo.create(sampleTodo)

      expect(result).toEqual(sampleTodo)
      expect(result).not.toBe(sampleTodo)
    })

    it('throws when the entity cannot be found after insert', async () => {
      vi.mocked(adapter.execute)
        .mockResolvedValueOnce([]) // INSERT
        .mockResolvedValueOnce([]) // findById returns nothing

      await expect(repo.create(sampleTodo)).rejects.toThrow('todos')
    })
  })

  describe('update', () => {
    it('issues a parameterized UPDATE', async () => {
      vi.mocked(adapter.execute)
        .mockResolvedValueOnce([]) // UPDATE
        .mockResolvedValueOnce([sampleRow]) // findById

      await repo.update(sampleTodo)

      const updateCall = vi.mocked(adapter.execute).mock.calls[0]
      const [sql, params] = updateCall
      expect(sql).toMatch(/^UPDATE todos SET/)
      expect(sql).toMatch(/WHERE id = \?/)
      // id must appear only as the last WHERE param — not in SET
      expect((params as unknown[]).at(-1)).toBe('abc-123')
    })

    it('does not mutate the input entity', async () => {
      const original = { ...sampleTodo }
      vi.mocked(adapter.execute)
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([sampleRow])

      await repo.update(sampleTodo)

      expect(sampleTodo).toEqual(original)
    })

    it('returns the updated entity', async () => {
      const updatedRow: SqliteAdapterRow = {
        id: 'abc-123',
        title: 'Revised',
        done: 1,
      }
      vi.mocked(adapter.execute)
        .mockResolvedValueOnce([]) // UPDATE
        .mockResolvedValueOnce([updatedRow]) // findById

      const result = await repo.update(sampleTodo)

      expect(result).toEqual({ id: 'abc-123', title: 'Revised', done: true })
    })

    it('throws when the entity cannot be found after update', async () => {
      vi.mocked(adapter.execute)
        .mockResolvedValueOnce([]) // UPDATE
        .mockResolvedValueOnce([]) // findById returns nothing

      await expect(repo.update(sampleTodo)).rejects.toThrow('todos')
    })
  })

  describe('delete', () => {
    it('issues a parameterized DELETE', async () => {
      vi.mocked(adapter.execute).mockResolvedValue([])

      await repo.delete('abc-123')

      expect(adapter.execute).toHaveBeenCalledWith(
        'DELETE FROM todos WHERE id = ?',
        ['abc-123'],
      )
    })

    it('resolves without error when the row does not exist', async () => {
      vi.mocked(adapter.execute).mockResolvedValue([])

      await expect(repo.delete('unknown')).resolves.toBeUndefined()
    })
  })
})
