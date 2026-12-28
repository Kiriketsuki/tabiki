import { describe, expect, it } from 'vitest'
import { findNextStop } from '@/domains/today/next-stop'
import { bookingOf, placeOf } from '@/domains/today/stop-details'
import type { TodayStop, TodayTrip } from '@/domains/today/timeline'
import { instantAt } from '@/shared/clock'
import { changeItem, sampleTrip } from '@test/helpers/sample-trip'

const sample = sampleTrip()

function nextAt(
  date: string,
  time: string,
  trip: TodayTrip = sample,
): TodayStop {
  const now = instantAt(date, time, 'Europe/Lisbon')
  const { next } = findNextStop(trip, now, 'Asia/Singapore')
  if (!next) throw new Error('No next stop')
  return next
}

const checkIn = (trip?: TodayTrip) => nextAt('2027-05-14', '13:05', trip)

describe('missing details in section 1 of the design', () => {
  it('Time: the stop has no start and no end', () => {
    const trip = {
      ...sample,
      items: sample.items.map((item) => ({ ...item, time_start: undefined })),
    }
    const stop = nextAt('2027-05-11', '07:00', trip)
    expect(stop.id).toBe('monastery')
    expect(stop.start).toBeUndefined()
    expect(stop.end).toBeUndefined()
  })

  it('Address: the place name, hidden when it repeats the name of the stop', () => {
    expect(placeOf(nextAt('2027-05-10', '11:50'))).toEqual({
      text: 'Time Out Market',
      saved: true,
    })
    expect(placeOf(nextAt('2027-05-11', '07:00'))).toEqual({
      text: undefined,
      saved: true,
    })
  })

  it.each([
    ['no location', undefined],
    ['an empty location', { name: ' ', address: '' }],
    ['the coordinates 0, 0', { name: '', lat: 0, lng: 0 }],
  ])(
    'Address, name and coordinates: no place saved with %s',
    (_n, location) => {
      const trip = changeItem(sample, 'monastery', { location })
      expect(placeOf(nextAt('2027-05-11', '07:00', trip))).toEqual({
        text: undefined,
        saved: false,
      })
    },
  )

  it('Booking: no booking line', () => {
    expect(bookingOf(nextAt('2027-05-10', '11:50'))).toBeUndefined()
  })

  it('Code, but the plan says booked: booked with no code', () => {
    expect(bookingOf(nextAt('2027-05-11', '07:00'))).toEqual({
      booking: undefined,
      code: undefined,
      hasFile: false,
      tickets: [],
      more: 0,
    })
  })
})

describe('the details of a stop', () => {
  it('shows the address and the code of the hotel in Porto', () => {
    expect(placeOf(checkIn()).text).toBe('Rua do Exemplo 12, Porto')
    expect(bookingOf(checkIn())).toMatchObject({ code: 'EXAMPLE3', more: 0 })
  })

  it('uses the address of the hotel booking when the stop has none', () => {
    const trip = changeItem(sample, 'checkin-porto', {
      location: { name: 'Sample House Porto' },
    })
    expect(placeOf(checkIn(trip)).text).toBe('Rua do Exemplo 12, Porto')
  })

  it('knows that a booking without a code holds a ticket', () => {
    const file = {
      id: 'ticket',
      booking_id: 'sample-hotel-porto',
      kind: 'document',
      filename: 'ticket.pdf',
      mime_type: 'application/pdf',
    } as never
    const trip = {
      ...sample,
      bookings: sample.bookings?.map((booking) => ({
        ...booking,
        confirmation_code: undefined,
      })),
    }
    expect(bookingOf(checkIn(trip))).toMatchObject({ hasFile: false })
    expect(
      bookingOf(checkIn({ ...trip, booking_attachments: [file] })),
    ).toMatchObject({ code: undefined, hasFile: true, tickets: [file] })
  })

  it('puts the documents before the photos, and leaves out other files', () => {
    const file = (
      id: string,
      kind: string,
      filename: string,
      mime_type: string,
    ) =>
      ({
        id,
        booking_id: 'sample-hotel-porto',
        kind,
        filename,
        mime_type,
      }) as never
    const mail = file('mail', 'document', 'mail.eml', 'message/rfc822')
    const photo = file('photo', 'photo', 'door.jpg', 'image/jpeg')
    const first = file('first', 'document', 'first.pdf', 'application/pdf')
    const second = file('second', 'document', 'second.pdf', 'application/pdf')
    const idsOf = (...files: never[]) =>
      bookingOf(
        checkIn({ ...sample, booking_attachments: files }),
      )?.tickets?.map(({ id }) => id)
    expect(idsOf(mail, photo, first, second)).toEqual([
      'first',
      'second',
      'photo',
    ])
    expect(idsOf(mail)).toEqual([])
  })

  it('keeps a place that has only coordinates', () => {
    const trip = changeItem(sample, 'monastery', {
      location: { name: '', lat: 38.6979, lng: -9.2068 },
    })
    expect(placeOf(nextAt('2027-05-11', '07:00', trip))).toEqual({
      text: undefined,
      saved: true,
    })
  })

  it('shows the first booking that nobody cancelled and counts the others', () => {
    const link = (booking_id: string) => ({
      booking_id,
      item_id: 'checkin-porto',
    })
    const trip: TodayTrip = {
      ...sample,
      bookings: sample.bookings?.map((booking) =>
        booking.id === 'sample-flight-out'
          ? { ...booking, status: 'cancelled' as const }
          : booking,
      ),
      booking_links: [
        link('sample-flight-out'),
        link('sample-hotel-lisbon'),
        link('sample-hotel-porto'),
      ],
    }
    expect(bookingOf(checkIn(trip))).toMatchObject({
      code: 'EXAMPLE2',
      more: 1,
    })
  })
})
