import { describe, expect, it } from 'vitest'
import { InMemorySqliteAdapter } from '@test/helpers/seeded-db'
import { BookingRepository } from '@/domains/booking/repositories/BookingRepository'
import { BookingItemLinkRepository } from '@/domains/booking/repositories/BookingItemLinkRepository'
import { BookingAttachmentRepository } from '@/domains/booking/repositories/BookingAttachmentRepository'
import {
  BookingService,
  type BookingWriteInput,
} from '@/domains/booking/services/BookingService'
import {
  AttachmentService,
  type SaveAttachmentInput,
  type SavedAttachmentFile,
} from '@/domains/booking/services/AttachmentService'
import type { PersistedBookingAttachment } from '@/domains/booking/models/persisted'

class FakeAttachmentService extends AttachmentService {
  readonly savedPaths = new Set<string>()
  readonly deletedAttachments: PersistedBookingAttachment[] = []
  #counter = 0

  override saveAttachment(
    input: SaveAttachmentInput,
  ): Promise<SavedAttachmentFile> {
    this.#counter += 1
    const id = `attachment-${this.#counter}`
    const filePath = `${input.bookingId}/${id}-${input.filename}`
    this.savedPaths.add(filePath)

    return Promise.resolve({
      id,
      kind: input.kind,
      filename: input.filename,
      mime_type: input.mimeType || 'application/octet-stream',
      file_path: filePath,
      size_bytes: input.file.size,
      created_at: '2026-04-01T00:00:00.000Z',
    })
  }

  override deleteAttachment(path: string): Promise<void> {
    this.savedPaths.delete(path)
    return Promise.resolve()
  }

  override async deleteAttachmentFiles(
    attachment: PersistedBookingAttachment,
  ): Promise<void> {
    this.deletedAttachments.push(attachment)
    await this.deleteAttachment(attachment.file_path)
    if (attachment.thumbnail_path) {
      await this.deleteAttachment(attachment.thumbnail_path)
    }
  }

  override createObjectUrl(path: string): Promise<string> {
    return Promise.resolve(`blob:${path}`)
  }
}

function makeBookingService() {
  const db = new InMemorySqliteAdapter()
  const bookingRepository = new BookingRepository(db)
  const linkRepository = new BookingItemLinkRepository(db)
  const attachmentRepository = new BookingAttachmentRepository(db)
  const attachmentService = new FakeAttachmentService()
  const service = new BookingService(
    bookingRepository,
    linkRepository,
    attachmentRepository,
    attachmentService,
  )

  return {
    bookingRepository,
    linkRepository,
    attachmentRepository,
    attachmentService,
    service,
  }
}

function makeFlightInput(
  overrides: Partial<BookingWriteInput> = {},
): BookingWriteInput {
  return {
    trip_id: 'japan-2026',
    type: 'flight',
    status: 'pending',
    name: 'ANA NH203',
    provider: 'ANA',
    confirmation_code: 'ABC123',
    date_start: '2026-04-01T10:30',
    date_end: '2026-04-01T14:00',
    details: {
      airline: 'ANA',
      flight_number: 'NH203',
      departure_time: '2026-04-01T10:30',
      arrival_time: '2026-04-01T14:00',
    },
    ...overrides,
  }
}

describe('booking integration lifecycle', () => {
  it('persists booking CRUD and replaces linked items end-to-end', async () => {
    const { bookingRepository, linkRepository, service } = makeBookingService()

    const created = await service.createBooking(makeFlightInput(), [
      'item-flight',
    ])
    expect(await bookingRepository.findByTripId('japan-2026')).toHaveLength(1)
    expect(await linkRepository.findByBookingId(created.id)).toEqual([
      { booking_id: created.id, item_id: 'item-flight' },
    ])

    const updated = await service.updateBooking(
      {
        ...created,
        status: 'confirmed',
        details: {
          ...created.details,
          seat: '12A',
        },
      },
      ['item-stay-1', 'item-stay-2'],
    )

    expect(updated.status).toBe('confirmed')
    expect(updated.details).toMatchObject({ seat: '12A' })
    expect(await linkRepository.findByBookingId(created.id)).toEqual([
      { booking_id: created.id, item_id: 'item-stay-1' },
      { booking_id: created.id, item_id: 'item-stay-2' },
    ])

    await service.replaceLinkedItems(created.id, ['item-stay-3'])
    expect(await linkRepository.findByBookingId(created.id)).toEqual([
      { booking_id: created.id, item_id: 'item-stay-3' },
    ])
  })

  it('manages the attachment lifecycle and cleans up links and metadata on delete', async () => {
    const {
      bookingRepository,
      linkRepository,
      attachmentRepository,
      attachmentService,
      service,
    } = makeBookingService()

    const booking = await service.createBooking(
      makeFlightInput({
        name: 'ANA NH205',
        confirmation_code: 'DEF456',
        details: {
          airline: 'ANA',
          flight_number: 'NH205',
          departure_time: '2026-04-03T09:15',
          arrival_time: '2026-04-03T12:45',
        },
      }),
      ['item-flight'],
    )

    const documentAttachment = await service.addAttachment(booking.id, {
      kind: 'document',
      file: new File(['pdf'], 'ana-confirmation.pdf', {
        type: 'application/pdf',
      }),
    })
    const photoAttachment = await service.addAttachment({
      bookingId: booking.id,
      kind: 'photo',
      file: new File(['image'], 'menu.jpg', {
        type: 'image/jpeg',
      }),
    })

    expect(await attachmentRepository.findByBookingId(booking.id)).toHaveLength(
      2,
    )
    expect(attachmentService.savedPaths.size).toBe(2)

    await service.deleteAttachment(documentAttachment.id)
    expect(await attachmentRepository.findByBookingId(booking.id)).toEqual([
      expect.objectContaining({ id: photoAttachment.id }),
    ])
    expect(attachmentService.savedPaths.size).toBe(1)

    await service.deleteBooking(booking.id)

    expect(await bookingRepository.findById(booking.id)).toBeNull()
    expect(await linkRepository.findByBookingId(booking.id)).toEqual([])
    expect(await attachmentRepository.findByBookingId(booking.id)).toEqual([])
    expect(attachmentService.savedPaths.size).toBe(0)
    expect(
      attachmentService.deletedAttachments.map((attachment) => attachment.id),
    ).toEqual(
      expect.arrayContaining([documentAttachment.id, photoAttachment.id]),
    )
  })
})
