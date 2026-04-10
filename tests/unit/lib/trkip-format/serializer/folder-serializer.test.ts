// tests/unit/lib/trkip-format/serializer/folder-serializer.test.ts
import { describe, it, expect } from 'vitest'
import { serializeFolder } from '@/lib/trkip-format/serializer/folder-serializer'
import type { TripFolder } from '@/lib/trkip-format/types'

const folder: TripFolder = {
  trip: {
    type: 'trip',
    format_version: '1.0',
    name: 'Test',
    slug: 'test',
    start_date: '2026-04-10',
    end_date: '2026-04-11',
    home_currency: 'USD',
    destinations: [{ name: 'A', lat: 1, lng: 2 }],
    map: {
      pins: [
        {
          id: 'pin-1',
          trip_id: 'test',
          source: 'poi',
          day_id: null,
          sort_order: null,
          location: { lat: 1, lng: 2, name: 'A Pin' },
          poi_data: null,
          created_at: '2026-04-10T00:00:00.000Z',
          updated_at: '2026-04-10T00:00:00.000Z',
        },
      ],
      tile_regions: [],
      poi_cache: {},
    },
    body: '',
  },
  days: [
    {
      type: 'day',
      format_version: '1.0',
      trip: 'test',
      date: '2026-04-10',
      day_number: 1,
      items: [{ id: 'x-a1b2', type: 'activity', name: 'X' }],
      body: '',
    },
    {
      type: 'day',
      format_version: '1.0',
      trip: 'test',
      date: '2026-04-11',
      day_number: 2,
      items: [{ id: 'y-c3d4', type: 'meal', name: 'Y' }],
      body: '',
    },
  ],
}

describe('serializeFolder', () => {
  it('produces a map with trip.trkip and day files', () => {
    const result = serializeFolder(folder)
    expect(result.has('trip.trkip')).toBe(true)
    expect(result.has('day-1.trkip')).toBe(true)
    expect(result.has('day-2.trkip')).toBe(true)
    expect(result.size).toBe(3)
  })

  it('names day files by day_number', () => {
    const result = serializeFolder(folder)
    const day1Content = result.get('day-1.trkip')!
    expect(day1Content).toContain('day_number: 1')
  })

  it('preserves map block in trip file', () => {
    const result = serializeFolder(folder)
    const tripContent = result.get('trip.trkip')!
    expect(tripContent).toContain('map:')
    expect(tripContent).toContain('tile_regions: []')
  })

  it('throws on duplicate day_number', () => {
    const dupeFolder: TripFolder = {
      ...folder,
      days: [
        { ...folder.days[0], day_number: 1 },
        { ...folder.days[1], day_number: 1 },
      ],
    }
    expect(() => serializeFolder(dupeFolder)).toThrow('Duplicate day_number')
  })
})
