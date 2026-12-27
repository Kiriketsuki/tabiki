import { describe, expect, it } from 'vitest'
import { ticketWords } from '@/domains/booking/services/ticket-words'
import type { PersistedBooking } from '@/domains/booking/models/persisted'

const booking = (part: Record<string, unknown>) =>
  ({
    id: 'booking',
    trip_id: 'trip',
    type: 'flight',
    status: 'confirmed',
    name: 'Flight to Lisbon',
    details: {},
    ...part,
  }) as unknown as PersistedBooking

describe('the words on the ticket of a booking', () => {
  it('shows the flight number large and the two times in words', () => {
    const words = ticketWords(
      booking({
        provider: 'Example Air',
        details: {
          airline: 'Example Air',
          flight_number: 'EX101',
          departure_time: '2027-05-09T23:50',
          arrival_time: '2027-05-10T09:10',
        },
      }),
    )

    expect(words).toEqual({
      company: 'Example Air',
      otherCompany: '',
      main: 'EX101',
      times: [
        ['Departure', 'Sun 9 May, 23:50'],
        ['Arrival', 'Mon 10 May, 09:10'],
      ],
    })
  })

  it('shows check-in and check-out of a hotel, and no name a second time', () => {
    const words = ticketWords(
      booking({
        type: 'hotel',
        name: 'Sample House',
        provider: 'Example Stays',
        date_start: '2027-05-10',
        date_end: '2027-05-14',
        details: {
          property_name: 'Sample House',
          check_in_time: '15:00',
          check_out_time: '11:00',
        },
      }),
    )

    expect(words.main).toBe('')
    expect(words.times).toEqual([
      ['Check-in', 'Mon 10 May, 15:00'],
      ['Check-out', 'Fri 14 May, 11:00'],
    ])
  })

  it('shows the time and the people of a restaurant', () => {
    const words = ticketWords(
      booking({
        type: 'restaurant',
        details: { reservation_time: '2027-05-12T19:00', party_size: 2 },
      }),
    )

    expect(words.times).toEqual([
      ['Time', 'Wed 12 May, 19:00'],
      ['People', '2 people'],
    ])
  })

  it('shows the entry and the tickets of an activity', () => {
    const words = ticketWords(
      booking({
        type: 'activity',
        date_start: '2027-05-13',
        details: { venue: 'Aquarium', time_slot: '14:00', ticket_count: 1 },
      }),
    )

    expect(words.main).toBe('Aquarium')
    expect(words.times).toEqual([
      ['Date', 'Thu 13 May'],
      ['Entry', '14:00'],
      ['Tickets', '1 ticket'],
    ])
  })

  it('keeps the start and the end of any other booking', () => {
    const words = ticketWords(
      booking({
        type: 'generic',
        provider: 'Example Wifi',
        date_start: '2027-05-10T10:00',
        date_end: 'later',
      }),
    )

    expect(words.times).toEqual([
      ['Start', 'Mon 10 May, 10:00'],
      ['End', 'later'],
    ])
  })
})
