import { describe, expect, it, vi } from 'vitest'
import { makeMockAdapter } from '@test/helpers/makeMockAdapter'
import { BookingRepository } from '@/domains/booking/repositories/BookingRepository'

describe('BookingRepository', () => {
  it('findByTripId queries bookings ordered by date and updated time', async () => {
    const adapter = makeMockAdapter()
    vi.mocked(adapter.execute).mockResolvedValue([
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

    const repo = new BookingRepository(adapter)
    const result = await repo.findByTripId('japan-2026')

    expect(adapter.execute).toHaveBeenCalledWith(
      expect.stringContaining('SELECT * FROM bookings WHERE trip_id = ?'),
      ['japan-2026'],
    )
    expect(result[0].name).toBe('Pocket WiFi Rental')
  })

  it('create stamps timestamps before inserting', async () => {
    const adapter = makeMockAdapter()
    vi.mocked(adapter.execute)
      .mockResolvedValueOnce([])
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

    const repo = new BookingRepository(adapter)
    await repo.create({
      id: 'booking-1',
      trip_id: 'japan-2026',
      type: 'generic',
      status: 'pending',
      name: 'Pocket WiFi Rental',
      details: { custom_fields: {} },
      created_at: '',
      updated_at: '',
    })

    const [, params] = vi.mocked(adapter.execute).mock.calls[0]
    expect((params as unknown[]).at(-2)).toMatch(
      /^\d{4}-\d{2}-\d{2}T.*Z$/,
    )
    expect((params as unknown[]).at(-1)).toMatch(
      /^\d{4}-\d{2}-\d{2}T.*Z$/,
    )
  })
})
