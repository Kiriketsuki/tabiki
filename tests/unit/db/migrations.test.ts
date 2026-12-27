import { describe, it, expect } from 'vitest'
import { migrations } from '@/shared/db/migrations/index'

describe('migrations registry', () => {
  it('exports an array', () => {
    expect(Array.isArray(migrations)).toBe(true)
  })

  it('registers schema migrations in ascending order', () => {
    expect(migrations).toHaveLength(12)
    expect(migrations.map((migration) => migration.version)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
    ])
  })
})
