import { describe, it, expect } from 'vitest'
import {
  tripToRow,
  dayToRow,
  destToRow,
  itemToRow,
} from '@/domains/trip-data/mappers/row-fns'
import type {
  PersistedTrip,
  PersistedDestination,
  PersistedDay,
} from '@/domains/trip/models/persisted'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'

// ---------------------------------------------------------------------------
// tripToRow
// ---------------------------------------------------------------------------

const sampleTrip: PersistedTrip = {
  id: 'tokyo-2026',
  slug: 'tokyo-2026',
  format_version: '1.0',
  name: 'Tokyo 2026',
  start_date: '2026-04-01',
  end_date: '2026-04-10',
  home_currency: 'SGD',
  status: 'planning',
  body: '# My Trip',
  created_at: '2026-03-25T00:00:00.000Z',
  updated_at: '2026-03-25T00:00:00.000Z',
}

describe('tripToRow()', () => {
  it('maps slug to row id', () => {
    const row = tripToRow(sampleTrip)
    expect(row.id).toBe('tokyo-2026')
    expect(row).not.toHaveProperty('slug')
  })

  it('maps all core fields', () => {
    const row = tripToRow(sampleTrip)
    expect(row.format_version).toBe('1.0')
    expect(row.name).toBe('Tokyo 2026')
    expect(row.start_date).toBe('2026-04-01')
    expect(row.end_date).toBe('2026-04-10')
    expect(row.home_currency).toBe('SGD')
    expect(row.status).toBe('planning')
    expect(row.body).toBe('# My Trip')
    expect(row.created_at).toBe('2026-03-25T00:00:00.000Z')
    expect(row.updated_at).toBe('2026-03-25T00:00:00.000Z')
  })

  it('defaults status to "planning" when undefined', () => {
    const trip = {
      ...sampleTrip,
      status: undefined as unknown as PersistedTrip['status'],
    }
    const row = tripToRow(trip)
    expect(row.status).toBe('planning')
  })

  it('serializes extra_fields as null when no extra keys', () => {
    const row = tripToRow(sampleTrip)
    expect(row.extra_fields).toBeNull()
  })

  it('serializes extra_fields as JSON when extra keys present', () => {
    const trip = { ...sampleTrip, custom_note: 'hello' }
    const row = tripToRow(trip as PersistedTrip)
    expect(JSON.parse(row.extra_fields as string)).toEqual({
      custom_note: 'hello',
    })
  })
})

// ---------------------------------------------------------------------------
// dayToRow
// ---------------------------------------------------------------------------

const sampleDay: PersistedDay = {
  id: 'day-abc123',
  trip_id: 'tokyo-2026',
  format_version: '1.0',
  date: '2026-04-01',
  day_number: 1,
  title: 'Arrival Day',
  cities: ['Tokyo'],
  body: '# Day 1',
}

describe('dayToRow()', () => {
  it('maps all core fields', () => {
    const row = dayToRow(sampleDay)
    expect(row.id).toBe('day-abc123')
    expect(row.trip_id).toBe('tokyo-2026')
    expect(row.format_version).toBe('1.0')
    expect(row.date).toBe('2026-04-01')
    expect(row.day_number).toBe(1)
    expect(row.title).toBe('Arrival Day')
    expect(row.body).toBe('# Day 1')
  })

  it('serializes cities array to JSON string', () => {
    const row = dayToRow(sampleDay)
    expect(row.cities).toBe('["Tokyo"]')
  })

  it('sets cities to null when undefined', () => {
    const day = { ...sampleDay, cities: undefined }
    const row = dayToRow(day)
    expect(row.cities).toBeNull()
  })

  it('sets title to null when undefined', () => {
    const day = { ...sampleDay, title: undefined }
    const row = dayToRow(day)
    expect(row.title).toBeNull()
  })

  it('serializes extra_fields as null when no extra keys', () => {
    const row = dayToRow(sampleDay)
    expect(row.extra_fields).toBeNull()
  })
})

// ---------------------------------------------------------------------------
// destToRow
// ---------------------------------------------------------------------------

const sampleDest: PersistedDestination = {
  id: 'dest-abc123',
  trip_id: 'tokyo-2026',
  name: 'Tokyo',
  lat: 35.6762,
  lng: 139.6503,
  country: 'Japan',
  sort_order: 0,
}

