import { describe, expect, it } from 'vitest'
import {
  isTestOver,
  momentOf,
  nextStart,
  parseTestDay,
  testDates,
} from '@/domains/today/test-day'
import type { TestDay } from '@/domains/today/test-day'
import { findNextStop } from '@/domains/today/next-stop'
import { instantAt, localDate, localTime } from '@/shared/clock'
import { changeItem, sampleTrip } from '@test/helpers/sample-trip'

const LISBON = 'Europe/Lisbon'
const HOME = 'Asia/Singapore'
const HOUR = 3_600_000
const trip = sampleTrip()

const test: TestDay = {
  tripId: 'portugal-sample',
  zone: LISBON,
  offset: -5 * HOUR,
  startedAt: Date.parse('2027-06-01T10:00:00Z'),
}

describe('the days that a test can show', () => {
  it('are the day before the trip and all its days', () => {
    const dates = testDates('2027-05-10', '2027-05-16')
    expect(dates).toHaveLength(8)
    expect(dates.at(0)).toBe('2027-05-09')
    expect(dates.at(-1)).toBe('2027-05-16')
  })
})

describe('the chosen moment', () => {
  it.each([
    ['a day of the trip', '2027-05-14', '13:05', LISBON],
    ['a day before its first stop', '2027-05-11', '06:00', LISBON],
    ['the day before the trip, at home', '2027-05-09', '18:00', HOME],
    ['a date after the last day', '2027-05-18', '09:00', LISBON],
  ])('uses the zone of the place on %s', (_name, date, time, zone) => {
    expect(momentOf(trip, date, time, HOME)).toEqual({
      moment: instantAt(date, time, zone),
      zone,
    })
  })

  it('uses the zone of the last stop that started on a day with two', () => {
    const paris = { location: { name: 'Paris', lat: 48.86, lng: 2.35 } }
    const twoZones = changeItem(trip, 'checkin-porto', paris)
    const stop = twoZones.items.find(({ id }) => id === 'checkin-porto')
    expect(stop?.time_start).toBe('13:30')
    expect(momentOf(twoZones, '2027-05-14', '13:00', HOME).zone).toBe(LISBON)
    expect(momentOf(twoZones, '2027-05-14', '13:40', HOME).zone).toBe(
      'Europe/Paris',
    )
  })
})

describe('the jump to the next stop', () => {
  it('visits each timed stop of all seven days once, in order', () => {
    const visited: string[] = []
    let now = momentOf(trip, '2027-05-09', '12:00', HOME).moment
    for (;;) {
      const next = nextStart(trip, now, HOME)
      if (!next) break
      expect(next.moment.getTime()).toBeGreaterThan(now.getTime())
      now = next.moment
      visited.push(`${localDate(now, next.zone)} ${localTime(now, next.zone)}`)
      expect(findNextStop(trip, now, HOME).nextIsNow).toBe(true)
    }
    const dates = new Set(visited.map((text) => text.slice(0, 10)))
    expect([...dates]).toEqual(testDates('2027-05-10', '2027-05-16'))
    expect(new Set(visited).size).toBe(visited.length)
  })

  it('has no stop after the last one', () => {
    const end = instantAt('2027-05-17', '00:00', LISBON)
    expect(nextStart(trip, end, HOME)).toBeUndefined()
  })
})

describe('the end of a test', () => {
  it.each([
    ['at the start', 0, false],
    ['just before 24 hours', 24 * HOUR - 1, false],
    ['after 24 hours', 24 * HOUR, true],
    ['when the phone corrects its clock by a second', -1000, false],
    ['when the phone clock is a day back', -24 * HOUR, true],
  ])('%s', (_name, age, expected) => {
    expect(isTestOver(test, test.startedAt + age)).toBe(expected)
  })
})

describe('a saved test', () => {
  it('is the same after a restart', () => {
    expect(parseTestDay(JSON.stringify(test))).toEqual(test)
  })

  it.each([
    null,
    '',
    'no JSON',
    'null',
    '{}',
    JSON.stringify({ ...test, zone: 'Nowhere/City' }),
    JSON.stringify({ ...test, offset: '5' }),
    JSON.stringify({ ...test, startedAt: null }),
    JSON.stringify({ ...test, tripId: 7 }),
  ])('does not start from a broken text: %s', (text) => {
    expect(parseTestDay(text)).toBeUndefined()
  })
})
