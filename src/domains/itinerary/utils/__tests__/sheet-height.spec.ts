import { describe, expect, it } from 'vitest'
import { sheetBucketForHeight, sheetHeightForBucket } from '../sheet-height'

describe('sheet-height helpers', () => {
  it.each([
    [64, 1000, 'peek'],
    [200, 1000, 'peek'],
    [201, 1000, 'half'],
    [749, 1000, 'half'],
    [750, 1000, 'full'],
    [900, 1000, 'full'],
  ] as const)(
    'maps %ipx in a %ipx viewport to %s bucket',
    (height, viewport, expectedBucket) => {
      expect(sheetBucketForHeight(height, viewport)).toBe(expectedBucket)
    },
  )

  it('maps persisted buckets back to representative heights', () => {
    expect(sheetHeightForBucket('peek', 1000)).toBe(96)
    expect(sheetHeightForBucket('half', 1000)).toBe(550)
    expect(sheetHeightForBucket('full', 1000)).toBe(1000)
  })
})
