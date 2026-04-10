import type {
  BookingDetails,
  BookingStatus,
  BookingType,
} from './booking-types'
export {
  generateBookingAttachmentId,
  generateBookingId,
} from './ids'

export type BookingAttachmentKind = 'document' | 'photo'

export interface PersistedBooking {
  readonly id: string
  readonly trip_id: string
  readonly type: BookingType
  readonly status: BookingStatus
  readonly name: string
  readonly confirmation_code?: string
  readonly provider?: string
  readonly date_start?: string
  readonly date_end?: string
  readonly cost_amount?: number
  readonly cost_currency?: string
  readonly notes?: string
  readonly details: BookingDetails
  readonly created_at: string
  readonly updated_at: string
  readonly [key: string]: unknown
}

export interface PersistedBookingItemLink {
  readonly booking_id: string
  readonly item_id: string
}

export interface PersistedBookingAttachment {
  readonly id: string
  readonly booking_id: string
  readonly kind: BookingAttachmentKind
  readonly filename: string
  readonly mime_type: string
  readonly file_path: string
  readonly thumbnail_path?: string
  readonly size_bytes: number
  readonly created_at: string
  readonly [key: string]: unknown
}
