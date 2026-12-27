import type { BookingType } from '@/domains/booking/models/booking-types'
import type { PersistedBooking } from '@/domains/booking/models/persisted'

const STATUS_WORDS: Record<PersistedBooking['status'], string> = {
  pending: 'Not confirmed',
  confirmed: 'Confirmed',
  cancelled: 'Cancelled',
}

const TYPE_WORDS: Record<BookingType, string> = {
  flight: 'Flight',
  hotel: 'Hotel',
  activity: 'Activity',
  restaurant: 'Restaurant',
  generic: 'Other',
}

/** The word that a person reads for the state of a booking. */
export function bookingStatusText(status: PersistedBooking['status']): string {
  return STATUS_WORDS[status]
}

/** The word that a person reads for the kind of a booking. */
export function bookingTypeText(type: BookingType): string {
  return TYPE_WORDS[type]
}

/** For example "1 stop" or "3 stops". */
export function countText(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`
}

const oneDecimal = new Intl.NumberFormat('en', { maximumFractionDigits: 1 })

/** For example "24 KB" or "1.4 MB". */
export function fileSizeText(bytes: number): string {
  const kilobytes = Math.max(1, Math.round(bytes / 1024))
  if (kilobytes < 1024) return `${kilobytes} KB`
  return `${oneDecimal.format(bytes / 1024 / 1024)} MB`
}
