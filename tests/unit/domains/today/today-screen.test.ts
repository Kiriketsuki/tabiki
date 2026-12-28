import { describe, expect, it } from 'vitest'
import { describeToday } from '@/domains/today/today-screen'
import type { ScreenTrip } from '@/domains/today/today-screen'
import { instantAt } from '@/shared/clock'
import {
  changeItem,
  itemsOfDay,
  removeItems,
  sampleTrip,
} from '@test/helpers/sample-trip'

const LISBON = 'Europe/Lisbon'
const HOME = 'Asia/Singapore'
const sample = sampleTrip()

function at(
  date: string,
  time: string,
  trip: ScreenTrip = sample,
  { zone = LISBON, phone = LISBON } = {},
) {
  return describeToday(trip, instantAt(date, time, zone), phone)
}

const titles = (screen: ReturnType<typeof at>) =>
  screen.lists.map(({ title, rows }) => [
    title,
    rows.map(({ time, stop, tag }) =>
      [time, stop.name, tag].filter(Boolean).join(' '),
    ),
  ])

describe('the pictures of the design', () => {
  it('07:00, before the first stop', () => {
    const screen = at('2027-05-11', '07:00')
    expect(screen).toMatchObject({
      day: 'Day 2 of 7, Tue 11 May',
      headline: undefined,
      current: [],
      label: 'Next, in 2 h 30 min',
      next: {
        name: 'Jerónimos Monastery',
        start: '09:30',
        end: '11:00',
        place: { text: undefined, saved: true },
        booking: { code: undefined },
      },
    })
    expect(titles(screen)[0]).toEqual([
      'After that',
      [
        '11:10 Coffee and custard tarts',
        '12:10 Belém Tower',
        '13:20 Lunch near the gardens',
        '14:45 MAAT museum',
        '19:30 Dinner near Rossio',
      ],
    ])
  })

  it('Between two stops', () => {
    expect(at('2027-05-14', '13:05')).toMatchObject({
      label: 'Next, in 25 min',
      next: {
        name: 'Check in at Sample House Porto',
        start: '13:30',
        end: '14:00',
        place: { text: 'Rua do Exemplo 12, Porto' },
        booking: { code: 'EXAMPLE3' },
      },
    })
  })

  it('has one list while stops of today are left', () => {
    expect(at('2027-05-14', '13:05').lists.map(({ title }) => title)).toEqual([
      'After that',
    ])
  })

  it('During a stop', () => {
    expect(at('2027-05-10', '11:25')).toMatchObject({
      current: [
        {
          label: 'Now, until 11:30',
          stop: {
            name: 'Leave bags at Sample House Lisbon',
            booking: { code: 'EXAMPLE2' },
          },
        },
      ],
      label: 'Next, in 50 min',
      next: { name: 'Lunch at the food market' },
    })
  })

  it('Late at night', () => {
    expect(at('2027-05-11', '22:40')).toMatchObject({
      headline: 'Today is done.',
      label: 'Tomorrow, Wed 12 May',
      next: { name: 'Train from Rossio to Sintra', start: '08:41' },
      lists: [
        {
          title: 'After that',
          rows: [
            { stop: { name: 'Pena Palace' }, tag: 'Fixed' },
            { stop: { name: 'Lunch in the old town' }, tag: undefined },
            {},
            {},
            {},
          ],
        },
      ],
    })
  })

  it('A day with no plan', () => {
    const trip = removeItems(sample, itemsOfDay(sample, '2027-05-13'))
    expect(at('2027-05-13', '10:00', trip)).toMatchObject({
      day: 'Day 4 of 7, Thu 13 May',
      headline: 'No plan today.',
      label: 'Tomorrow, Fri 14 May',
      next: { name: 'Check out of Sample House Lisbon' },
    })
  })

  it('The day before the trip', () => {
    const home = { zone: HOME, phone: HOME }
    const screen = at('2027-05-09', '18:00', sample, home)
    expect(screen).toMatchObject({
      day: 'Portugal Sample, Sun 9 May',
      headline: 'The trip starts tomorrow.',
      label: 'Tonight, in 5 h 50 min',
      next: {
        name: 'Flight to Lisbon',
        start: '23:50',
        end: undefined,
        place: { text: 'Example Air EX101. No airport saved.', saved: false },
        booking: { code: 'EXAMPLE1' },
      },
      zoneNote: undefined,
    })
    expect(titles(screen)[0][0]).toBe('Tomorrow, Mon 10 May')
    expect(titles(screen)[0][1][0]).toBe(
      '09:10 Arrive in Lisbon on EX101 Fixed',
    )
  })

  it('A stop with no time, no address and no booking', () => {
    const trip = changeItem(
      removeItems(sample, ['last-dinner-lisbon']),
      'tile-shop',
      { time_start: undefined, time_end: undefined, location: undefined },
    )
    const screen = at('2027-05-13', '18:10', trip)
    expect(screen).toMatchObject({
      headline: undefined,
      label: 'Next',
      next: {
        name: 'Buy hand-painted tiles',
        start: undefined,
        place: { text: undefined, saved: false },
        booking: undefined,
      },
    })
    expect(titles(screen)[0][0]).toBe('Tomorrow, Fri 14 May')
  })

  it('The end of the trip', () => {
    expect(at('2027-05-17', '00:00')).toMatchObject({
      headline: 'The trip is over.',
      next: undefined,
      label: undefined,
      current: [],
      lists: [],
      notes: undefined,
    })
  })
})

