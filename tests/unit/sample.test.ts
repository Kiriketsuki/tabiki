import { describe, it, expect } from 'vitest'

describe('sample', () => {
  it('passes a basic assertion', () => {
    expect(1 + 1).toBe(2)
  })

  it('verifies the test environment works', () => {
    expect(typeof window).toBe('object')
  })
})
