// tests/unit/lib/trkip-format/validation/validate.test.ts
import { describe, it, expect } from 'vitest'
import {
  isValidDate,
  isValidTime,
  isValidItemType,
  isValidTripStatus,
  validateTripFields,
  validateDayFields,
} from '@/lib/trkip-format/validator/parse-validators'

describe('isValidDate', () => {
  it('accepts YYYY-MM-DD format', () => {
    expect(isValidDate('2026-04-10')).toBe(true)
  })

  it('rejects invalid dates', () => {
    expect(isValidDate('2026-13-01')).toBe(false)
    expect(isValidDate('not-a-date')).toBe(false)
    expect(isValidDate('2026/04/10')).toBe(false)
  })
})

describe('isValidTime', () => {
  it('accepts HH:MM format', () => {
    expect(isValidTime('09:30')).toBe(true)
    expect(isValidTime('23:59')).toBe(true)
  })

  it('rejects invalid times', () => {
    expect(isValidTime('25:00')).toBe(false)
    expect(isValidTime('9:30')).toBe(false)
    expect(isValidTime('noon')).toBe(false)
  })
})

describe('isValidItemType', () => {
  it('accepts known types', () => {
    expect(isValidItemType('activity')).toBe(true)
    expect(isValidItemType('meal')).toBe(true)
  })

  it('rejects unknown types', () => {
    expect(isValidItemType('sightseeing')).toBe(false)
  })
})

describe('isValidTripStatus', () => {
  it('accepts known statuses', () => {
    expect(isValidTripStatus('planning')).toBe(true)
  })

  it('rejects unknown statuses', () => {
    expect(isValidTripStatus('archived')).toBe(false)
  })
})

describe('validateTripFields', () => {
  const validTrip = {
    type: 'trip',
    format_version: '1.0',
    name: 'Test',
    slug: 'test',
    start_date: '2026-04-10',
    end_date: '2026-04-17',
    home_currency: 'USD',
    destinations: [{ name: 'Tokyo', lat: 35.67, lng: 139.65 }],
  }

  it('returns no errors for valid trip', () => {
    const result = validateTripFields(validTrip)
    expect(result.errors).toHaveLength(0)
  })

  it('returns error for missing required field', () => {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { name: _name, ...missing } = validTrip
    const result = validateTripFields(missing)
    expect(result.errors.some((e) => e.field === 'name')).toBe(true)
  })

  it('returns error for invalid date', () => {
    const result = validateTripFields({ ...validTrip, start_date: 'nope' })
    expect(result.errors.some((e) => e.field === 'start_date')).toBe(true)
  })

  it('takes a destination without coordinates', () => {
    const result = validateTripFields({
      ...validTrip,
      destinations: [
        { name: 'Tokyo' },
        { name: 'Kyoto', lat: null, lng: null },
      ],
    })
    expect(result.errors).toEqual([])
  })

  it('returns error for a coordinate that is not a number', () => {
    const result = validateTripFields({
      ...validTrip,
      destinations: [{ name: 'Tokyo', lat: '35.6', lng: 139.7 }],
    })
    expect(result.errors.map((e) => e.field)).toEqual(['destinations[0].lat'])
  })

  it('returns warning for unknown format_version', () => {
    const result = validateTripFields({ ...validTrip, format_version: '2.0' })
    expect(result.warnings.some((w) => w.field === 'format_version')).toBe(true)
    expect(result.errors).toHaveLength(0)
  })

  it('returns warning for unknown home_currency', () => {
    const result = validateTripFields({
      ...validTrip,
      home_currency: 'MONOPOLY',
    })
    expect(result.warnings.some((w) => w.field === 'home_currency')).toBe(true)
    expect(result.errors).toHaveLength(0)
  })

  it('returns no warning for valid home_currency', () => {
    const result = validateTripFields({ ...validTrip, home_currency: 'JPY' })
    expect(result.warnings.some((w) => w.field === 'home_currency')).toBe(false)
  })

  it('returns no error for valid bookings array', () => {
    const result = validateTripFields({
      ...validTrip,
      bookings: [
        {
          id: 'ana-nh203',
          type: 'flight',
          status: 'confirmed',
          name: 'ANA NH203',
          details: {
            airline: 'ANA',
            flight_number: 'NH203',
            departure_time: '10:30',
            arrival_time: '14:00',
            cabin_class: 'economy',
          },
          item_ids: ['visit-temple'],
        },
      ],
    })
    expect(result.errors).toHaveLength(0)
  })

  it('returns error when bookings is not an array', () => {
    const result = validateTripFields({ ...validTrip, bookings: 'nope' })
    expect(result.errors.some((e) => e.field === 'bookings')).toBe(true)
  })

  it('returns error when booking entry is missing required fields', () => {
    const result = validateTripFields({
      ...validTrip,
      bookings: [{ type: 'flight' }],
    })
    expect(result.errors.some((e) => e.field?.includes('bookings[0].id'))).toBe(
      true,
    )
    expect(
      result.errors.some((e) => e.field?.includes('bookings[0].name')),
    ).toBe(true)
  })

  it('returns warning when end_date is before start_date', () => {
    const result = validateTripFields({
      ...validTrip,
      start_date: '2026-04-20',
      end_date: '2026-04-10',
    })
    expect(
      result.warnings.some(
        (w) =>
          w.field === 'end_date' && w.message.includes('before start_date'),
      ),
    ).toBe(true)
    expect(result.errors).toHaveLength(0)
  })

  it('returns no warning when dates are in correct order', () => {
    const result = validateTripFields(validTrip)
    expect(result.warnings.some((w) => w.field === 'end_date')).toBe(false)
  })

  it('returns no warning when start_date equals end_date', () => {
    const result = validateTripFields({
      ...validTrip,
      start_date: '2026-04-10',
      end_date: '2026-04-10',
    })
    expect(result.warnings.some((w) => w.field === 'end_date')).toBe(false)
  })
})

