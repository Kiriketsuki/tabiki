import { describe, it, expect } from 'vitest'
import type {
  PersistedTrip,
  PersistedDestination,
  PersistedDay,
  FullTrip,
} from '@/domains/trip/models/persisted'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type {
  PersistedBooking,
  PersistedBookingItemLink,
  PersistedBookingAttachment,
} from '@/domains/booking/models/persisted'
import {
  reverseMapTrip,
  reverseMapItem,
  reverseMapDay,
  reverseMapBookings,
  reverseMapFolder,
} from '@/domains/trip-data/mappers/reverse-mapper'

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const NOW = '2026-03-26T00:00:00.000Z'

const samplePersistedTrip: PersistedTrip = {
  id: 'japan-2026',
  slug: 'japan-2026',
  format_version: '1.0',
  name: 'Japan 2026',
  start_date: '2026-04-01',
  end_date: '2026-04-05',
  home_currency: 'JPY',
  status: 'planning',
  body: 'Trip notes',
  created_at: NOW,
  updated_at: NOW,
}

const sampleDest1: PersistedDestination = {
  id: 'dest-1',
  trip_id: 'japan-2026',
  name: 'Tokyo',
  lat: 35.6762,
  lng: 139.6503,
  country: 'Japan',
  sort_order: 0,
}

const sampleDest2: PersistedDestination = {
  id: 'dest-2',
  trip_id: 'japan-2026',
  name: 'Kyoto',
  lat: 35.0116,
  lng: 135.7681,
  sort_order: 1,
}

const samplePersistedDay: PersistedDay = {
  id: 'japan-2026/2026-04-01-abc',
  trip_id: 'japan-2026',
  format_version: '1.0',
  date: '2026-04-01',
  day_number: 1,
  title: 'Arrival Day',
  cities: ['Tokyo'],
  body: 'Day 1 notes',
}

const samplePersistedItem: PersistedItem = {
  id: 'visit-temple',
  day_id: 'japan-2026/2026-04-01-abc',
  type: 'activity',
  name: 'Visit Temple',
  location: { name: 'Senso-ji' },
  cost: { amount: 1250, currency: 'JPY' },
  sort_order: 0,
}

const samplePersistedBooking: PersistedBooking = {
  id: 'ana-nh203',
  trip_id: 'japan-2026',
  type: 'flight',
  status: 'confirmed',
  name: 'ANA NH203',
  confirmation_code: 'ABC123',
  provider: 'ANA',
  date_start: '2026-04-01',
  date_end: '2026-04-01',
  details: {
    airline: 'ANA',
    flight_number: 'NH203',
    departure_time: '10:30',
    arrival_time: '14:00',
    cabin_class: 'economy',
  },
  created_at: NOW,
  updated_at: NOW,
}

const sampleBookingLink: PersistedBookingItemLink = {
  booking_id: 'ana-nh203',
  item_id: 'visit-temple',
}

const sampleBookingAttachment: PersistedBookingAttachment = {
  id: 'ana-confirmation',
  booking_id: 'ana-nh203',
  kind: 'document',
  filename: 'ana-confirmation.pdf',
  mime_type: 'application/pdf',
  file_path: 'bookings/japan-2026/ana-nh203/ana-confirmation.pdf',
  size_bytes: 1024,
  created_at: NOW,
}

// ---------------------------------------------------------------------------
// reverseMapTrip
// ---------------------------------------------------------------------------

