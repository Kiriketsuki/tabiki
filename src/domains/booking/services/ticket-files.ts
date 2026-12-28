import type { PersistedBookingAttachment } from '../models/persisted'
import { isPdf } from './AttachmentService'

const canShow = (file: PersistedBookingAttachment): boolean =>
  isPdf(file) || file.mime_type.startsWith('image/')

/**
 * The files of one booking that Tabiki can show. A document comes before a photo,
 * because a ticket is seldom a photo.
 */
export function ticketsAmong(
  files: readonly PersistedBookingAttachment[],
): readonly PersistedBookingAttachment[] {
  const shown = files.filter(canShow)
  const isDocument = ({ kind }: PersistedBookingAttachment) =>
    kind === 'document'
  return [
    ...shown.filter(isDocument),
    ...shown.filter((file) => !isDocument(file)),
  ]
}
