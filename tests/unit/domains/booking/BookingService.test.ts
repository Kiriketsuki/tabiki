import { describe, expect, it, vi } from 'vitest'
import { makeMockAdapter } from '@test/helpers/makeMockAdapter'
import { BookingService } from '@/domains/booking/services/BookingService'

describe('BookingService', () => {
  it('blocks invalid status transitions', async () => {
    const adapter = makeMockAdapter()
    vi.mocked(adapter.execute).mockResolvedValue([
      {
        id: 'booking-1',
        trip_id: 'japan-2026',
        type: 'generic',
        status: 'cancelled',
        name: 'Old Reservation',
        confirmation_code: null,
        provider: null,
        date_start: null,
        date_end: null,
        cost_amount: null,
        cost_currency: null,
        notes: null,
        extra_fields: JSON.stringify({ details: { custom_fields: {} } }),
        created_at: '2026-04-01T00:00:00.000Z',
        updated_at: '2026-04-01T00:00:00.000Z',
      },
    ])

    const service = new BookingService(adapter)

    await expect(
      service.updateBooking({
        id: 'booking-1',
        trip_id: 'japan-2026',
        type: 'generic',
        status: 'pending',
        name: 'Old Reservation',
        details: { custom_fields: {} },
        created_at: '2026-04-01T00:00:00.000Z',
        updated_at: '2026-04-01T00:00:00.000Z',
      }),
    ).rejects.toThrow('Invalid booking status transition')
  })

  it('deletes DB row before cleaning up attachment files', async () => {
    const adapter = makeMockAdapter()
    vi.mocked(adapter.execute)
      .mockResolvedValueOnce([
        {
          id: 'attachment-1',
          booking_id: 'booking-1',
          kind: 'document',
          filename: 'confirmation.pdf',
          mime_type: 'application/pdf',
          file_path: 'bookings/japan-2026/booking-1/attachment-1-confirmation.pdf',
          thumbnail_path: 'bookings/japan-2026/booking-1/attachment-1-thumb.jpg',
          size_bytes: 12345,
          created_at: '2026-04-01T00:00:00.000Z',
        },
      ])
      .mockResolvedValueOnce([])

    const attachmentFiles = {
      saveAttachment: vi.fn(),
      deleteAttachment: vi.fn().mockResolvedValue(undefined),
      deleteAttachmentFiles: vi.fn().mockResolvedValue(undefined),
      readAttachmentBlob: vi.fn(),
      readAttachmentUrl: vi.fn(),
    }

    const service = new BookingService(
      adapter,
      attachmentFiles as never,
    )
    await service.deleteBooking('booking-1')

    expect(attachmentFiles.deleteAttachmentFiles).toHaveBeenCalledWith({
      id: 'attachment-1',
      booking_id: 'booking-1',
      kind: 'document',
      filename: 'confirmation.pdf',
      mime_type: 'application/pdf',
      file_path: 'bookings/japan-2026/booking-1/attachment-1-confirmation.pdf',
      thumbnail_path: 'bookings/japan-2026/booking-1/attachment-1-thumb.jpg',
      size_bytes: 12345,
      created_at: '2026-04-01T00:00:00.000Z',
    })
    expect(adapter.execute).toHaveBeenLastCalledWith(
      'DELETE FROM bookings WHERE id = ?',
      ['booking-1'],
    )
  })

  it('creates attachment metadata after saving the file', async () => {
    const adapter = makeMockAdapter()
    vi.mocked(adapter.execute)
      .mockResolvedValueOnce([
        {
          id: 'booking-1',
          trip_id: 'japan-2026',
          type: 'generic',
          status: 'pending',
          name: 'Pocket WiFi Rental',
          confirmation_code: null,
          provider: null,
          date_start: null,
          date_end: null,
          cost_amount: null,
          cost_currency: null,
          notes: null,
          extra_fields: JSON.stringify({ details: { custom_fields: {} } }),
          created_at: '2026-04-01T00:00:00.000Z',
          updated_at: '2026-04-01T00:00:00.000Z',
        },
      ])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id: 'attachment-1',
          booking_id: 'booking-1',
          kind: 'document',
          filename: 'confirmation.pdf',
          mime_type: 'application/pdf',
          file_path: 'bookings/japan-2026/booking-1/attachment-1-confirmation.pdf',
          thumbnail_path: null,
          size_bytes: 12345,
          created_at: '2026-04-01T00:00:00.000Z',
        },
      ])

    const attachmentFiles = {
      saveAttachment: vi.fn().mockResolvedValue({
        id: 'attachment-1',
        filename: 'confirmation.pdf',
        mimeType: 'application/pdf',
        filePath: 'bookings/japan-2026/booking-1/attachment-1-confirmation.pdf',
        thumbnailPath: undefined,
        sizeBytes: 12345,
      }),
      deleteAttachment: vi.fn(),
      deleteAttachmentFiles: vi.fn(),
      readAttachmentBlob: vi.fn(),
      readAttachmentUrl: vi.fn(),
    }

    const service = new BookingService(
      adapter,
      attachmentFiles as never,
    )

    const attachment = await service.addAttachment({
      tripId: 'japan-2026',
      bookingId: 'booking-1',
      kind: 'document',
      file: new File(['pdf'], 'confirmation.pdf', {
        type: 'application/pdf',
      }),
    })

    expect(attachmentFiles.saveAttachment).toHaveBeenCalledOnce()
    expect(attachment.filename).toBe('confirmation.pdf')
  })
})