describe('reverseMapTrip()', () => {
  it('sets type to "trip"', () => {
    const result = reverseMapTrip(samplePersistedTrip, [], [])
    expect(result.type).toBe('trip')
  })

  it('maps all core fields correctly', () => {
    const result = reverseMapTrip(samplePersistedTrip, [], [])
    expect(result.format_version).toBe('1.0')
    expect(result.name).toBe('Japan 2026')
    expect(result.slug).toBe('japan-2026')
    expect(result.start_date).toBe('2026-04-01')
    expect(result.end_date).toBe('2026-04-05')
    expect(result.home_currency).toBe('JPY')
    expect(result.status).toBe('planning')
    expect(result.body).toBe('Trip notes')
  })

  it('strips DB-only fields: id, created_at, updated_at', () => {
    const result = reverseMapTrip(samplePersistedTrip, [], [])
    expect(result).not.toHaveProperty('id')
    expect(result).not.toHaveProperty('created_at')
    expect(result).not.toHaveProperty('updated_at')
  })

  it('merges extra fields from the index signature', () => {
    const trip: PersistedTrip = {
      ...samplePersistedTrip,
      custom_note: 'some note',
    }
    const result = reverseMapTrip(trip, [], [])
    expect(result['custom_note']).toBe('some note')
  })

  it('preserves booking links and attachment metadata', () => {
    const result = reverseMapBookings(
      [samplePersistedBooking],
      [sampleBookingLink],
      [sampleBookingAttachment],
    )
    expect(result).toHaveLength(1)
    expect(result[0].item_ids).toEqual(['visit-temple'])
    expect(result[0].attachments).toHaveLength(1)
    expect(result[0].attachments?.[0].filename).toBe(
      'ana-confirmation.pdf',
    )
  })

  it('injects tags when tags.length > 0', () => {
    const result = reverseMapTrip(
      samplePersistedTrip,
      [],
      ['asia', 'adventure'],
    )
    expect(result['tags']).toEqual(['asia', 'adventure'])
  })

  it('does not add tags property when tags array is empty', () => {
    const result = reverseMapTrip(samplePersistedTrip, [], [])
    expect(result).not.toHaveProperty('tags')
  })

  it('sorts destinations by sort_order', () => {
    const result = reverseMapTrip(
      samplePersistedTrip,
      [sampleDest2, sampleDest1],
      [],
    )
    expect(result.destinations[0].name).toBe('Tokyo')
    expect(result.destinations[1].name).toBe('Kyoto')
  })

  it('strips id, trip_id, sort_order from destinations', () => {
    const result = reverseMapTrip(samplePersistedTrip, [sampleDest1], [])
    const dest = result.destinations[0]
    expect(dest).not.toHaveProperty('id')
    expect(dest).not.toHaveProperty('trip_id')
    expect(dest).not.toHaveProperty('sort_order')
  })

  it('preserves destination name, lat, lng, country', () => {
    const result = reverseMapTrip(samplePersistedTrip, [sampleDest1], [])
    const dest = result.destinations[0]
    expect(dest.name).toBe('Tokyo')
    expect(dest.lat).toBe(35.6762)
    expect(dest.lng).toBe(139.6503)
    expect(dest.country).toBe('Japan')
  })

  it('leaves destination country undefined when absent', () => {
    const result = reverseMapTrip(samplePersistedTrip, [sampleDest2], [])
    expect(result.destinations[0].country).toBeUndefined()
  })

  it('handles empty destinations', () => {
    const result = reverseMapTrip(samplePersistedTrip, [], [])
    expect(result.destinations).toEqual([])
  })
})

// ---------------------------------------------------------------------------
// reverseMapItem
// ---------------------------------------------------------------------------

