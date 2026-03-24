import { describe, it, expect } from 'vitest'
import { migrations } from '@/shared/db/migrations/index'

describe('migrations registry', () => {
  it('exports an array', () => {
    expect(Array.isArray(migrations)).toBe(true)
  })

  it('is empty for the foundation (no schema migrations until Epic 1)', () => {
    expect(migrations).toHaveLength(0)
  })
})
