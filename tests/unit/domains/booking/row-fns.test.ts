import { describe, expect, it } from 'vitest'
import {
  bookingFromRow,
  bookingToRow,
  bookingAttachmentFromRow,
  bookingItemLinkFromRow,
} from '@/domains/booking/mappers/row-fns'

describe('booking row mappers', () => {
  it('serializes booking details into extra_fields', () => {
    const row = bookingToRow({
      id: 'ana-nh203',
      trip_id: 'japan-2026',
      type: 'flight',
      status: 'confirmed',
      name: 'ANA NH203',
      confirmation_code: 'ABC123',
      provider: 'ANA',
      date_start: '2026-04-01T10:30:00.000Z',
      date_end: '2026-04-01T14:00:00.000Z',
      notes: 'Window seat',
      details: {
        airline: 'ANA',
        flight_number: 'NH203',
        departure_time: '10:30',
        arrival_time: '14:00',
      },
      created_at: '2026-04-01T00:00:00.000Z',
      updated_at: '2026-04-01T00:00:00.000Z',
    })

    expect(row['extra_fields']).toBe(
      JSON.stringify({
        details: {
          airline: 'ANA',
          flight_number: 'NH203',
          departure_time: '10:30',
          arrival_time: '14:00',
        },
      }),
    )
  })

  it('deserializes booking details from extra_fields', () => {
    const booking = bookingFromRow({
      id: 'shinjuku-granbell',
      trip_id: 'japan-2026',
      type: 'hotel',
      status: 'pending',
      name: 'Shinjuku Granbell',
      confirmation_code: 'HT-99887',
      provider: 'Booking.com',
      date_start: '2026-04-01',
      date_end: '2026-04-04',
      cost_amount: 420,
      cost_currency: 'USD',
      notes: null,
      extra_fields: JSON.stringify({
        details: {
          property_name: 'Shinjuku Granbell',
          room_type: 'Double',
        },
        custom_flag: true,
      }),
      created_at: '2026-04-01T00:00:00.000Z',
      updated_at: '2026-04-01T00:00:00.000Z',
    })

    expect(booking.details).toEqual({
      property_name: 'Shinjuku Granbell',
      room_type: 'Double',
    })
    expect(booking.custom_flag).toBe(true)
  })

  it('maps booking link and attachment rows', () => {
    expect(
      bookingItemLinkFromRow({
        booking_id: 'booking-1',
        item_id: 'item-1',
      }),
    ).toEqual({
      booking_id: 'booking-1',
      item_id: 'item-1',
    })

    expect(
      bookingAttachmentFromRow({
        id: 'attachment-1',
        booking_id: 'booking-1',
        kind: 'document',
        filename: 'confirmation.pdf',
        mime_type: 'application/pdf',
        file_path: 'bookings/japan-2026/booking-1/confirmation.pdf',
        thumbnail_path: null,
        size_bytes: 12345,
        created_at: '2026-04-01T00:00:00.000Z',
      }),
    ).toEqual({
      id: 'attachment-1',
      booking_id: 'booking-1',
      kind: 'document',
      filename: 'confirmation.pdf',
      mime_type: 'application/pdf',
      file_path: 'bookings/japan-2026/booking-1/confirmation.pdf',
      thumbnail_path: undefined,
      size_bytes: 12345,
      created_at: '2026-04-01T00:00:00.000Z',
    })
  })
})