describe('the label and the headline', () => {
  it('says Now for a stop that started', () => {
    expect(at('2027-05-11', '09:35').label).toBe('Now, since 09:30')
  })

  it.each([
    ['08:30', 'Next, in 1 h'],
    ['09:29', 'Next, in 1 min'],
    ['09:15', 'Next, in 15 min'],
  ])('counts down at %s', (time, label) => {
    expect(at('2027-05-11', time).label).toBe(label)
  })

  it('counts a started minute as a whole one', () => {
    const now = new Date(
      instantAt('2027-05-14', '13:05', LISBON).getTime() + 30_000,
    )
    expect(describeToday(sample, now, LISBON).label).toBe('Next, in 25 min')
  })

  it('says Tonight only for an evening flight', () => {
    const bookings = sample.bookings.map((booking) =>
      booking.type === 'flight'
        ? {
            ...booking,
            details: { ...booking.details, departure_time: '2027-05-09T10:00' },
          }
        : booking,
    )
    const home = { zone: HOME, phone: HOME }
    const screen = at('2027-05-09', '08:00', { ...sample, bookings }, home)
    expect(screen.label).toBe('Next, in 2 h')
  })

  it('names the date when the trip starts later than tomorrow', () => {
    const screen = at('2027-05-01', '10:00', { ...sample, bookings: [] })
    expect(screen.headline).toBe('The trip starts on Mon 10 May.')
    expect(screen.label).toBe('Mon 10 May')
  })

  it('does not name an end that nobody planned', () => {
    const [current] = at('2027-05-12', '22:00').current
    expect(current.label).toBe('Now, since 21:00')
    expect(current.stop.end).toBeUndefined()
  })

  it('calculates the end from the duration', () => {
    const trip = changeItem(sample, 'monastery', { time_end: undefined })
    expect(at('2027-05-11', '07:00', trip).next?.end).toBe('11:00')
  })

  it('shows the landing time of a flight in the zone of the landing', () => {
    const [flight] = at('2027-05-10', '06:00', sample, {
      zone: LISBON,
      phone: HOME,
    }).current
    expect(flight.label).toBe('Now, until 09:10')
  })
})

describe('the lists', () => {
  it('keeps a skipped stop in its place', () => {
    const trip = changeItem(sample, 'station-tiles', { skipped: true })
    const rows = titles(at('2027-05-14', '13:05', trip))[0][1]
    expect(rows[0]).toBe('14:15 Tile hall at São Bento Station Skipped')
  })

  it('drops a skipped stop when its time is over', () => {
    const trip = changeItem(sample, 'monastery', { skipped: true })
    const all = JSON.stringify(titles(at('2027-05-11', '11:05', trip)))
    expect(all).not.toContain('Monastery')
  })

  it('shows the skipped stops of today after the last stop', () => {
    const trip = changeItem(sample, 'dinner-rossio', { skipped: true })
    const screen = at('2027-05-11', '18:00', trip)
    expect(screen.next?.name).toBe('Train from Rossio to Sintra')
    expect(titles(screen)[0]).toEqual([
      'Skipped today',
      ['19:30 Dinner near Rossio Skipped'],
    ])
  })

  it('has a list for the stops of today without a time', () => {
    const trip = changeItem(sample, 'tile-shop', {
      time_start: undefined,
      time_end: undefined,
    })
    expect(titles(at('2027-05-13', '09:30', trip))).toContainEqual([
      'Any time today',
      ['Buy hand-painted tiles'],
    ])
  })
})

