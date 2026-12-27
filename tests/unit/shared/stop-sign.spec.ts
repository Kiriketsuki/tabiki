import { describe, expect, it } from 'vitest'
import { stopSign } from '@/shared/stop-sign'

describe('the sign of a stop', () => {
  it('shows a plane for a flight and the kind of any other stop', () => {
    expect(stopSign({ type: 'transport', category: 'flight' })).toBe('flight')
    expect(stopSign({ type: 'transport', category: 'train' })).toBe('transport')
    expect(stopSign({ type: 'meal' })).toBe('meal')
  })
})