describe('reverseMapItem()', () => {
  it('preserves id', () => {
    const result = reverseMapItem(samplePersistedItem)
    expect(result.id).toBe('visit-temple')
  })

  it('maps type and name', () => {
    const result = reverseMapItem(samplePersistedItem)
    expect(result.type).toBe('activity')
    expect(result.name).toBe('Visit Temple')
  })

  it('preserves cost amount as-is (no unit conversion — forward mapper stores as-is)', () => {
    const result = reverseMapItem(samplePersistedItem)
    expect(result.cost?.amount).toBe(1250)
    expect(result.cost?.currency).toBe('JPY')
  })

  it('preserves cost amount of 0', () => {
    const item: PersistedItem = {
      ...samplePersistedItem,
      cost: { amount: 0, currency: 'JPY' },
    }
    const result = reverseMapItem(item)
    expect(result.cost?.amount).toBe(0)
  })

  it('omits cost when not present', () => {
    const item: PersistedItem = { ...samplePersistedItem, cost: undefined }
    const result = reverseMapItem(item)
    expect(result.cost).toBeUndefined()
  })

  it('passes through location', () => {
    const result = reverseMapItem(samplePersistedItem)
    expect(result.location).toEqual({ name: 'Senso-ji' })
  })

  it('passes through all optional fields when present', () => {
    const item: PersistedItem = {
      ...samplePersistedItem,
      time_start: '09:00',
      time_end: '11:00',
      duration: 120,
      category: 'sightseeing',
      booked: true,
    }
    const result = reverseMapItem(item)
    expect(result.time_start).toBe('09:00')
    expect(result.time_end).toBe('11:00')
    expect(result.duration).toBe(120)
    expect(result.category).toBe('sightseeing')
    expect(result.booked).toBe(true)
  })

  it('strips DB-only fields: day_id, sort_order', () => {
    const result = reverseMapItem(samplePersistedItem)
    expect(result).not.toHaveProperty('day_id')
    expect(result).not.toHaveProperty('sort_order')
  })

  it('merges extra fields from the index signature', () => {
    const item: PersistedItem = { ...samplePersistedItem, notes: 'extra note' }
    const result = reverseMapItem(item)
    expect(result['notes']).toBe('extra note')
  })

  it('handles item with no cost or location', () => {
    const item: PersistedItem = {
      id: 'minimal-item',
      day_id: 'some-day',
      type: 'rest',
      name: 'Rest',
      sort_order: 0,
    }
    const result = reverseMapItem(item)
    expect(result.id).toBe('minimal-item')
    expect(result.cost).toBeUndefined()
    expect(result.location).toBeUndefined()
  })
})

// ---------------------------------------------------------------------------
// reverseMapDay
// ---------------------------------------------------------------------------

describe('reverseMapDay()', () => {
  it('sets type to "day"', () => {
    const result = reverseMapDay(samplePersistedDay, [])
    expect(result.type).toBe('day')
  })

  it('sets trip from trip_id', () => {
    const result = reverseMapDay(samplePersistedDay, [])
    expect(result.trip).toBe('japan-2026')
  })

  it('maps all core day fields', () => {
    const result = reverseMapDay(samplePersistedDay, [])
    expect(result.format_version).toBe('1.0')
    expect(result.date).toBe('2026-04-01')
    expect(result.day_number).toBe(1)
    expect(result.title).toBe('Arrival Day')
    expect(result.cities).toEqual(['Tokyo'])
    expect(result.body).toBe('Day 1 notes')
  })

  it('strips DB-only fields: id, trip_id', () => {
    const result = reverseMapDay(samplePersistedDay, [])
    expect(result).not.toHaveProperty('id')
    expect(result).not.toHaveProperty('trip_id')
  })

  it('sorts items by sort_order', () => {
    const item0: PersistedItem = {
      ...samplePersistedItem,
      id: 'item-a',
      name: 'Item A',
      sort_order: 1,
    }
    const item1: PersistedItem = {
      ...samplePersistedItem,
      id: 'item-b',
      name: 'Item B',
      sort_order: 0,
    }
    const result = reverseMapDay(samplePersistedDay, [item0, item1])
    expect(result.items[0].id).toBe('item-b')
    expect(result.items[1].id).toBe('item-a')
  })

  it('produces empty items array when none provided', () => {
    const result = reverseMapDay(samplePersistedDay, [])
    expect(result.items).toEqual([])
  })

  it('handles optional title and cities being absent', () => {
    const day: PersistedDay = {
      id: 'some-id',
      trip_id: 'japan-2026',
      format_version: '1.0',
      date: '2026-04-02',
      day_number: 2,
      body: '',
    }
    const result = reverseMapDay(day, [])
    expect(result.title).toBeUndefined()
    expect(result.cities).toBeUndefined()
  })

  it('merges extra fields from the index signature', () => {
    const day: PersistedDay = { ...samplePersistedDay, weather: 'sunny' }
    const result = reverseMapDay(day, [])
    expect(result['weather']).toBe('sunny')
  })
})

