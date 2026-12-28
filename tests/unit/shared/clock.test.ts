import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  clock,
  instantAt,
  isTimeZone,
  localDate,
  localTime,
  phoneTimeZone,
} from '@/shared/clock'

describe('shared clock', () => {
  afterEach(() => vi.useRealTimers())

  it('gives the time of the device', () => {
    vi.useFakeTimers({ now: new Date('2027-05-14T12:05:00Z') })
    expect(clock.now().toISOString()).toBe('2027-05-14T12:05:00.000Z')
  })
})

describe('time zones', () => {
  it('uses UTC when the phone gives an unknown zone', () => {
    const options = Intl.DateTimeFormat().resolvedOptions()
    const zone = vi
      .spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions')
      .mockReturnValue({ ...options, timeZone: 'Etc/Unknown' })
    try {
      expect(phoneTimeZone()).toBe('UTC')
    } finally {
      zone.mockRestore()
    }
  })

  it('shows 13:05 in Porto as 20:05 in Singapore', () => {
    const moment = instantAt('2027-05-14', '13:05', 'Europe/Lisbon')
    expect(localTime(moment, 'Asia/Singapore')).toBe('20:05')
    expect(localTime(moment, 'Europe/Lisbon')).toBe('13:05')
  })

  it('gives each place its own date at one moment', () => {
    const moment = new Date('2027-05-10T17:00:00Z')
    expect(localDate(moment, 'Asia/Singapore')).toBe('2027-05-11')
    expect(localDate(moment, 'Europe/Lisbon')).toBe('2027-05-10')
  })

  it.each([
    ['winter time', '2027-01-10', '2027-01-10T09:30:00.000Z'],
    ['summer time', '2027-07-10', '2027-07-10T08:30:00.000Z'],
  ])('uses %s of the place', (_name, date, expected) => {
    expect(instantAt(date, '09:30', 'Europe/Lisbon').toISOString()).toBe(
      expected,
    )
  })

  it('moves a time that the clock change skips to the next hour', () => {
    const moment = instantAt('2027-03-28', '01:30', 'Europe/Lisbon')
    expect(localTime(moment, 'Europe/Lisbon')).toBe('02:30')
  })

  it('takes the first of two equal times when the clock goes back', () => {
    expect(
      instantAt('2027-10-31', '01:30', 'Europe/Lisbon').toISOString(),
    ).toBe('2027-10-31T00:30:00.000Z')
  })

  it('stays right around both clock changes when it remembers', () => {
    const moments = [
      ['2027-03-28', '00:30', '2027-03-28T00:30:00.000Z'],
      ['2027-03-28', '01:30', '2027-03-28T01:30:00.000Z'],
      ['2027-03-28', '02:30', '2027-03-28T01:30:00.000Z'],
      ['2027-03-29', '00:30', '2027-03-28T23:30:00.000Z'],
      ['2027-10-31', '00:30', '2027-10-30T23:30:00.000Z'],
      ['2027-10-31', '01:30', '2027-10-31T00:30:00.000Z'],
      ['2027-10-31', '02:30', '2027-10-31T02:30:00.000Z'],
    ]
    for (const round of ['first', 'remembered']) {
      expect(
        moments.map(([date, time]) =>
          instantAt(date, time, 'Europe/Lisbon').toISOString(),
        ),
        round,
      ).toEqual(moments.map(([, , expected]) => expected))
    }
    expect(
      instantAt('2027-03-28', '01:30', 'Asia/Singapore').toISOString(),
    ).toBe('2027-03-27T17:30:00.000Z')
  })

  it('gives each caller its own date', () => {
    const ask = () => instantAt('2027-05-14', '13:05', 'Europe/Lisbon')
    ask().setFullYear(1999)
    expect(ask().toISOString()).toBe('2027-05-14T12:05:00.000Z')
  })

  it.each([
    ['Europe/Lisbon', true],
    ['Lisbon', false],
    ['', false],
    [undefined, false],
    [7, false],
  ])('knows that %s is a time zone: %s', (value, expected) => {
    expect(isTimeZone(value)).toBe(expected)
  })
})
