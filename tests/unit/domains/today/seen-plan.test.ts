import { describe, expect, it } from 'vitest'
import { changeWords } from '@/domains/today/change-words'
import { planAfterSeen, planChanges, planOf } from '@/domains/today/seen-plan'
import type { Comparison, SeenStop } from '@/domains/today/seen-plan'
import type { TodayTrip } from '@/domains/today/timeline'
import { instantAt } from '@/shared/clock'
import { changeItem, removeItems, sampleTrip } from '@test/helpers/sample-trip'

const ZONE = 'Europe/Lisbon'
const TODAY = '2027-05-14'
const DATES = [TODAY, '2027-05-15']
const sample = sampleTrip()
const idOf = (name: string): string => {
  const item = sample.items.find((candidate) => candidate.name === name)
  if (!item) throw new Error(`No stop ${name}`)
  return item.id
}
const CHECK_IN = idOf('Check in at Sample House Porto')
const TILES = idOf('Tile hall at São Bento Station')
const TOWER = idOf('Climb the Clérigos Tower')
const DINNER = idOf('Dinner on the riverfront')

function compare(
  seen: readonly SeenStop[],
  after: TodayTrip,
  dates: readonly string[] = DATES,
  time = '10:00',
): Comparison {
  return {
    seen,
    plan: planOf(after, ZONE),
    bookingIds: new Set(after.bookings?.map(({ id }) => id)),
    dates,
    now: instantAt(dates[0], time, ZONE),
  }
}
const wordsOf = (comparison: Comparison): readonly string[] =>
  planChanges(comparison)
    .map((one) => changeWords(one, comparison.dates[0]))
    .map(({ main, rest }) => main + rest)

/** The lines on day 5 at 10:00, when the plan was `before` at the last look. */
function linesOf(
  after: TodayTrip,
  before: TodayTrip = sample,
  time = '10:00',
): readonly string[] {
  return wordsOf(compare(planOf(before, ZONE), after, DATES, time))
}
const change = (id: string, fields: Parameters<typeof changeItem>[2]) =>
  changeItem(sample, id, fields)

describe('the changes of a shared plan', () => {
  it('names the new time and the old one', () => {
    expect(linesOf(change(CHECK_IN, { time_start: '14:00' }))).toEqual([
      'Check in at Sample House Porto: 14:00, was 13:30.',
    ])
  })

  it('has words for a skipped, a removed and a returned stop', () => {
    const skipped = change(TILES, { skipped: true })
    expect(linesOf(skipped)).toEqual([
      'Skipped: Tile hall at São Bento Station.',
    ])
    expect(linesOf(sample, skipped)).toEqual([
      'Back in the plan: Tile hall at São Bento Station, 14:15.',
    ])
    expect(linesOf(removeItems(sample, [TILES]))).toEqual([
      'Removed: Tile hall at São Bento Station.',
    ])
    // It was out of the plan already, so nobody misses it.
    expect(linesOf(removeItems(sample, [TILES]), skipped)).toEqual([])
  })

  it('has words for a new stop and a new place', () => {
    expect(linesOf(sample, removeItems(sample, [TOWER]))).toEqual([
      'New: Climb the Clérigos Tower, 15:00.',
    ])
    const location = { name: 'Café', address: 'Rua do Exemplo 12, Porto' }
    expect(linesOf(change(DINNER, { location }))).toEqual([
      'New place: Dinner on the riverfront, Rua do Exemplo 12, Porto.',
    ])
  })

  it('puts a lost stop first, and then the largest move', () => {
    const small = changeItem(sample, CHECK_IN, { time_start: '13:45' })
    const large = changeItem(small, DINNER, { time_start: '20:30' })
    const lost = changeItem(large, TOWER, { skipped: true })
    expect(linesOf(lost)).toEqual([
      'Skipped: Climb the Clérigos Tower.',
      'Dinner on the riverfront: 20:30, was 19:30.',
      'Check in at Sample House Porto: 13:45, was 13:30.',
    ])
  })

  it('puts today first, and names the day of tomorrow', () => {
    const [tomorrow] = sample.items.filter(
      ({ day_id, time_start }) =>
        time_start &&
        sample.days.find(({ id }) => id === day_id)?.date === DATES[1],
    )
    const both = changeItem(
      changeItem(sample, tomorrow.id, { skipped: true }),
      CHECK_IN,
      { time_start: '13:45' },
    )
    expect(linesOf(both)).toEqual([
      'Check in at Sample House Porto: 13:45, was 13:30.',
      `Sat 15 May, Skipped: ${tomorrow.name}.`,
    ])
  })

  it('follows a stop that goes to another day', () => {
    const day = sample.days.find(({ date }) => date === '2027-05-16')
    expect(linesOf(change(DINNER, { day_id: day?.id }))).toEqual([
      'Sun 16 May, Dinner on the riverfront: 19:30, was Fri 14 May, 19:30.',
    ])
  })

  it('names a stop that loses its time', () => {
    expect(
      linesOf(change(CHECK_IN, { time_start: undefined, time_end: undefined })),
    ).toEqual(['Check in at Sample House Porto: any time, was 13:30.'])
  })

  it('says nothing about a note, a price, a name or the order', () => {
    const quiet = change(CHECK_IN, {
      notes: 'Ring twice',
      cost_amount: 12,
      name: 'Hotel',
      sort_order: 99,
    })
    expect(linesOf(quiet)).toEqual([])
  })

  it('says nothing about a past day, a far day or a stop that is over', () => {
    const past = sample.days.find(({ date }) => date === '2027-05-13')
    const far = sample.days.find(({ date }) => date === '2027-05-16')
    for (const day of [past, far]) {
      const [stop] = sample.items.filter(({ day_id }) => day_id === day?.id)
      expect(linesOf(change(stop.id, { skipped: true }))).toEqual([])
    }
    const moved = change(CHECK_IN, { time_start: '14:00' })
    expect(linesOf(moved, sample, '15:00')).toEqual([])
  })
})

