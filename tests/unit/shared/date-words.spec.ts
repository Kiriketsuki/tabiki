import { describe, expect, it } from 'vitest'
import { dayWords, tripDatesWords, timeWords } from '@/shared/date-words'

describe('dates in words', () => {
  it.each([
    ['2027-05-10', '2027-05-16', '10 to 16 May 2027 · 7 days'],
    ['2027-05-28', '2027-06-03', '28 May to 3 Jun 2027 · 7 days'],
    ['2027-12-30', '2028-01-02', '30 Dec 2027 to 2 Jan 2028 · 4 days'],
    ['2027-05-10', '2027-05-10', '10 May 2027 · 1 day'],
    ['2027-05-10', '', '10 May 2027'],
    ['', '2027-05-10', ''],
    ['soon', 'later', 'soon to later'],
    ['2027-02-29', '2027-03-02', '2027-02-29 to 2027-03-02'],
  ])('writes %s and %s as "%s"', (start, end, words) => {
    expect(tripDatesWords(start, end)).toBe(words)
  })

  it('writes one day, and keeps a date that it cannot read', () => {
    expect(dayWords('2027-05-13')).toBe('Thu 13 May')
    expect(dayWords(undefined)).toBe('')
    expect(dayWords('soon')).toBe('soon')
  })
})

describe('the time of a stop', () => {
  it('has one form and never a dash', () => {
    expect(timeWords('11:00', '11:40')).toBe('11:00 to 11:40')
    expect(timeWords('11:00')).toBe('11:00')
    expect(timeWords('', '11:40')).toBe('Until 11:40')
    expect(timeWords()).toBe('')
  })
})
