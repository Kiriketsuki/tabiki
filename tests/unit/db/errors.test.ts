import { describe, it, expect } from 'vitest'
import { ExtraFieldsError } from '@/shared/db/errors'

describe('ExtraFieldsError', () => {
  it('has name "ExtraFieldsError"', () => {
    const error = new ExtraFieldsError('trip', 5000, 4096)
    expect(error.name).toBe('ExtraFieldsError')
  })

  it('includes entity type and byte count in message', () => {
    const error = new ExtraFieldsError('trip', 5000, 4096)
    expect(error.message).toContain('trip')
    expect(error.message).toContain('5000')
    expect(error.message).toContain('4096')
  })

  it('is an instance of Error', () => {
    const error = new ExtraFieldsError('destination', 8000, 4096)
    expect(error).toBeInstanceOf(Error)
  })

  it('is an instance of ExtraFieldsError', () => {
    const error = new ExtraFieldsError('item', 6000, 4096)
    expect(error).toBeInstanceOf(ExtraFieldsError)
  })
})
