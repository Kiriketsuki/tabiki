import { describe, expect, it } from 'vitest'
import { findMovedStops } from '@/domains/trip-data/services/moved-stops'
import { countText, dayName } from '@/domains/trip-data/services/merge-words'
import type { MergePlan } from '@/domains/trip-data/types/import-types'

interface Stop {
  readonly id: string
  readonly name: string
}
type Days = Readonly<Record<string, readonly Stop[]>>

const stop = (id: string, name = id): Stop => ({ id, name })

function planOf(own: Days, file: Days): MergePlan {
  return {
    existing: {
      days: Object.keys(own).map((date, index) => ({
        id: date,
        date,
        day_number: index + 1,
      })),
      items: Object.entries(own).flatMap(([date, stops]) =>
        stops.map((one, sort_order) => ({ ...one, day_id: date, sort_order })),
      ),
    },
    incoming: {
      days: Object.entries(file).map(([date, items]) => ({ date, items })),
    },
  } as unknown as MergePlan
}

const moves = (own: Days, file: Days) =>
  findMovedStops(planOf(own, file)).map(
    ({ yours, incoming, from, to }) =>
      `${yours.id} ${from} > ${incoming.id} ${to}`,
  )

const [MON, TUE, WED] = ['2027-05-10', '2027-05-11', '2027-05-12']

describe('A moved stop', () => {
  it('has the same ID and the same name on another day', () => {
    expect(
      moves(
        { [MON]: [stop('a', 'Dinner')], [TUE]: [] },
        { [MON]: [], [TUE]: [stop('a', 'Dinner ')] },
      ),
    ).toEqual([`a ${MON} > a ${TUE}`])
  })

  it('is no other stop that uses the same ID', () => {
    expect(
      moves(
        { [MON]: [stop('lunch', 'Lunch')], [TUE]: [] },
        { [MON]: [], [TUE]: [stop('lunch', 'Night market')] },
      ),
    ).toEqual([])
  })

  it('needs the same content when the file does not hold the old day', () => {
    const own = { [MON]: [stop('lunch', 'Lunch')], [TUE]: [] }
    const later = { ...stop('lunch', 'Lunch'), time_start: '23:00' }
    expect(moves(own, { [TUE]: [later] })).toEqual([])
    expect(moves(own, { [MON]: [], [TUE]: [later] })).toHaveLength(1)
    expect(moves(own, { [TUE]: [stop('lunch', 'Lunch')] })).toHaveLength(1)
  })

  it('counts more than a new stop with its name on the old day', () => {
    expect(
      moves(
        { [MON]: [stop('a', 'Dinner')], [TUE]: [] },
        { [MON]: [stop('n', 'Dinner late')], [TUE]: [stop('a', 'Dinner')] },
      ),
    ).toEqual([`a ${MON} > a ${TUE}`])
  })

  it('has the same content with a new ID', () => {
    expect(
      moves(
        { [MON]: [stop('a', 'Dinner')], [TUE]: [] },
        { [MON]: [], [TUE]: [stop('n', 'Dinner')] },
      ),
    ).toEqual([`a ${MON} > n ${TUE}`])
  })

  it('is no stop that comes each day', () => {
    const daily = (prefix: string, dates: string[]): Days =>
      Object.fromEntries(
        dates.map((date) => [date, [stop(prefix + date, 'Breakfast')]]),
      )
    expect(
      moves(daily('own', [MON, TUE]), daily('file', [MON, TUE, WED])),
    ).toEqual([])
  })

  it('is no new stop when the file does not hold the old day', () => {
    expect(
      moves(
        { [MON]: [stop('a', 'Dinner')], [TUE]: [] },
        { [TUE]: [stop('n', 'Dinner')] },
      ),
    ).toEqual([])
  })
})

describe('The words for a moved stop', () => {
  it.each([
    [39, 0, 1, '39 stops are the same. 1 moved to another day.'],
    [
      38,
      1,
      2,
      '38 stops are the same. 1 is different. 2 moved to another day.',
    ],
  ])('count it: %i, %i, %i', (same, different, moved, text) => {
    expect(countText(same, different, moved)).toBe(text)
  })

  it('name a day by its number, or by its date when the trip has no such day', () => {
    const plan = planOf({ [MON]: [], [TUE]: [] }, {})
    expect(dayName(TUE, plan)).toBe('day\u00a02')
    expect(dayName(WED, plan)).toBe('Wed 12 May')
  })
})
