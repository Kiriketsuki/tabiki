import { describe, it, expect } from 'vitest'
import {
  ITEM_TYPES,
  FORMAT_VERSION,
  TRIP_STATUSES,
} from '@/lib/trkip-format/constants'

describe('constants', () => {
  it('ITEM_TYPES contains all six types', () => {
    expect(ITEM_TYPES).toEqual([
      'activity',
      'meal',
      'transport',
      'stay',
      'shopping',
      'rest',
    ])
  })

  it('FORMAT_VERSION is "1.0"', () => {
    expect(FORMAT_VERSION).toBe('1.0')
  })

  it('TRIP_STATUSES contains planning, active, completed', () => {
    expect(TRIP_STATUSES).toEqual(['planning', 'active', 'completed'])
  })
})
