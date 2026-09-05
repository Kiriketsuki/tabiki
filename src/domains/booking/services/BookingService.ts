import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import type {
  BookingAttachmentKind,
  PersistedBooking,
  PersistedBookingAttachment,
  PersistedBookingItemLink,
} from '@/domains/booking/models/persisted'
import { canTransitionBookingStatus } from '@/domains/booking/models/booking-types'
import { BookingRepository } from '@/domains/booking/repositories/BookingRepository'
import { BookingItemLinkRepository } from '@/domains/booking/repositories/BookingItemLinkRepository'
import { BookingAttachmentRepository } from '@/domains/booking/repositories/BookingAttachmentRepository'
import { AttachmentService } from './AttachmentService'
import { generateBookingId } from '@/domains/booking/models/ids'

export interface BookingWriteInput {
  readonly id?: string
  readonly trip_id: string
  readonly type: PersistedBooking['type']
  readonly status: PersistedBooking['status']
  readonly name: string
  readonly confirmation_code?: string
  readonly provider?: string
  readonly date_start?: string
  readonly date_end?: string
  readonly cost_amount?: number
  readonly cost_currency?: string
  readonly notes?: string
  readonly details: PersistedBooking['details']
}

export interface AttachmentWriteInput {
  readonly kind: BookingAttachmentKind
  readonly file: File
}

export interface AttachmentCreateInput extends AttachmentWriteInput {
  readonly bookingId: string
  readonly tripId?: string
}

function isBookingRepository(
  value: BookingRepository | ISqliteAdapter,
): value is BookingRepository {
  return value instanceof BookingRepository
}

export class BookingService {
  readonly #bookingRepository: BookingRepository
  readonly #bookingItemLinkRepository: BookingItemLinkRepository
  readonly #bookingAttachmentRepository: BookingAttachmentRepository
  readonly #attachmentService: AttachmentService

  constructor(
    bookingRepository: BookingRepository,
    bookingItemLinkRepository: BookingItemLinkRepository,
    bookingAttachmentRepository: BookingAttachmentRepository,
    attachmentService?: AttachmentService,
  )
  constructor(db: ISqliteAdapter, attachmentService?: AttachmentService)
  constructor(
    bookingRepositoryOrDb: BookingRepository | ISqliteAdapter,
    bookingItemLinkRepositoryOrAttachmentService?:
      | BookingItemLinkRepository
      | AttachmentService,
    bookingAttachmentRepository?: BookingAttachmentRepository,
    attachmentService = new AttachmentService(),
  ) {
    if (isBookingRepository(bookingRepositoryOrDb)) {
      this.#bookingRepository = bookingRepositoryOrDb
      this.#bookingItemLinkRepository =
        bookingItemLinkRepositoryOrAttachmentService as BookingItemLinkRepository
      this.#bookingAttachmentRepository =
        bookingAttachmentRepository as BookingAttachmentRepository
      this.#attachmentService = attachmentService
      return
    }

    const db = bookingRepositoryOrDb
    this.#bookingRepository = new BookingRepository(db)
    this.#bookingItemLinkRepository = new BookingItemLinkRepository(db)
    this.#bookingAttachmentRepository = new BookingAttachmentRepository(db)
    this.#attachmentService =
      (bookingItemLinkRepositoryOrAttachmentService as
        | AttachmentService
        | undefined) ?? attachmentService
  }

  async findByTripId(tripId: string): Promise<PersistedBooking[]> {
    return this.#bookingRepository.findByTripId(tripId)
  }

  async findById(bookingId: string): Promise<PersistedBooking | null> {
    return this.#bookingRepository.findById(bookingId)
  }

  async findLinksByBookingId(
    bookingId: string,
  ): Promise<PersistedBookingItemLink[]> {
    return this.#bookingItemLinkRepository.findByBookingId(bookingId)
  }

  async findLinksByItemId(itemId: string): Promise<PersistedBookingItemLink[]> {
    return this.#bookingItemLinkRepository.findByItemId(itemId)
  }

  async findAttachmentsByBookingId(
    bookingId: string,
  ): Promise<PersistedBookingAttachment[]> {
    return this.#bookingAttachmentRepository.findByBookingId(bookingId)
  }