describe('the notes', () => {
  const withNotes = (notes: Record<string, string>): ScreenTrip => ({
    ...sample,
    days: sample.days.map((day) => ({ ...day, body: notes[day.date] ?? '' })),
  })
  const both = withNotes({
    '2027-05-11': 'Order 1234\nAsk for the garden',
    '2027-05-12': 'Bring coins',
  })

  it('are the notes of today while a stop is left', () => {
    expect(at('2027-05-11', '20:00', both).notes).toEqual({
      title: 'Notes for today',
      text: 'Order 1234\nAsk for the garden',
    })
  })

  it('are the notes of the next day when today is done', () => {
    expect(at('2027-05-11', '22:40', both).notes).toEqual({
      title: 'Notes for tomorrow',
      text: 'Bring coins',
    })
  })

  it('name a day that is further away', () => {
    const empty = ['2027-05-11', '2027-05-12'].flatMap((date) =>
      itemsOfDay(sample, date),
    )
    const trip = removeItems(withNotes({ '2027-05-13': 'Castle' }), empty)
    expect(at('2027-05-11', '10:00', trip).notes?.title).toBe(
      'Notes for Thu 13 May',
    )
  })

  it('are the notes of the first day on the day before the trip', () => {
    const trip = withNotes({ '2027-05-10': 'Passport' })
    const home = { zone: HOME, phone: HOME }
    expect(at('2027-05-09', '18:00', trip, home).notes?.title).toBe(
      'Notes for tomorrow',
    )
  })

  it('stay away when they hold only spaces', () => {
    expect(
      at('2027-05-11', '10:00', withNotes({ '2027-05-11': ' \n ' })).notes,
    ).toBeUndefined()
  })
})

describe('the time of the phone', () => {
  it('shows both times when they differ', () => {
    const screen = at('2027-05-14', '13:05', sample, {
      zone: LISBON,
      phone: HOME,
    })
    expect(screen.zoneNote).toBe('Local time is 13:05. Your phone says 20:05.')
  })

  it('says nothing after the last stop of the trip', () => {
    const trip = removeItems(sample, ['fly-home'])
    const zones = { zone: LISBON, phone: HOME }
    expect(at('2027-05-16', '12:00', trip, zones)).toMatchObject({
      headline: 'The trip is over.',
      zoneNote: undefined,
    })
  })

  it('says nothing when they are the same', () => {
    expect(at('2027-05-14', '13:05').zoneNote).toBeUndefined()
  })
})

describe('the way on foot to the next stop', () => {
  const nearAt = (trip: typeof sample, time: string) =>
    describeToday(trip, instantAt('2027-05-14', time, LISBON), LISBON).next
      ?.isNear

  it('counts for at most 2 km from the stop before', () => {
    expect(nearAt(sample, '14:05')).toBe(true)
    // The train before the hotel starts in Lisbon.
    expect(nearAt(sample, '13:05')).toBe(false)
    const at = (lat: number) =>
      changeItem(sample, 'station-tiles', {
        location: { name: 'North of the hotel', lat, lng: -8.6119 },
      })
    expect(nearAt(at(41.1462 + 0.0179), '14:05')).toBe(true)
    expect(nearAt(at(41.1462 + 0.0181), '14:05')).toBe(false)
  })

  it('does not count without the place or for the first stop of a day', () => {
    const noPlace = changeItem(sample, 'checkin-porto', { location: undefined })
    expect(nearAt(noPlace, '14:05')).toBe(false)
    expect(nearAt(sample, '08:00')).toBe(false)
  })
})
