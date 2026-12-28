import type { FlightDetails } from '@/domains/booking/models/booking-types'
import { bookingAttachmentToRow } from '@/domains/booking/mappers/row-fns'
import { buildSharedCopy } from '@/domains/sharing/services/shared-copy'
import { mapTripFolder } from '@/domains/trip-data/mappers/type-mapper'
import type { MappedEntities } from '@/domains/trip-data/types/import-types'
import { sampleTrip, seedOf } from './sample-trip'
import type { SeedData } from './seeded-db'

export const SHARED_ID = 'shared-0123456789abcdef0123456789abcdef'
const FLIGHT = 'sample-flight-out'
const TICKET = {
  id: 'ticket',
  booking_id: FLIGHT,
  kind: 'document',
  filename: 'ticket.pdf',
  mime_type: 'application/pdf',
  file_path: `${FLIGHT}/ticket.pdf`,
  size_bytes: 10,
  created_at: '',
} as const

/** The sample trip, whose flight has terminals, a seat and a ticket. */
export function flightTrip(
  details: Partial<FlightDetails> = {},
): MappedEntities {
  const trip = sampleTrip()
  const all = {
    departure_terminal: '2',
    arrival_terminal: '1',
    seat: '14A',
    ...details,
  }
  return {
    ...trip,
    bookings: trip.bookings.map((booking) =>
      booking.id === FLIGHT
        ? { ...booking, details: { ...booking.details, ...all } }
        : booking,
    ) as MappedEntities['bookings'],
  }
}

export const plannerSeed = (trip: MappedEntities): Partial<SeedData> => ({
  ...seedOf(trip),
  booking_attachments: [bookingAttachmentToRow(TICKET)],
})

/** The rows on the phone of a person who opened the link of the planner. */
export function groupSeed(
  trip: MappedEntities,
  bookingCodes: boolean,
): Partial<SeedData> {
  const folder = buildSharedCopy(
    { ...trip, tags: [], booking_attachments: [TICKET] },
    { bookingCodes, costs: false, notes: false },
  )
  const seed = seedOf(mapTripFolder(folder, ''))
  return JSON.parse(
    JSON.stringify(seed).replaceAll('portugal-sample', SHARED_ID),
  ) as Partial<SeedData>
}