describe('destToRow()', () => {
  it('maps all core fields', () => {
    const row = destToRow(sampleDest)
    expect(row.id).toBe('dest-abc123')
    expect(row.trip_id).toBe('tokyo-2026')
    expect(row.name).toBe('Tokyo')
    expect(row.lat).toBe(35.6762)
    expect(row.lng).toBe(139.6503)
    expect(row.country).toBe('Japan')
    expect(row.sort_order).toBe(0)
  })

  it('sets country to null when undefined', () => {
    const dest = { ...sampleDest, country: undefined }
    const row = destToRow(dest)
    expect(row.country).toBeNull()
  })

  it('serializes extra_fields as null when no extra keys', () => {
    const row = destToRow(sampleDest)
    expect(row.extra_fields).toBeNull()
  })

  it('serializes extra_fields as JSON when extra keys present', () => {
    const dest = { ...sampleDest, custom: 'data' }
    const row = destToRow(dest as PersistedDestination)
    expect(JSON.parse(row.extra_fields as string)).toEqual({ custom: 'data' })
  })
})

// ---------------------------------------------------------------------------
// itemToRow
// ---------------------------------------------------------------------------

const sampleItem: PersistedItem = {
  id: 'visit-temple-a3b9',
  day_id: 'day-abc123',
  type: 'activity',
  name: 'Visit Temple',
  time_start: '09:00',
  time_end: '11:00',
  duration: 120,
  category: 'sightseeing',
  booked: true,
  sort_order: 0,
  location: {
    name: 'Senso-ji',
    address: 'Asakusa',
    lat: 35.7148,
    lng: 139.7967,
    place_id: 'place123',
  },
  cost: {
    amount: 0,
    currency: 'JPY',
  },
}

describe('itemToRow()', () => {
  it('maps all core fields', () => {
    const row = itemToRow(sampleItem)
    expect(row.id).toBe('visit-temple-a3b9')
    expect(row.day_id).toBe('day-abc123')
    expect(row.type).toBe('activity')
    expect(row.name).toBe('Visit Temple')
    expect(row.time_start).toBe('09:00')
    expect(row.time_end).toBe('11:00')
    expect(row.duration).toBe(120)
    expect(row.category).toBe('sightseeing')
    expect(row.sort_order).toBe(0)
  })

  it('flattens location to location_* columns', () => {
    const row = itemToRow(sampleItem)
    expect(row.location_name).toBe('Senso-ji')
    expect(row.location_address).toBe('Asakusa')
    expect(row.location_lat).toBe(35.7148)
    expect(row.location_lng).toBe(139.7967)
    expect(row.location_place_id).toBe('place123')
  })

  it('flattens cost to cost_* columns', () => {
    const row = itemToRow(sampleItem)
    expect(row.cost_amount).toBe(0)
    expect(row.cost_currency).toBe('JPY')
  })

  it('converts booked true to 1', () => {
    const row = itemToRow(sampleItem)
    expect(row.booked).toBe(1)
  })

  it('converts booked false to 0', () => {
    const row = itemToRow({ ...sampleItem, booked: false })
    expect(row.booked).toBe(0)
  })

  it('sets booked to null when undefined', () => {
    const row = itemToRow({ ...sampleItem, booked: undefined })
    expect(row.booked).toBeNull()
  })

  it('sets location_* columns to null when location is undefined', () => {
    const row = itemToRow({ ...sampleItem, location: undefined })
    expect(row.location_name).toBeNull()
    expect(row.location_address).toBeNull()
    expect(row.location_lat).toBeNull()
    expect(row.location_lng).toBeNull()
    expect(row.location_place_id).toBeNull()
  })

  it('sets cost_* columns to null when cost is undefined', () => {
    const row = itemToRow({ ...sampleItem, cost: undefined })
    expect(row.cost_amount).toBeNull()
    expect(row.cost_currency).toBeNull()
  })

  it('sets optional scalar fields to null when undefined', () => {
    const item = {
      ...sampleItem,
      time_start: undefined,
      time_end: undefined,
      duration: undefined,
      category: undefined,
    }
    const row = itemToRow(item)
    expect(row.time_start).toBeNull()
    expect(row.time_end).toBeNull()
    expect(row.duration).toBeNull()
    expect(row.category).toBeNull()
  })

  it('serializes extra_fields as null when no extra keys', () => {
    const row = itemToRow(sampleItem)
    expect(row.extra_fields).toBeNull()
  })

  it('serializes extra_fields as JSON when extra keys present', () => {
    const item = { ...sampleItem, notes: 'great view' }
    const row = itemToRow(item as PersistedItem)
    expect(JSON.parse(row.extra_fields as string)).toEqual({
      notes: 'great view',
    })
  })
})