  async createBooking(
    input: BookingWriteInput | PersistedBooking,
    linkedItemIds: readonly string[] = [],
  ): Promise<PersistedBooking> {
    const now = new Date().toISOString()
    const created = await this.#bookingRepository.create({
      ...input,
      id: input.id ?? generateBookingId(String(input.name)),
      created_at: 'created_at' in input ? input.created_at : now,
      updated_at: now,
    } as PersistedBooking)

    await this.#bookingItemLinkRepository.replaceLinks(
      created.id,
      linkedItemIds,
    )
    return created
  }

  async updateBooking(
    input: PersistedBooking,
    linkedItemIds?: readonly string[],
  ): Promise<PersistedBooking> {
    const existing = await this.#bookingRepository.findById(input.id)
    if (!existing) {
      throw new Error(`Booking "${input.id}" not found`)
    }

    if (!canTransitionBookingStatus(existing.status, input.status)) {
      throw new Error(
        `Invalid booking status transition: ${existing.status} -> ${input.status}`,
      )
    }

    const updated = await this.#bookingRepository.update({
      ...input,
      created_at: existing.created_at,
    })

    if (linkedItemIds !== undefined) {
      await this.#bookingItemLinkRepository.replaceLinks(
        updated.id,
        linkedItemIds,
      )
    }

    return updated
  }

  async deleteBooking(bookingId: string): Promise<void> {
    const attachments =
      await this.#bookingAttachmentRepository.findByBookingId(bookingId)

    await this.#bookingRepository.delete(bookingId)

    for (const attachment of attachments) {
      try {
        await this.#attachmentService.deleteAttachmentFiles(attachment)
      } catch (error) {
        console.error(
          `Failed to delete attachment files for "${attachment.id}":`,
          error,
        )
      }
    }
  }

  async replaceLinkedItems(
    bookingId: string,
    itemIds: readonly string[],
  ): Promise<void> {
    const booking = await this.#bookingRepository.findById(bookingId)
    if (!booking) {
      throw new Error(`Booking "${bookingId}" not found`)
    }
    await this.#bookingItemLinkRepository.replaceLinks(bookingId, itemIds)
  }

  async addAttachment(
    bookingId: string,
    input: AttachmentWriteInput,
  ): Promise<PersistedBookingAttachment>
  async addAttachment(
    input: AttachmentCreateInput,
  ): Promise<PersistedBookingAttachment>
  async addAttachment(
    bookingIdOrInput: string | AttachmentCreateInput,
    maybeInput?: AttachmentWriteInput,
  ): Promise<PersistedBookingAttachment> {
    const normalized =
      typeof bookingIdOrInput === 'string'
        ? {
            bookingId: bookingIdOrInput,
            kind: maybeInput?.kind as BookingAttachmentKind,
            file: maybeInput?.file as File,
          }
        : bookingIdOrInput

    const booking = await this.#bookingRepository.findById(normalized.bookingId)
    if (!booking) {
      throw new Error(`Booking "${normalized.bookingId}" not found`)
    }

    const stored = await this.#attachmentService.saveAttachment({
      bookingId: normalized.bookingId,
      kind: normalized.kind,
      file: normalized.file,
      filename: normalized.file.name,
      mimeType: normalized.file.type,
    })

    return this.#bookingAttachmentRepository.create({
      id: stored.id,
      booking_id: normalized.bookingId,
      kind: stored.kind,
      filename: stored.filename,
      mime_type: stored.mime_type,
      file_path: stored.file_path,
      thumbnail_path: stored.thumbnail_path,
      size_bytes: stored.size_bytes,
      created_at: stored.created_at,
    })
  }

  async deleteAttachment(attachmentId: string): Promise<void> {
    const attachment =
      await this.#bookingAttachmentRepository.findById(attachmentId)
    if (!attachment) {
      return
    }

    await this.#bookingAttachmentRepository.delete(attachmentId)
    try {
      await this.#attachmentService.deleteAttachmentFiles(attachment)
    } catch (error) {
      console.error(
        `Failed to delete attachment files for "${attachmentId}":`,
        error,
      )
    }
  }

  async createAttachmentUrl(attachmentId: string): Promise<string | null> {
    const attachment =
      await this.#bookingAttachmentRepository.findById(attachmentId)
    if (!attachment) {
      return null
    }

    return this.#attachmentService.createObjectUrl(attachment.file_path)
  }

  revokeAttachmentUrl(url: string): void {
    this.#attachmentService.revokeObjectUrl(url)
  }
}
