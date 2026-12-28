import { describe, expect, it } from 'vitest'
import {
  sheetBucketForHeight,
  sheetHeightForBucket,
  startSheetHeight,
} from '../sheet-height'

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

describe('startSheetHeight', () => {
  const phone = { viewportPx: 424, fullPx: 472, tabsPx: 49, remPx: 16 }

  it('gives the sheet a little more than half', () => {
    expect(startSheetHeight(phone)).toBe(233)
  })

  it('keeps two days in sight when half is not enough', () => {
    const small = { ...phone, viewportPx: 260, fullPx: 308 }
    expect(startSheetHeight(small)).toBe(49 + 7 * 16)
  })

  it.each([
    ['on a phone held sideways', { viewportPx: 148, fullPx: 196 }],
    ['with text at 200 percent', { viewportPx: 260, fullPx: 308, remPx: 32 }],
  ])('gives the list the room of the map %s', (_name, change) => {
    const space = { ...phone, ...change }
    expect(startSheetHeight(space)).toBe(space.fullPx)
  })
})
