import { afterEach, describe, expect, it } from 'vitest'

afterEach(() => localStorage.clear())

describe('the storage in a test with a page', () => {
  it('works in each version of Node', () => {
    localStorage.setItem('tabiki.test', 'kept')

    expect(localStorage.getItem('tabiki.test')).toBe('kept')
    expect(localStorage).toBeInstanceOf(Storage)
  })
})
