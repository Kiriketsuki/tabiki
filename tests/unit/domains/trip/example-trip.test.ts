import { describe, expect, it } from 'vitest'
import { moveExample } from '@/domains/trip/example-trip'

describe('the dates of the example', () => {
  it.each([
    ['2026-12-28', '2027-01-25'],
    ['2026-12-31', '2027-02-01'],
    ['2027-05-10', '2027-06-07'],
    ['2029-02-28', '2029-04-02'],
  ])('opened on %s, it starts on Monday %s', (today, start) => {
    expect(moveExample('2027-05-10', today)).toBe(start)
    expect(new Date(start).getUTCDay()).toBe(1)
  })

  it('moves all dates by the same time and leaves the clock alone', () => {
    expect(
      moveExample("a: '2027-05-09T23:50'\nb: '2027-05-16'", '2027-05-10'),
    ).toBe("a: '2027-06-06T23:50'\nb: '2027-06-13'")
  })
})
