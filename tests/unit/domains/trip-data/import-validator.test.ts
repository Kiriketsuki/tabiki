import { describe, it, expect } from 'vitest'
import { validateForImport } from '@/domains/trip-data/validators/import-validator'
import { addDaysISO } from '@/domains/itinerary/utils/date-iso'
import type { TripFolder } from '@/lib/trkip-format'

// ---------------------------------------------------------------------------
// Fixture helpers
// ---------------------------------------------------------------------------

function makeFolder(overrides?: Partial<TripFolder>): TripFolder {
  return {
    trip: {
      type: 'trip' as const,
      format_version: '1.0',
      name: 'Test Trip',
      slug: 'test-trip',
      start_date: '2026-04-01',
      end_date: '2026-04-05',
      home_currency: 'USD',
      destinations: [{ name: 'Tokyo', lat: 35.6762, lng: 139.6503 }],
      body: '',
    },
    days: [],
    ...overrides,
  }
}

function makeDay(date: string, dayNumber: number, trip = 'test-trip') {
  return {
    type: 'day' as const,
    format_version: '1.0',
    trip,
    date,
    day_number: dayNumber,
    items: [] as { id: string; type: 'activity'; name: string }[],
    body: '',
  }
}

function makeItem(id: string) {
  return { id, type: 'activity' as const, name: `Item ${id}` }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('validateForImport', () => {
  it('keeps a saved day outside a shorter calendar', () => {
    const { trip } = makeFolder()
    const days = Array.from({ length: 901 }, (_, i) =>
      makeDay(addDaysISO('2026-03-31', i), i + 1),
    )
    const result = validateForImport({
      trip: { ...trip, end_date: '2028-09-16' },
      days,
    })
    expect(result.errors).toEqual([])
    expect(result.warnings).toMatchObject([{ code: 'DATE_OUT_OF_RANGE' }])
  })

  it('counts both end dates and checks the year even without day files', () => {
    const { trip } = makeFolder()
    const check = (end_date: string) =>
      validateForImport(makeFolder({ trip: { ...trip, end_date } })).errors
    expect(check('2028-09-16')).toEqual([])
    expect(check('2028-09-17')).toMatchObject([
      {
        code: 'TRIP_TOO_LONG',
        message:
          'This trip is too long for Tabiki. It has more than 900 days. Look at the year of its dates.',
      },
    ])
  })

  it('valid folder — no errors, no warnings', () => {
    const folder = makeFolder({
      days: [
        { ...makeDay('2026-04-01', 1), items: [makeItem('item-1')] },
        { ...makeDay('2026-04-02', 2), items: [makeItem('item-2')] },
      ],
    })

    const result = validateForImport(folder)

    expect(result.errors).toHaveLength(0)
    expect(result.warnings).toHaveLength(0)
  })

  it('duplicate dates — error reported for the repeated date', () => {
    const folder = makeFolder({
      days: [
        makeDay('2026-04-01', 1),
        makeDay('2026-04-02', 2),
        makeDay('2026-04-01', 3),
      ],
    })

    const result = validateForImport(folder)

    expect(result.errors).toHaveLength(1)
    expect(result.errors[0]).toEqual({
      code: 'DUPLICATE_ID',
      severity: 'error',
      field: 'days',
      message: 'Two days have the date 2026-04-01.',
    })
    expect(result.warnings).toHaveLength(0)
  })

  it('duplicate item IDs across days — error reported for the repeated ID', () => {
    const folder = makeFolder({
      days: [
        {
          ...makeDay('2026-04-01', 1),
          items: [makeItem('shared-id'), makeItem('item-a')],
        },
        {
          ...makeDay('2026-04-02', 2),
          items: [makeItem('shared-id'), makeItem('item-b')],
        },
      ],
    })

    const result = validateForImport(folder)

    expect(result.errors).toHaveLength(1)
    expect(result.errors[0]).toEqual({
      code: 'DUPLICATE_ID',
      severity: 'error',
      field: 'items',
      message:
        'Two stops have the same id: Item shared-id (2026-04-01), Item shared-id (2026-04-02).',
    })
    expect(result.warnings).toHaveLength(0)
  })

  it('slug mismatch — error reported for the mismatched day', () => {
    const folder = makeFolder({
      days: [
        makeDay('2026-04-01', 1, 'test-trip'),
        makeDay('2026-04-02', 2, 'wrong-trip'),
      ],
    })

    const result = validateForImport(folder)

    expect(result.errors).toHaveLength(1)
    expect(result.errors[0]).toEqual({
      code: 'ORPHAN_DAY',
      severity: 'error',
      field: '2026-04-02',
      message: 'The day 2026-04-02 belongs to another trip.',
    })
    expect(result.warnings).toHaveLength(0)
  })

  it('date outside trip range — warning (not error)', () => {
    const folder = makeFolder({
      days: [makeDay('2026-04-01', 1), makeDay('2026-04-10', 2)],
    })

    const result = validateForImport(folder)

    expect(result.errors).toHaveLength(0)
    expect(result.warnings).toHaveLength(1)
    expect(result.warnings[0]).toEqual({
      code: 'DATE_OUT_OF_RANGE',
      severity: 'warning',
      field: '2026-04-10',
      message: 'The day 2026-04-10 is before or after the trip.',
    })
  })

  it('multiple errors at once — all collected', () => {
    const folder = makeFolder({
      days: [
        { ...makeDay('2026-04-01', 1), items: [makeItem('dup-id')] },
        { ...makeDay('2026-04-01', 2), items: [makeItem('dup-id')] },
      ],
    })

    const result = validateForImport(folder)

    // Duplicate date + duplicate item ID — both must be present
    const fields = result.errors.map((e) => e.field)
    expect(fields).toContain('days')
    expect(fields).toContain('items')
    expect(result.errors).toHaveLength(2)
  })

  it('all checks run independently — slug mismatch and duplicate dates both reported', () => {
    const folder = makeFolder({
      days: [
        makeDay('2026-04-01', 1, 'test-trip'),
        makeDay('2026-04-02', 2, 'other-trip'),
        makeDay('2026-04-01', 3, 'test-trip'),
      ],
    })

    const result = validateForImport(folder)

    const dateError = result.errors.find((e) => e.field === 'days')
    const slugError = result.errors.find((e) => e.field === '2026-04-02')

    expect(dateError).toBeDefined()
    expect(dateError?.message).toBe('Two days have the date 2026-04-01.')

    expect(slugError).toBeDefined()
    expect(slugError?.message).toBe(
      'The day 2026-04-02 belongs to another trip.',
    )
  })

  it('booking with an unknown stop — warning that names the booking', () => {
    const folder = makeFolder()
    const booking = {
      id: 'hotel',
      type: 'generic' as const,
      name: 'Sample House',
      details: { custom_fields: {} },
      item_ids: ['no-such-stop'],
    }
    const result = validateForImport({
      ...folder,
      trip: { ...folder.trip, bookings: [booking] },
    })

    expect(result.errors).toEqual([])
    expect(result.warnings.map((warning) => warning.message)).toEqual([
      'The booking "Sample House" belongs to a stop that is not in the file.',
    ])
  })

  it('unreadable tags — warning, and the import leaves them out', () => {
    const folder = makeFolder()
    const result = validateForImport({
      ...folder,
      trip: { ...folder.trip, tags: [123] },
    })
    expect(result.errors).toEqual([])
    expect(result.warnings.map((warning) => warning.message)).toEqual([
      'Tabiki left out 1 entry of the tags that it cannot read.',
    ])
  })

  it('two days with one date — warning for a new trip, error for another one', () => {
    const folder = makeFolder({
      days: [makeDay('2026-04-01', 1), makeDay('2026-04-01', 2)],
    })
    expect(validateForImport(folder).errors).toHaveLength(1)

    const result = validateForImport(folder, { isNewTrip: true })
    expect(result.errors).toEqual([])
    expect(result.warnings.map((warning) => warning.message)).toEqual([
      'Two days have the date 2026-04-01.',
    ])
  })
})
