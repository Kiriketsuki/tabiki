import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  forgetComingTrip,
  guessTodayTab,
  rememberTrips,
} from '@/domains/today/today-tab'
import { clock } from '@/shared/clock'

const trip = (id: string, start_date: string, end_date: string) => ({
  id,
  slug: `${id}-slug`,
  start_date,
  end_date,
})
const TRIPS = [
  trip('lisbon', '2027-05-10', '2027-05-16'),
  trip('porto', '2027-05-14', '2027-05-15'),
  trip('oslo', '2027-08-13', '2027-08-13'),
]
const on = (date: string) =>
  vi.spyOn(clock, 'now').mockReturnValue(new Date(`${date}T12:00:00`))

describe('the Today tab before the database is open', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => vi.restoreAllMocks())

  it('knows nothing on a new phone and with a damaged list', () => {
    expect(guessTodayTab()).toEqual({ isKnown: false })
    localStorage.setItem('tabiki:coming-trips', '{')
    expect(guessTodayTab()).toEqual({ isKnown: false })
  })

  it('ignores wrong dates on the phone and keeps the next trip', () => {
    on('2027-05-09')
    const saved = [
      trip('start', 'soon', '2027-05-16'),
      trip('end', '2027-05-08', 'later'),
      trip('day', '2027-02-29', '2027-05-16'),
      TRIPS[0],
    ]
    const key = 'tabiki:coming-trips'
    localStorage.setItem(key, JSON.stringify(saved))
    expect(guessTodayTab('start')).toEqual({ isKnown: false })
    expect(guessTodayTab().slug).toBe('lisbon-slug')
    rememberTrips(saved)
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual([TRIPS[0]])
  })

  it.each([
    ['two days before', '2027-05-08', undefined],
    ['the day before', '2027-05-09', 'lisbon-slug'],
    ['during the trip', '2027-05-12', 'lisbon-slug'],
    ['with a later trip inside', '2027-05-14', 'porto-slug'],
    ['after the trip', '2027-05-17', undefined],
  ])('finds the trip %s', (_name, date, slug) => {
    rememberTrips(TRIPS)
    on(date)
    expect(guessTodayTab()).toEqual({ isKnown: true, slug })
  })

  it('shows only the trip of a test day', () => {
    rememberTrips(TRIPS)
    on('2027-05-14')
    expect(guessTodayTab('lisbon').slug).toBe('lisbon-slug')
  })

  it('waits for the database when the list misses the trip of a test day', () => {
    rememberTrips(TRIPS)
    on('2027-05-14')
    expect(guessTodayTab('rome')).toEqual({ isKnown: false })
  })

  it('forgets a trip that is gone', () => {
    rememberTrips(TRIPS)
    on('2027-05-12')
    forgetComingTrip('lisbon')
    expect(guessTodayTab().slug).toBeUndefined()
    expect(localStorage.getItem('tabiki:coming-trips')).not.toContain('lisbon')
  })
})
