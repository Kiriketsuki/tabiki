import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { Trip, Day } from '@/lib/trkip-format'

let nanoidCounter = 0
vi.mock('@/lib/trkip-format/ids/generate-id', async () => {
  const actual = await vi.importActual<
    typeof import('@/lib/trkip-format/ids/generate-id')
  >('@/lib/trkip-format/ids/generate-id')
  return {
    ...actual,
    generateNanoid: () => `nano${String(++nanoidCounter).padStart(3, '0')}`,
  }
})

// Import after mock registration so the mock is active
import { mapTrip } from '@/domains/trip-data/mappers/trip-mapper'
import { mapDestination } from '@/domains/trip-data/mappers/dest-mapper'
import { mapDay } from '@/domains/trip-data/mappers/day-mapper'
import { mapItem } from '@/domains/trip-data/mappers/item-mapper'
import {
  extractTags,
  mapTripFolder,
} from '@/domains/trip-data/mappers/type-mapper'

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const NOW = '2026-03-26T00:00:00.000Z'

const sampleTrip: Trip = {
  type: 'trip',
  format_version: '1.0',
  name: 'Japan 2026',
  slug: 'japan-2026',
  start_date: '2026-04-01',
  end_date: '2026-04-05',
  home_currency: 'JPY',
  destinations: [{ name: 'Tokyo', lat: 35.6762, lng: 139.6503 }],
  status: 'planning',
  body: 'Trip notes',
}

const sampleDay: Day = {
  type: 'day',
  format_version: '1.0',
  trip: 'japan-2026',
  date: '2026-04-01',
  day_number: 1,
  items: [
    {
      id: 'visit-temple',
      type: 'activity',
      name: 'Visit Temple',
      location: { name: 'Senso-ji' },
      cost: { amount: 500, currency: 'JPY' },
    },
  ],
  body: 'Day 1 notes',
}

beforeEach(() => {
  vi.clearAllMocks()
})

// ---------------------------------------------------------------------------
// mapTrip
// ---------------------------------------------------------------------------

describe('mapTrip()', () => {
  it('sets id to slug', () => {
    const result = mapTrip(sampleTrip, NOW)
    expect(result.id).toBe('japan-2026')
    expect(result.slug).toBe('japan-2026')
  })

  it('sets created_at and updated_at to now', () => {
    const result = mapTrip(sampleTrip, NOW)
    expect(result.created_at).toBe(NOW)
    expect(result.updated_at).toBe(NOW)
  })

  it('defaults status to "planning" when undefined', () => {
    const trip: Trip = { ...sampleTrip, status: undefined }
    const result = mapTrip(trip, NOW)
    expect(result.status).toBe('planning')
  })

  it('preserves status when defined', () => {
    const trip: Trip = { ...sampleTrip, status: 'active' }
    const result = mapTrip(trip, NOW)
    expect(result.status).toBe('active')
  })

  it('strips type and destinations from the result', () => {
    const result = mapTrip(sampleTrip, NOW)
    expect(result).not.toHaveProperty('type')
    expect(result).not.toHaveProperty('destinations')
  })

  it('passes through extra fields from the Trip index signature', () => {
    const trip: Trip = { ...sampleTrip, custom_field: 'value' }
    const result = mapTrip(trip, NOW)
    expect(result['custom_field']).toBe('value')
  })

  it('maps all core fields', () => {
    const result = mapTrip(sampleTrip, NOW)
    expect(result.format_version).toBe('1.0')
    expect(result.name).toBe('Japan 2026')
    expect(result.start_date).toBe('2026-04-01')
    expect(result.end_date).toBe('2026-04-05')
    expect(result.home_currency).toBe('JPY')
    expect(result.body).toBe('Trip notes')
  })
})

// ---------------------------------------------------------------------------
// mapDestination
// ---------------------------------------------------------------------------

describe('mapDestination()', () => {
  it('generates a nanoid for id', () => {
    const result = mapDestination(sampleTrip.destinations[0], 'japan-2026', 0)
    expect(result.id).toMatch(/^nano\d{3}$/)
  })

  it('sets trip_id and sort_order', () => {
    const result = mapDestination(sampleTrip.destinations[0], 'japan-2026', 2)
    expect(result.trip_id).toBe('japan-2026')
    expect(result.sort_order).toBe(2)
  })

  it('maps name, lat, lng', () => {
    const result = mapDestination(sampleTrip.destinations[0], 'japan-2026', 0)
    expect(result.name).toBe('Tokyo')
    expect(result.lat).toBe(35.6762)
    expect(result.lng).toBe(139.6503)
  })

  it('passes through country when present', () => {
    const dest = { ...sampleTrip.destinations[0], country: 'Japan' }
    const result = mapDestination(dest, 'japan-2026', 0)
    expect(result.country).toBe('Japan')
  })

  it('leaves country undefined when absent', () => {
    const result = mapDestination(sampleTrip.destinations[0], 'japan-2026', 0)
    expect(result.country).toBeUndefined()
  })
})

// ---------------------------------------------------------------------------
// mapDay
// ---------------------------------------------------------------------------