describe('a tap on "Seen"', () => {
  const LATER = ['2027-05-15', '2027-05-16']
  const FAR = sample.items.find(
    ({ day_id, time_start }) =>
      time_start &&
      sample.days.find(({ id }) => id === day_id)?.date === '2027-05-16',
  )!
  /** Reads the first lines on day 5, and then looks at the plan on day 6. */
  function nextDay(after: TodayTrip, lines = 3, before: TodayTrip = sample) {
    const today = compare(planOf(before, ZONE), after)
    const readIds = new Set(
      planChanges(today)
        .slice(0, lines)
        .map(({ now }) => now.id),
    )
    const seen = planAfterSeen(today, readIds)
    return {
      sameDay: wordsOf(compare(seen, after)),
      nextDay: wordsOf(compare(seen, after, LATER)),
    }
  }

  it('keeps a change of a later day until that day comes near', () => {
    const near = change(CHECK_IN, { time_start: '14:00' })
    const both = changeItem(near, FAR.id, { time_start: '23:00' })
    expect(nextDay(both)).toEqual({
      sameDay: [],
      nextDay: [`Sun 16 May, ${FAR.name}: 23:00, was ${FAR.time_start}.`],
    })
  })

  it('keeps a removed and a new stop of a later day', () => {
    const near = change(CHECK_IN, { time_start: '14:00' })
    expect(nextDay(removeItems(near, [FAR.id])).nextDay).toEqual([
      `Sun 16 May, Removed: ${FAR.name}.`,
    ])
    expect(nextDay(near, 3, removeItems(sample, [FAR.id])).nextDay).toEqual([
      `Sun 16 May, New: ${FAR.name}, ${FAR.time_start}.`,
    ])
  })

  it('keeps a line of today that the person could not read', () => {
    const two = changeItem(change(CHECK_IN, { time_start: '14:00' }), TILES, {
      skipped: true,
    })
    expect(nextDay(two, 1).sameDay).toEqual([
      'Check in at Sample House Porto: 14:00, was 13:30.',
    ])
  })
})

describe('a flight that only a booking holds', () => {
  const FLIGHT = 'sample-flight-out'
  const DAY_BEFORE = ['2027-05-09', '2027-05-10']
  const seen = planOf(sample, ZONE)
  /** The planner adds a day before the first one. */
  const earlier: TodayTrip = {
    ...sample,
    trip: { ...sample.trip, start_date: '2027-05-09' },
    days: [
      { ...sample.days[0], id: 'early', date: '2027-05-09', day_number: 0 },
      ...sample.days,
    ],
  }

  it('is not removed when it leaves the page', () => {
    expect(seen.some(({ id }) => id === FLIGHT)).toBe(true)
    const comparison = compare(seen, earlier, DAY_BEFORE)
    expect(comparison.plan.some(({ id }) => id === FLIGHT)).toBe(false)
    expect(wordsOf(comparison)).toEqual([])
    // It is not new either, when that day goes away again.
    const after = planAfterSeen(comparison, new Set())
    expect(wordsOf(compare(after, sample, DAY_BEFORE))).toEqual([])
  })

  it('is removed when the planner deletes the booking', () => {
    const without = {
      ...sample,
      bookings: sample.bookings.filter(({ id }) => id !== FLIGHT),
    }
    expect(wordsOf(compare(seen, without, DAY_BEFORE))).toContain(
      'Removed: Flight to Lisbon.',
    )
  })
})
