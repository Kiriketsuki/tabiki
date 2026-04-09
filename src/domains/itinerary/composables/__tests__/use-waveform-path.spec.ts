import { describe, expect, it } from 'vitest'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import { buildWaveformModel } from '@/domains/itinerary/composables/use-waveform-path'
import { dayStartMs } from '@/domains/itinerary/stores/trip-viewport-store'

const days: PersistedDay[] = [
  {
    id: 'day-1',
    trip_id: 'trip-1',
    format_version: '1.0',
    date: '2026-04-01',
    day_number: 1,
    body: '',
  },
  {
    id: 'day-2',
    trip_id: 'trip-1',
    format_version: '1.0',
    date: '2026-04-02',
    day_number: 2,
    body: '',
  },
  {
    id: 'day-3',
    trip_id: 'trip-1',
    format_version: '1.0',
    date: '2026-04-03',
    day_number: 3,
    body: '',
  },
]

const itemsByDayId = new Map<string, readonly PersistedItem[]>([
  [
    'day-1',
    [
      {
        id: 'item-1',
        day_id: 'day-1',
        type: 'meal',
        name: 'Breakfast',
        time_start: '08:00',
        time_end: '09:00',
        sort_order: 0,
      },
      {
        id: 'item-2',
        day_id: 'day-1',
        type: 'activity',
        name: 'Morning Walk',
        time_start: '10:30',
        time_end: '12:00',
        sort_order: 1,
      },
    ],
  ],
  [
    'day-2',
    [
      {
        id: 'item-3',
        day_id: 'day-2',
        type: 'activity',
        name: 'Meiji Shrine',
        time_start: '11:00',
        time_end: '13:00',
        sort_order: 0,
      },
      {
        id: 'item-4',
        day_id: 'day-2',
        type: 'activity',
        name: 'Harajuku Walk',
        time_start: '12:00',
        time_end: '14:00',
        sort_order: 1,
      },
      {
        id: 'item-5',
        day_id: 'day-2',
        type: 'meal',
        name: 'Late Lunch',
        time_start: '14:30',
        time_end: '15:30',
        sort_order: 2,
      },
    ],
  ],
  [
    'day-3',
    [
      {
        id: 'item-6',
        day_id: 'day-3',
        type: 'activity',
        name: 'Hot Springs',
        time_start: '09:00',
        time_end: '10:00',
        sort_order: 0,
      },
      {
        id: 'item-7',
        day_id: 'day-3',
        type: 'meal',
        name: 'Dinner',
        time_start: '17:00',
        time_end: '18:00',
        sort_order: 1,
      },
    ],
  ],
])

describe('buildWaveformModel', () => {
  it('returns an empty model when there are no timed items', () => {
    const model = buildWaveformModel({
      days,
      itemsByDayId: new Map([
        [
          'day-1',
          [
            {
              id: 'item-a',
              day_id: 'day-1',
              type: 'stay',
              name: 'Hotel',
              sort_order: 0,
            },
          ],
        ],
      ]),
      width: 960,
      height: 76,
    })

    expect(model.hasWaveform).toBe(false)
    expect(model.ticks).toHaveLength(0)
    expect(model.areaPath).toBe('')
  })

  it('renders a denser day with higher peaks and tick marks for each timed item', () => {
    const model = buildWaveformModel({
      days,
      itemsByDayId,
      width: 960,
      height: 76,
    })

    const dayTwoBand = model.dayBands[1]
    const dayThreeBand = model.dayBands[2]
    const dayTwoPeak = Math.min(
      ...model.samplePoints
        .filter(
          (point) => point.x >= dayTwoBand.startX && point.x <= dayTwoBand.endX,
        )
        .map((point) => point.y),
    )
    const dayThreePeak = Math.min(
      ...model.samplePoints
        .filter(
          (point) =>
            point.x >= dayThreeBand.startX && point.x <= dayThreeBand.endX,
        )
        .map((point) => point.y),
    )

    expect(model.hasWaveform).toBe(true)
    expect(model.ticks).toHaveLength(7)
    expect(dayTwoPeak).toBeLessThan(dayThreePeak)
  })

  it('detects overlap zones and drops back to baseline for large gaps', () => {
    const model = buildWaveformModel({
      days,
      itemsByDayId,
      width: 960,
      height: 76,
    })

    const dayThreeStart = dayStartMs(days[2])
    const gapMidpoint = dayThreeStart + 13 * 3_600_000
    const activeMidpoint = dayThreeStart + 9.5 * 3_600_000

    expect(model.overlapZones).toHaveLength(1)
    expect(model.yForMs(gapMidpoint)).toBeCloseTo(model.baseline, 0)
    expect(model.yForMs(activeMidpoint)).toBeLessThan(model.baseline - 6)
  })

  it('finds the nearest item from x coordinates within the hit zone', () => {
    const model = buildWaveformModel({
      days,
      itemsByDayId,
      width: 960,
      height: 76,
    })

    const breakfastTick = model.ticks[0]

    expect(model.findNearestItemAtX(breakfastTick.x + 8)?.item.name).toBe(
      'Breakfast',
    )
    expect(
      model.findNearestItemAtX(Math.max(0, breakfastTick.x - 30), 10),
    ).toBeNull()
  })

  it('builds a 30-day / 100-item waveform model within 16ms', () => {
    const thirtyDays: PersistedDay[] = Array.from({ length: 30 }, (_, i) => {
      const date = new Date(2026, 3, 1 + i)
      const dateStr = date.toISOString().slice(0, 10)
      return {
        id: `day-${i + 1}`,
        trip_id: 'trip-1',
        format_version: '1.0',
        date: dateStr,
        day_number: i + 1,
        body: '',
      }
    })

    const largeItemsByDayId = new Map<string, readonly PersistedItem[]>()
    let itemCounter = 0

    for (const day of thirtyDays) {
      const items: PersistedItem[] = []
      const count = Math.min(4, 100 - itemCounter)

      for (let j = 0; j < count && itemCounter < 100; j++) {
        const hour = 8 + j * 2
        items.push({
          id: `item-${itemCounter}`,
          day_id: day.id,
          type: 'activity',
          name: `Activity ${itemCounter}`,
          time_start: `${String(hour).padStart(2, '0')}:00`,
          time_end: `${String(hour + 1).padStart(2, '0')}:30`,
          sort_order: j,
        })
        itemCounter++
      }

      if (items.length > 0) {
        largeItemsByDayId.set(day.id, items)
      }
    }

    const iterations = 20
    const times: number[] = []

    for (let i = 0; i < iterations; i++) {
      const start = performance.now()
      buildWaveformModel({
        days: thirtyDays,
        itemsByDayId: largeItemsByDayId,
        width: 2400,
        height: 76,
      })
      times.push(performance.now() - start)
    }

    const median = times.sort((a, b) => a - b)[Math.floor(iterations / 2)]
    expect(median).toBeLessThan(16)
  })
})
