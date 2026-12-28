import { describe, expect, it } from 'vitest'
import {
  laterStops,
  previewMove,
  skipChange,
  unskipChange,
} from '@/domains/today/quick-change-plan'
import type { Move } from '@/domains/today/move-stops'
import type { TodayTrip } from '@/domains/today/timeline'
import { changeItem, sampleTrip } from '@test/helpers/sample-trip'

const PHONE = 'Asia/Singapore'
const sample = sampleTrip()
const later = (stopId: string, minutes: number): Move => ({
  kind: 'later',
  stopId,
  minutes,
})
const preview = (move: Move, trip: TodayTrip = sample) =>
  previewMove(trip, move, PHONE)
const rowTexts = (move: Move, trip?: TodayTrip) =>
  preview(move, trip).rows.map(({ name, from, to, hint }) =>
    [name, from, to ? `to ${to}` : 'stays', hint].filter(Boolean).join(' '),
  )

describe('the sheet Later in the pictures of the design', () => {
  it('30 min: the day still fits', () => {
    const plan = preview(later('tram-ride', 30))
    expect(rowTexts(later('tram-ride', 30))).toEqual([
      'Tram ride through Alfama 11:00 to 11:30',
      'Lunch in Alfama 12:00 to 12:30',
      'Oceanário de Lisboa, fixed 14:00 stays',
    ])
    expect(plan).toMatchObject({ problem: undefined, warning: undefined })
    expect(plan.change).toMatchObject({
      label: 'Tram ride through Alfama 30 min later',
      changed: [
        { id: 'tram-ride', time_start: '11:30', time_end: '12:10' },
        { id: 'lunch-alfama', time_start: '12:30', time_end: '13:30' },
      ],
    })
    expect(plan.savedText).toBe('Saved. 2 stops moved.')
  })

  it('1 h: a fixed time is in the way, and one stop solves it', () => {
    const plan = preview(later('tram-ride', 60))
    expect(plan.problem).toEqual({
      kind: 'clash',
      text: 'You reach Oceanário de Lisboa about 30 min late. Its time is fixed.',
    })
    expect(plan.solution).toMatchObject({
      button: 'Skip Lunch in Alfama',
      change: {
        label: 'Tram ride through Alfama 1 h later, Lunch in Alfama skipped',
        changed: [
          { id: 'tram-ride', time_start: '12:00', time_end: '12:40' },
          { id: 'lunch-alfama', skipped: true },
        ],
      },
      savedText: 'Saved. 1 stop moved, 1 skipped.',
    })
    expect(rowTexts(later('tram-ride', 60)).at(-1)).toBe(
      'Oceanário de Lisboa, fixed 14:00 stays',
    )
  })
})

describe('the words of a move', () => {
  it('warns before a fixed stop moves', () => {
    expect(preview(later('aquarium', 30)).warning).toBe(
      'This time is fixed. Move it only if the booking changed.',
    )
  })

  it('asks for a look at the timetable of a train without a booking', () => {
    expect(rowTexts(later('train-sintra', 15))[0]).toBe(
      'Train from Rossio to Sintra 08:41 to 08:56 Check the timetable',
    )
  })

  it('shows the end of a stop that takes longer', () => {
    const move: Move = { kind: 'longer', stopId: 'tram-ride', minutes: 30 }
    const plan = preview(move)
    expect(rowTexts(move)[0]).toBe(
      'Tram ride through Alfama, end 11:40 to 12:10',
    )
    expect(plan.change?.label).toBe('Tram ride through Alfama 30 min longer')
  })

  it('names the new place of a stop in the order', () => {
    const move: Move = {
      kind: 'after',
      stopId: 'belem-tower',
      afterId: 'lunch-belem',
    }
    expect(preview(move).change?.label).toBe(
      'Belém Tower after Lunch near the gardens',
    )
  })

  it('has no change to save when a stop would pass midnight', () => {
    const plan = preview(later('dinner-rossio', 200))
    expect(plan.problem).toEqual({
      kind: 'no-room',
      text: 'No room today. Dinner near Rossio would end after midnight.',
    })
    expect(plan.change).toBeUndefined()
  })
})

describe('skip', () => {
  it('says that the booking still stands', () => {
    expect(skipChange(sample, 'aquarium')).toEqual({
      change: {
        label: 'Oceanário de Lisboa skipped',
        changed: [{ id: 'aquarium', skipped: true }],
      },
      savedText: 'Skipped. The booking still stands.',
      keepsUndo: true,
    })
    expect(skipChange(sample, 'tile-shop').savedText).toBe('Skipped.')
  })

  it('does not count a cancelled booking', () => {
    const trip = {
      ...sample,
      bookings: sample.bookings.map((booking) => ({
        ...booking,
        status: 'cancelled' as const,
      })),
    }
    expect(skipChange(trip, 'checkout-lisbon').savedText).toBe('Skipped.')
  })

  it('puts a stop back', () => {
    const trip = changeItem(sample, 'tile-shop', { skipped: true })
    expect(unskipChange(trip, 'tile-shop')).toEqual({
      change: {
        label: 'Buy hand-painted tiles put back',
        changed: [{ id: 'tile-shop', skipped: false }],
      },
      savedText: 'The stop is back in the plan.',
    })
  })
})

describe('after another stop', () => {
  it('offers the later timed stops of the day', () => {
    const trip = changeItem(sample, 'aquarium', { skipped: true })
    expect(laterStops(trip, 'tram-ride', PHONE)).toEqual([
      { id: 'lunch-alfama', name: 'Lunch in Alfama', start: '12:00' },
      { id: 'tile-shop', name: 'Buy hand-painted tiles', start: '17:15' },
      {
        id: 'last-dinner-lisbon',
        name: 'Last dinner in Lisbon',
        start: '19:30',
      },
    ])
  })
})

describe('a day with two time zones', () => {
  it('keeps the real order when a plane lands at an earlier local time', () => {
    const TOKYO = { name: 'Haneda', lat: 35.5494, lng: 139.7798 }
    const LOS_ANGELES = { name: 'Hotel', lat: 34.0522, lng: -118.2437 }
    const trip = ['castle', 'last-dinner-lisbon', 'tile-shop'].reduce(
      (changed, id) => changeItem(changed, id, { skipped: true }),
      sample,
    )
    const flight = changeItem(trip, 'aquarium', {
      category: 'flight',
      time_start: '17:00',
      time_end: '11:00',
      location: TOKYO,
    })
    const hotel = changeItem(flight, 'lunch-alfama', {
      type: 'stay',
      time_start: '12:00',
      time_end: '12:30',
      sort_order: 9,
      location: LOS_ANGELES,
    })
    const day = changeItem(hotel, 'tram-ride', { skipped: true })
    expect(rowTexts(later('aquarium', 45), day)).toEqual([
      'Oceanário de Lisboa, fixed 17:00 to 17:45',
      'Lunch in Alfama 12:00 to 12:15',
    ])
  })
})
