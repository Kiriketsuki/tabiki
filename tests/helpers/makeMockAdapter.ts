import { vi } from 'vitest'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'

export function makeMockAdapter(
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
