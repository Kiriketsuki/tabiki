import type { PersistedBookingAttachment } from '@/domains/booking/models/persisted'

/** A tap on "Open the ticket". The page opens the ticket and gives the focus back. */
export interface TicketRequest {
  readonly ticket: PersistedBookingAttachment
  readonly opener: HTMLElement
}