describe('mapDay()', () => {
  it('generates id in {slug}/{date}-{nanoid} pattern', () => {
    const result = mapDay(sampleDay, 'japan-2026')
    expect(result.id).toMatch(/^japan-2026\/2026-04-01-nano\d{3}$/)
  })

  it('sets trip_id', () => {
    const result = mapDay(sampleDay, 'japan-2026')
    expect(result.trip_id).toBe('japan-2026')
  })

  it('strips type, trip, and items from the result', () => {
    const result = mapDay(sampleDay, 'japan-2026')
    expect(result).not.toHaveProperty('type')
    expect(result).not.toHaveProperty('trip')
    expect(result).not.toHaveProperty('items')
  })

  it('maps all core day fields', () => {
    const result = mapDay(sampleDay, 'japan-2026')
    expect(result.format_version).toBe('1.0')
    expect(result.date).toBe('2026-04-01')
    expect(result.day_number).toBe(1)
    expect(result.body).toBe('Day 1 notes')
  })

  it('carries through optional title and cities when present', () => {
    const day: Day = {
      ...sampleDay,
      title: 'Arrival',
      cities: ['Tokyo', 'Asakusa'],
    }
    const result = mapDay(day, 'japan-2026')
    expect(result.title).toBe('Arrival')
    expect(result.cities).toEqual(['Tokyo', 'Asakusa'])
  })

  it('leaves title and cities undefined when absent', () => {
    const result = mapDay(sampleDay, 'japan-2026')
    expect(result.title).toBeUndefined()
    expect(result.cities).toBeUndefined()
  })
})

// ---------------------------------------------------------------------------
// mapItem
// ---------------------------------------------------------------------------

describe('mapItem()', () => {
  const item = sampleDay.items[0]

  it('preserves the id from the format', () => {
    const result = mapItem(item, 'some-day-id', 0)
    expect(result.id).toBe('visit-temple')
  })

  it('sets day_id and sort_order', () => {
    const result = mapItem(item, 'some-day-id', 3)
    expect(result.day_id).toBe('some-day-id')
    expect(result.sort_order).toBe(3)
  })

  it('maps type and name', () => {
    const result = mapItem(item, 'some-day-id', 0)
    expect(result.type).toBe('activity')
    expect(result.name).toBe('Visit Temple')
  })

  it('passes through location', () => {
    const result = mapItem(item, 'some-day-id', 0)
    expect(result.location).toEqual({ name: 'Senso-ji' })
  })

  it('passes through cost', () => {
    const result = mapItem(item, 'some-day-id', 0)
    expect(result.cost).toEqual({ amount: 500, currency: 'JPY' })
  })

  it('passes through optional scalar fields', () => {
    const richItem = {
      ...item,
      time_start: '09:00',
      time_end: '11:00',
      duration: 120,
      category: 'sightseeing',
      booked: true,
    }
    const result = mapItem(richItem, 'some-day-id', 0)
    expect(result.time_start).toBe('09:00')
    expect(result.time_end).toBe('11:00')
    expect(result.duration).toBe(120)
    expect(result.category).toBe('sightseeing')
    expect(result.booked).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// extractTags
// ---------------------------------------------------------------------------

describe('extractTags()', () => {
  it('returns the tags array when present and all strings', () => {
    const trip: Trip = { ...sampleTrip, tags: ['asia', 'adventure'] }
    expect(extractTags(trip)).toEqual(['asia', 'adventure'])
  })

  it('returns [] when tags key is absent', () => {
    expect(extractTags(sampleTrip)).toEqual([])
  })

  it('returns [] when tags is not an array', () => {
    const trip: Trip = { ...sampleTrip, tags: 'not-an-array' }
    expect(extractTags(trip)).toEqual([])
  })

  it('returns [] when tags contains non-string values', () => {
    const trip: Trip = { ...sampleTrip, tags: [1, 2, 3] }
    expect(extractTags(trip)).toEqual([])
  })
})

// ---------------------------------------------------------------------------
// mapTripFolder (integration)
// ---------------------------------------------------------------------------

describe('mapTripFolder()', () => {
  it('produces a MappedEntities with all sub-entities', () => {
    const folder = { trip: sampleTrip, days: [sampleDay] }
    const result = mapTripFolder(folder, NOW)

    expect(result.trip.id).toBe('japan-2026')
    expect(result.destinations).toHaveLength(1)
    expect(result.days).toHaveLength(1)
    expect(result.items).toHaveLength(1)
    expect(result.tags).toEqual([])
  })

  it('links items to their parent day id', () => {
    const folder = { trip: sampleTrip, days: [sampleDay] }
    const result = mapTripFolder(folder, NOW)

    const dayId = result.days[0].id
    expect(result.items[0].day_id).toBe(dayId)
  })

  it('assigns ascending sort_order to items within a day', () => {
    const day: Day = {
      ...sampleDay,
      items: [
        { id: 'item-a', type: 'activity', name: 'A' },
        { id: 'item-b', type: 'meal', name: 'B' },
      ],
    }
    const folder = { trip: sampleTrip, days: [day] }
    const result = mapTripFolder(folder, NOW)

    expect(result.items[0].sort_order).toBe(0)
    expect(result.items[1].sort_order).toBe(1)
  })

  it('assigns ascending sort_order to destinations', () => {
    const trip: Trip = {
      ...sampleTrip,
      destinations: [
        { name: 'Tokyo', lat: 35.6762, lng: 139.6503 },
        { name: 'Kyoto', lat: 35.0116, lng: 135.7681 },
      ],
    }
    const folder = { trip, days: [] }
    const result = mapTripFolder(folder, NOW)

    expect(result.destinations[0].sort_order).toBe(0)
    expect(result.destinations[1].sort_order).toBe(1)
  })

  it('extracts tags from the trip', () => {
    const trip: Trip = { ...sampleTrip, tags: ['japan', 'sakura'] }
    const folder = { trip, days: [] }
    const result = mapTripFolder(folder, NOW)

    expect(result.tags).toEqual(['japan', 'sakura'])
  })

  it('handles an empty days array', () => {
    const folder = { trip: sampleTrip, days: [] }
    const result = mapTripFolder(folder, NOW)

    expect(result.days).toHaveLength(0)
    expect(result.items).toHaveLength(0)
  })
})
