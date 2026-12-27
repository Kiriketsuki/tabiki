import type { PersistedBooking } from '@/domains/booking/models/persisted'

const STATUS_WORDS: Record<PersistedBooking['status'], string> = {
  pending: 'Not confirmed',
  confirmed: 'Confirmed',
  cancelled: 'Cancelled',
}

/** The word that a person reads for the state of a booking. */
export function bookingStatusText(status: PersistedBooking['status']): string {
  return STATUS_WORDS[status]
}