describe('validateDayFields', () => {
  const validDay = {
    type: 'day',
    format_version: '1.0',
    trip: 'test-trip',
    date: '2026-04-11',
    day_number: 2,
    items: [{ id: 'test-a1b2', type: 'activity', name: 'Test' }],
  }

  it('returns no errors for valid day', () => {
    const result = validateDayFields(validDay)
    expect(result.errors).toHaveLength(0)
  })

  it('returns error for missing items', () => {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { items: _items, ...missing } = validDay
    const result = validateDayFields(missing)
    expect(result.errors.some((e) => e.field === 'items')).toBe(true)
  })

  it('returns error for invalid item type', () => {
    const result = validateDayFields({
      ...validDay,
      items: [{ id: 'x-a1b2', type: 'invalid', name: 'X' }],
    })
    expect(result.errors.some((e) => e.field?.includes('type'))).toBe(true)
  })

  it('returns warning for invalid time_start', () => {
    const result = validateDayFields({
      ...validDay,
      items: [
        { id: 'x-a1b2', type: 'activity', name: 'X', time_start: 'noon' },
      ],
    })
    expect(result.warnings.some((w) => w.field?.includes('time_start'))).toBe(
      true,
    )
  })

  it('returns warning for duplicate item IDs', () => {
    const result = validateDayFields({
      ...validDay,
      items: [
        { id: 'same-a1b2', type: 'activity', name: 'A' },
        { id: 'same-a1b2', type: 'meal', name: 'B' },
      ],
    })
    expect(result.warnings.some((w) => w.message.includes('Duplicate'))).toBe(
      true,
    )
  })

  it('returns error for day_number that is not a positive integer', () => {
    for (const bad of [1.5, -1, 0, Infinity]) {
      const result = validateDayFields({ ...validDay, day_number: bad })
      expect(result.errors.some((e) => e.field === 'day_number')).toBe(true)
    }
  })

  it('returns error for cost missing amount', () => {
    const result = validateDayFields({
      ...validDay,
      items: [
        {
          id: 'x-a1b2',
          type: 'activity',
          name: 'X',
          cost: { currency: 'USD' },
        },
      ],
    })
    expect(result.errors.some((e) => e.field === 'items[0].cost.amount')).toBe(
      true,
    )
  })

  it('returns error for cost missing currency', () => {
    const result = validateDayFields({
      ...validDay,
      items: [
        { id: 'x-a1b2', type: 'activity', name: 'X', cost: { amount: 500 } },
      ],
    })
    expect(
      result.errors.some((e) => e.field === 'items[0].cost.currency'),
    ).toBe(true)
  })

  it('returns error for empty cost object', () => {
    const result = validateDayFields({
      ...validDay,
      items: [{ id: 'x-a1b2', type: 'activity', name: 'X', cost: {} }],
    })
    expect(result.errors.some((e) => e.field?.includes('cost.amount'))).toBe(
      true,
    )
    expect(result.errors.some((e) => e.field?.includes('cost.currency'))).toBe(
      true,
    )
  })

  it('returns no error for valid cost', () => {
    const result = validateDayFields({
      ...validDay,
      items: [
        {
          id: 'x-a1b2',
          type: 'activity',
          name: 'X',
          cost: { amount: 500, currency: 'USD' },
        },
      ],
    })
    expect(result.errors.some((e) => e.field?.includes('cost'))).toBe(false)
  })

  it('returns warning for non-integer cost.amount', () => {
    const result = validateDayFields({
      ...validDay,
      items: [
        {
          id: 'x-a1b2',
          type: 'activity',
          name: 'X',
          cost: { amount: 1.5, currency: 'USD' },
        },
      ],
    })
    expect(
      result.warnings.some((w) => w.field === 'items[0].cost.amount'),
    ).toBe(true)
  })

  it('returns warning for unknown cost.currency', () => {
    const result = validateDayFields({
      ...validDay,
      items: [
        {
          id: 'x-a1b2',
          type: 'activity',
          name: 'X',
          cost: { amount: 100, currency: 'XYZ' },
        },
      ],
    })
    expect(
      result.warnings.some((w) => w.field === 'items[0].cost.currency'),
    ).toBe(true)
  })

  it('returns error for location missing name', () => {
    const result = validateDayFields({
      ...validDay,
      items: [
        {
          id: 'x-a1b2',
          type: 'activity',
          name: 'X',
          location: { lat: 35.6, lng: 139.7 },
        },
      ],
    })
    expect(
      result.errors.some((e) => e.field === 'items[0].location.name'),
    ).toBe(true)
  })

  it('returns no error for valid location', () => {
    const result = validateDayFields({
      ...validDay,
      items: [
        {
          id: 'x-a1b2',
          type: 'activity',
          name: 'X',
          location: { name: 'Tokyo', lat: 35.6, lng: 139.7 },
        },
      ],
    })
    expect(result.errors.some((e) => e.field?.includes('location'))).toBe(false)
  })
})
