import { describe, expect, it } from 'vitest'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import {
  findDoubleDates,
  planDays,
  type DayContent,
  type PlanDaysInput,
} from '../plan-days'

const day = (
  id: string,
  dayNumber: number,
  date: string,
  more: Partial<PersistedDay> = {},
): PersistedDay => ({
  id,
  trip_id: 'trip',
  format_version: '1.0',
  date: `2027-05-${date}`,
  day_number: dayNumber,
  body: '',
  ...more,
})

const threeDays = [day('a', 1, '10'), day('b', 2, '11'), day('c', 3, '12')]

const content = (stops: string[] = [], pins: string[] = []): DayContent => ({
  withStops: new Set(stops),
  withPins: new Set(pins),
})

const oldRange = { startDate: '2027-05-10', endDate: '2027-05-12' }

/** Applies the plan and returns "number:day of the month:id" for each day. */
function result(
  days: readonly PersistedDay[],
  start: string,
  end: string,
  more: Partial<PlanDaysInput> = {},
): string[] {
  let next = 0
  const plan = planDays(
    {
      tripId: 'trip',
      days,
      content: content(),
      startDate: `2027-05-${start}`,
      endDate: `2027-05-${end}`,
      ...more,
    },
    () => `new-${++next}`,
  )
  const changed = new Map(plan.change.map((entry) => [entry.id, entry]))
  return [
    ...days
      .filter((entry) => !plan.removeIds.includes(entry.id))
      .map((entry) => changed.get(entry.id) ?? entry),
    ...plan.create,
  ]
    .sort((a, b) => a.day_number - b.day_number)
    .map((entry) => `${entry.day_number}:${entry.date.slice(-2)}:${entry.id}`)
}

describe('planDays', () => {
  it('makes one day for each date of a new trip', () => {
    expect(result([], '10', '12')).toEqual([
      '1:10:new-1',
      '2:11:new-2',
      '3:12:new-3',
    ])
  })

  it('changes nothing when the days are right', () => {
    const plan = planDays(
      {
        tripId: 'trip',
        days: threeDays,
        content: content(),
        startDate: '2027-05-10',
        endDate: '2027-05-12',
      },
      () => 'new',
    )
    expect(plan).toEqual({
      create: [],
      change: [],
      removeIds: [],
      movePins: [],
    })
  })

  it('puts new days before the old ones for an earlier start', () => {
    expect(result(threeDays, '08', '12')).toEqual([
      '1:08:new-1',
      '2:09:new-2',
      '3:10:a',
      '4:11:b',
      '5:12:c',
    ])
  })

  it('adds days for a later end', () => {
    expect(result(threeDays, '10', '13').at(-1)).toBe('4:13:new-1')
  })

  it.each([
    ['a later start', '12', '12'],
    ['an earlier end', '10', '10'],
  ])('keeps the used days outside for %s', (_name, start, end) => {
    const used = { content: content(['a'], ['c']), oldRange }
    expect(result(threeDays, start, end, used)).toEqual(['1:10:a', '2:12:c'])
  })

  it('keeps an empty day outside until the person changes the dates', () => {
    expect(result(threeDays, '10', '11')).toHaveLength(3)
    expect(result(threeDays, '10', '11', { oldRange })).toEqual([
      '1:10:a',
      '2:11:b',
    ])
  })

  it('keeps an empty day that was outside before the change', () => {
    const extra = [...threeDays, day('extra', 4, '13')]
    expect(result(extra, '08', '12', { oldRange }).at(-1)).toBe('6:13:extra')
  })

  it.each([
    ['a title', { title: 'Arrive' }],
    ['a text', { body: 'Notes' }],
    ['cities', { cities: ['Lisbon'] }],
    ['an unknown field', { diary: 'x' }],
  ])('counts %s as content', (_name, more) => {
    const days = [...threeDays.slice(0, 2), day('c', 3, '12', more)]
    expect(result(days, '10', '11', { oldRange })).toHaveLength(3)
  })

  it('moves each day when the person moves the whole trip', () => {
    const used = { content: content(['a', 'b', 'c']) }
    expect(result(threeDays, '17', '19', { ...used, moveBy: 7 })).toEqual([
      '1:17:a',
      '2:18:b',
      '3:19:c',
    ])
    // The new dates can overlap the old ones.
    expect(result(threeDays, '11', '13', { ...used, moveBy: 1 })).toEqual([
      '1:11:a',
      '2:12:b',
      '3:13:c',
    ])
  })

  it('leaves the stops on their dates when only the dates of the trip move', () => {
    const used = { content: content(['a']), oldRange }
    expect(result(threeDays, '11', '13', used)).toEqual([
      '1:10:a',
      '2:11:b',
      '3:12:c',
      '4:13:new-1',
    ])
  })

  it('keeps each day without a date, after the days with a date', () => {
    const lost = { ...day('x', 1, ''), date: '' }
    const alsoLost = { ...day('y', 3, ''), date: '' }
    const days = [lost, day('a', 2, '10'), alsoLost, day('b', 4, '12')]
    expect(result(days, '10', '12')).toEqual([
      '1:10:a',
      '2:11:new-1',
      '3:12:b',
      '4::x',
      '5::y',
    ])
    expect(result(days, '11', '13', { moveBy: 1, oldRange })).toEqual([
      '1:11:a',
      '2:12:new-1',
      '3:13:b',
      '4::x',
      '5::y',
    ])
    expect(findDoubleDates(days)).toEqual([])
  })

  describe('repairs the days that an older version made', () => {
    // The trip went from 10-12 May to 8-12 May.
    const broken = [...threeDays, day('d', 4, '11'), day('e', 5, '12')]

    it('removes the empty second days and adds the missing dates', () => {
      expect(result(broken, '08', '12')).toEqual([
        '1:08:new-1',
        '2:09:new-2',
        '3:10:a',
        '4:11:b',
        '5:12:c',
      ])
    })

    it('keeps the day that holds something, also when it is the second one', () => {
      expect(result(broken, '10', '12', { content: content(['d']) })).toEqual([
        '1:10:a',
        '2:11:d',
        '3:12:c',
      ])
    })

    it.each([
      ['a stop', ['b'], ['d'], 'd', 'b'],
      ['only pins too', [], ['b', 'd'], 'd', 'b'],
      ['nothing', [], ['d'], undefined, 'd'],
    ])(
      'moves the pins of one day to the other day, which holds %s',
      (_name, stops, pins, fromId, keptId) => {
        const input = { content: content(stops, pins) }
        expect(result(broken, '10', '12', input)).toEqual([
          '1:10:a',
          `2:11:${keptId}`,
          '3:12:c',
        ])
        const plan = planDays(
          { tripId: 'trip', days: broken, ...oldRange, ...input },
          () => 'new',
        )
        expect(plan.movePins).toEqual(fromId ? [{ fromId, toId: 'b' }] : [])
      },
    )

    it('keeps both days when both hold something', () => {
      const days = result(broken, '10', '12', {
        content: content(['b', 'd']),
      })
      expect(days).toEqual(['1:10:a', '2:11:b', '3:11:d', '4:12:c'])
      expect(findDoubleDates(broken)).toEqual(['2027-05-11', '2027-05-12'])
    })
  })
})
