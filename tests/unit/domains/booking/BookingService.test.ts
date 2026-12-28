import { describe, expect, it, vi } from 'vitest'
import { sampleDevice } from '@test/helpers/backup-device'
import { makeMockAdapter } from '@test/helpers/makeMockAdapter'
import { BookingService } from '@/domains/booking/services/BookingService'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'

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
    vi.mocked(adapter.execute).mockResolvedValue([])
    const attachmentFiles = {
      listAttachmentPaths: vi
        .fn()
        .mockResolvedValue(['sample/ticket.pdf', 'sample/thumb.jpg']),
      deleteAttachment: vi.fn().mockResolvedValue(undefined),
    }
    const service = new BookingService(adapter, attachmentFiles as never)
    await service.deleteBooking('booking-1')

    expect(attachmentFiles.deleteAttachment).toHaveBeenCalledWith(
      'sample/ticket.pdf',
    )
    expect(attachmentFiles.deleteAttachment).toHaveBeenCalledWith(
      'sample/thumb.jpg',
    )
    expect(adapter.execute).toHaveBeenCalledBefore(
      attachmentFiles.deleteAttachment,
    )
    expect(adapter.execute).toHaveBeenNthCalledWith(
      1,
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
          file_path:
            'bookings/japan-2026/booking-1/attachment-1-confirmation.pdf',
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
      readAttachmentBlob: vi.fn(),
      readAttachmentUrl: vi.fn(),
    }

    const service = new BookingService(adapter, attachmentFiles as never)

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

  it.each([
    ['takes a file as saved when only its reading failed', 1, true],
    ['gives the error when the database stays silent', 9, false],
  ])('%s', async (_name, faults, isSaved) => {
    const { db } = await sampleDevice()
    let left = faults
    const shaky: ISqliteAdapter = {
      ...db,
      execute: (sql, params) =>
        sql.startsWith('SELECT * FROM booking_attachments WHERE id') &&
        left-- > 0
          ? Promise.reject(new Error('The database gave no answer.'))
          : db.execute(sql, params),
    }
    const store = {
      saveAttachment: () =>
        Promise.resolve({
          id: 'attachment-of-the-store',
          kind: 'document',
          filename: 'hotel.pdf',
          mime_type: 'application/pdf',
          file_path: 'sample-flight-out/hotel.pdf',
          size_bytes: 3,
          created_at: '2027-01-01',
        }),
      listAttachmentPaths: () => Promise.resolve([]),
    }
    const save = new BookingService(shaky, store as never).addAttachment({
      id: 'attachment-from-an-app',
      bookingId: 'sample-flight-out',
      kind: 'document',
      file: new File(['pdf'], 'hotel.pdf'),
    })
    if (isSaved)
      await expect(save).resolves.toMatchObject({
        id: 'attachment-from-an-app',
      })
    else await expect(save).rejects.toThrow('gave no answer')
  })
})