// ---------------------------------------------------------------------------
// reverseMapFolder
// ---------------------------------------------------------------------------

describe('reverseMapFolder()', () => {
  const baseFullTrip: FullTrip = {
    trip: samplePersistedTrip,
    destinations: [sampleDest1, sampleDest2],
    days: [
      { ...samplePersistedDay, day_number: 1 },
      {
        ...samplePersistedDay,
        id: 'japan-2026/2026-04-02-xyz',
        date: '2026-04-02',
        day_number: 2,
      },
    ],
    items: [samplePersistedItem],
    bookings: [],
    booking_links: [],
    booking_attachments: [],
    tags: ['asia'],
  }

  it('returns a TripFolder with trip and days', () => {
    const result = reverseMapFolder(baseFullTrip)
    expect(result.trip.slug).toBe('japan-2026')
    expect(result.days).toHaveLength(2)
  })

  it('sorts destinations by sort_order', () => {
    const fullTrip: FullTrip = {
      ...baseFullTrip,
      destinations: [sampleDest2, sampleDest1],
    }
    const result = reverseMapFolder(fullTrip)
    expect(result.trip.destinations[0].name).toBe('Tokyo')
    expect(result.trip.destinations[1].name).toBe('Kyoto')
  })

  it('sorts days by day_number', () => {
    const day1: PersistedDay = {
      ...samplePersistedDay,
      day_number: 2,
      id: 'day-2',
    }
    const day2: PersistedDay = {
      ...samplePersistedDay,
      day_number: 1,
      id: 'day-1',
    }
    const fullTrip: FullTrip = {
      ...baseFullTrip,
      days: [day1, day2],
      items: [],
    }
    const result = reverseMapFolder(fullTrip)
    expect(result.days[0].day_number).toBe(1)
    expect(result.days[1].day_number).toBe(2)
  })

  it('groups items to their parent day', () => {
    const result = reverseMapFolder(baseFullTrip)
    // samplePersistedItem has day_id = 'japan-2026/2026-04-01-abc' which matches day 1
    const day1Items = result.days[0].items
    expect(day1Items).toHaveLength(1)
    expect(day1Items[0].id).toBe('visit-temple')
    // day 2 has no items
    expect(result.days[1].items).toHaveLength(0)
  })

  it('filters to specified day_numbers when options.days provided', () => {
    const result = reverseMapFolder(baseFullTrip, { days: [1] })
    expect(result.days).toHaveLength(1)
    expect(result.days[0].day_number).toBe(1)
  })

  it('returns empty days array when filter matches nothing', () => {
    const result = reverseMapFolder(baseFullTrip, { days: [99] })
    expect(result.days).toHaveLength(0)
  })

  it('returns all days when options.days not provided', () => {
    const result = reverseMapFolder(baseFullTrip)
    expect(result.days).toHaveLength(2)
  })

  it('passes tags to reverseMapTrip', () => {
    const result = reverseMapFolder(baseFullTrip)
    expect(result.trip['tags']).toEqual(['asia'])
  })

  it('handles empty days', () => {
    const fullTrip: FullTrip = { ...baseFullTrip, days: [], items: [] }
    const result = reverseMapFolder(fullTrip)
    expect(result.days).toHaveLength(0)
  })

  it('handles empty destinations', () => {
    const fullTrip: FullTrip = {
      ...baseFullTrip,
      destinations: [],
      days: [],
      items: [],
    }
    const result = reverseMapFolder(fullTrip)
    expect(result.trip.destinations).toHaveLength(0)
  })
})
