import { describe, expect, it } from 'vitest'
import { requestLimit } from '@/shared/request-limit'

describe('requestLimit', () => {
  it('opens again when the oldest request leaves the window', () => {
    let time = 0
    const limit = requestLimit(2, 60_000, () => time)
    expect(limit.take()).toBe(true)
    time = 10_000
    expect(limit.take()).toBe(true)
    time = 59_999
    expect(limit.take()).toBe(false)
    time = 60_000
    expect(limit.take()).toBe(true)
    // A refused request does not count.
    expect(limit.take()).toBe(false)
  })
})
