import { generateNanoid, slugify } from '@/lib/trkip-format/ids/generate-id'

export function generateBookingId(name: string): string {
  const slug = slugify(name, 36) || 'booking'
  return `${slug}-${generateNanoid(4)}`
}

export function generateBookingAttachmentId(filename: string): string {
  const slug = slugify(filename.replace(/\.[^.]+$/, ''), 30) || 'attachment'
  return `${slug}-${generateNanoid(6)}`
}
