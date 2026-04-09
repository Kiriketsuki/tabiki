import { describe, expect, it } from 'vitest'
import { TransitClassifier } from '@/domains/route/services/TransitClassifier'

describe('TransitClassifier', () => {
  const classifier = new TransitClassifier()

  it.each([
    [500, 'walk'],
    [15_000, 'drive'],
    [800_000, 'flight'],
  ] as const)(
    'classifies %d meters by distance as %s',
    (distance, expectedMode) => {
      expect(classifier.classifyDistance(distance)).toBe(expectedMode)
    },
  )

  it('infers transit mode from transport category', () => {
    expect(
      classifier.inferFromTransportItem({
        id: 'transport-1',
        day_id: 'day-1',
        type: 'transport',
        name: 'JR ride',
        category: 'train',
        sort_order: 1,
      }),
    ).toBe('transit')
  })

  it('infers transit mode from transport name', () => {
    expect(
      classifier.inferFromTransportItem({
        id: 'transport-1',
        day_id: 'day-1',
        type: 'transport',
        name: 'Shinkansen to Kyoto',
        sort_order: 1,
      }),
    ).toBe('transit')
  })

  it('falls back to distance when transport metadata is absent', () => {
    expect(classifier.classify(15_000, [])).toBe('drive')
  })

  it('prefers transport inference over distance', () => {
    expect(
      classifier.classify(800_000, [
        {
          id: 'transport-1',
          day_id: 'day-1',
          type: 'transport',
          name: 'Walking tour transfer',
          sort_order: 1,
        },
      ]),
    ).toBe('walk')
  })
})
